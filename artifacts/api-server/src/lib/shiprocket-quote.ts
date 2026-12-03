import { getShiprocketCouriers, isShiprocketConfigured } from "./shiprocket";
import { itemsWeightGrams } from "./item-format";
import { readShippingSettings } from "./settings";

type Checkout = {
  shippingMethod: string;
  shippingFee: number;
  courierId?: string | null;
  pincode: string;
  subtotal: number;
  items: { name: string; quantity: number }[];
};

// Shipping is paid by the customer, so the fee they are charged must be what that courier really costs for
// THIS parcel. The browser says which courier and what fee; this asks Shiprocket again and compares, so the
// fee can't be edited down (or be out of date) on its way to payment. Returns null when all is well,
// otherwise the message to show the customer.
export async function checkShiprocketChoice(checkout: Checkout): Promise<string | null> {
  if (checkout.shippingMethod !== "shiprocket") return null;

  const { shiprocketEnabled } = await readShippingSettings();
  if (!shiprocketEnabled || !isShiprocketConfigured()) return "Courier delivery isn't available right now. Please choose standard delivery.";
  if (!checkout.courierId) return "Please choose a courier for delivery.";

  const weightGrams = itemsWeightGrams(checkout.items);
  if (weightGrams <= 0) return "We couldn't work out the parcel weight for courier delivery. Please choose standard delivery.";

  try {
    const { couriers } = await getShiprocketCouriers(checkout.pincode, weightGrams, checkout.subtotal);
    const chosen = couriers.find((c) => c.courierId === checkout.courierId);
    if (!chosen) return "That courier can't deliver this order any more. Please pick another one.";
    if (Math.abs(chosen.rate - checkout.shippingFee) > 3) {
      return `The delivery price for ${chosen.name} changed to \u20b9${chosen.rate}. Please re-select your courier to continue.`;
    }
    return null;
  } catch {
    return "We couldn't confirm the courier price just now. Please try again in a moment.";
  }
}
