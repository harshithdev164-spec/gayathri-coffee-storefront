import { Router, type IRouter } from "express";
import {
  GetShippingSettingsResponse,
  GetCustomRoastPricesResponse,
  GetShiprocketCouriersQueryParams,
  GetShiprocketCouriersResponse,
  GetIndiaPostRateQueryParams,
  GetIndiaPostRateResponse,
} from "@workspace/api-zod";
import { eq, inArray } from "drizzle-orm";
import { db, productsTable, productVariantsTable } from "@workspace/db";
import { readShippingSettings } from "../lib/settings";
import { getShiprocketCouriers, isShiprocketConfigured } from "../lib/shiprocket";
import { getIndiaPostTariff, isIndiaPostConfigured } from "../lib/india-post";

const router: IRouter = Router();

// Which catalogue product sets the price of each coffee in the custom roast builder.
const CUSTOM_ROAST_COFFEES = [
  { type: "Arabica", slug: "arabica-aa" },
  { type: "Robusta", slug: "robusta-aa" },
  { type: "Peaberry", slug: "pure-pb" },
  { type: "Pure-A", slug: "pure-a" },
  { type: "Mysore Nuggets", slug: "mysore-nuggets" },
] as const;

// The custom roast follows the product prices set in the admin: per-kg is worked out from each product's
// largest pack, so changing a product's price changes the custom roast at once - nothing to redeploy.
router.get("/custom-roast-prices", async (_req, res) => {
  const products = await db.select().from(productsTable).where(inArray(productsTable.slug, CUSTOM_ROAST_COFFEES.map((c) => c.slug)));
  const variants = products.length
    ? await db.select().from(productVariantsTable).where(inArray(productVariantsTable.productId, products.map((p) => p.id)))
    : [];

  const coffees = CUSTOM_ROAST_COFFEES.flatMap((coffee) => {
    const product = products.find((p) => p.slug === coffee.slug);
    const largest = variants.filter((v) => v.productId === product?.id).sort((a, b) => b.weightGrams - a.weightGrams)[0];
    if (!product || !largest || largest.weightGrams <= 0) return [];
    return [{ type: coffee.type, productName: product.name, pricePerKg: Math.round((largest.price * 1000) / largest.weightGrams) }];
  });

  const { chicoryPricePerKg } = await readShippingSettings();
  res.setHeader("Cache-Control", "no-store");
  res.json(GetCustomRoastPricesResponse.parse({ coffees, chicoryPricePerKg }));
});

router.get("/shipping-settings", async (_req, res) => {
  const settings = await readShippingSettings();
  // Courier delivery is only offered when the admin has switched it on AND Shiprocket is actually connected.
  res.json(GetShippingSettingsResponse.parse({ ...settings, shiprocketEnabled: settings.shiprocketEnabled && isShiprocketConfigured() }));
});

// Courier options and prices for the customer's parcel (weight and estimated box size), cheapest first.
router.get("/shipping/shiprocket-couriers", async (req, res) => {
  const parsed = GetShiprocketCouriersQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }
  const { shiprocketEnabled } = await readShippingSettings();
  if (!shiprocketEnabled || !isShiprocketConfigured()) {
    res.status(404).json({ error: "Courier delivery isn't available right now." });
    return;
  }
  try {
    const { parcel, couriers } = await getShiprocketCouriers(parsed.data.pincode, parsed.data.weightGrams);
    const cheapest = couriers[0]?.courierId;
    const withDays = couriers.filter((c) => c.deliveryDays !== null);
    const fastestDays = withDays.length ? Math.min(...withDays.map((c) => c.deliveryDays as number)) : null;
    const fastest = fastestDays === null ? undefined : withDays.filter((c) => c.deliveryDays === fastestDays).sort((a, b) => a.rate - b.rate)[0]?.courierId;
    res.setHeader("Cache-Control", "no-store");
    res.json(
      GetShiprocketCouriersResponse.parse({
        parcel,
        couriers: couriers.map((c) => ({ ...c, cheapest: c.courierId === cheapest, fastest: c.courierId === fastest })),
      }),
    );
  } catch {
    res.status(502).json({ error: "We couldn't load courier prices just now. Please try again." });
  }
});

function lookupRateCardFee(weightGrams: number, table: { weightGrams: number; price: number }[]): number {
  if (table.length === 0) return 60;
  const sorted = [...table].sort((a, b) => a.weightGrams - b.weightGrams);
  const tier = sorted.find((t) => t.weightGrams >= weightGrams);
  return tier ? tier.price : sorted[sorted.length - 1].price;
}

router.get("/shipping/india-post-rate", async (req, res) => {
  const parsed = GetIndiaPostRateQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request" });
    return;
  }
  const { pincode, weightGrams } = parsed.data;

  if (isIndiaPostConfigured()) {
    try {
      const quote = await getIndiaPostTariff({ weightGrams, destinationPincode: pincode });
      res.json(GetIndiaPostRateResponse.parse({ amount: quote.amount, source: "india_post_api" }));
      return;
    } catch {
      // fall through to the rate-card fallback below
    }
  }

  const settings = await readShippingSettings();
  const amount = lookupRateCardFee(weightGrams, settings.indiaPostRateTable);
  res.json(GetIndiaPostRateResponse.parse({ amount, source: "rate_card" }));
});

export default router;
