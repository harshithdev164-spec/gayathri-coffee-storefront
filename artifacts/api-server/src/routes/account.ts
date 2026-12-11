import { Router, type IRouter } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db, customersTable, customerAddressesTable, ordersTable, orderItemsTable, productsTable, productVariantsTable, productImagesTable, whatsappEventsTable, type Customer, type Order } from "@workspace/db";
import { publicUrlForObjectKey } from "../lib/storage";
import { itemsWeightGrams } from "../lib/item-format";
import { setCustomerSession, clearCustomerSession, getCustomerSession } from "../lib/customer-session";
import { sendCustomerLoginCodeWhatsApp } from "../lib/whatsapp";
import { generateInvoicePdf } from "../lib/invoice";
import { carrierName } from "../lib/item-format";

// Customer accounts: sign in with your mobile number and a WhatsApp code, then see every order placed
// with that number - its status, tracking and invoice. No passwords, nothing to register.
const router: IRouter = Router();

const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const last10 = (phone: string) => phone.replace(/\D/g, "").slice(-10);
const isMobile = (digits: string) => /^[6-9]\d{9}$/.test(digits);
const hashOtp = (code: string) => crypto.createHash("sha256").update(code).digest("hex");
const sameHash = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Orders placed with this number (any spelling: +91, spaces, leading 0). Drafts are not real orders yet.
const ordersForPhone = (phone: string) =>
  and(sql`right(regexp_replace(${ordersTable.phone}, '[^0-9]', '', 'g'), 10) = ${phone}`, ne(ordersTable.status, "draft"));

const PhoneBody = z.object({ phone: z.string().trim().min(10).max(20) });
const VerifyBody = z.object({ phone: z.string().trim().min(10).max(20), code: z.string().trim().regex(/^\d{6}$/) });

router.post("/account/request-code", async (req, res) => {
  const parsed = PhoneBody.safeParse(req.body);
  const phone = parsed.success ? last10(parsed.data.phone) : "";
  if (!isMobile(phone)) {
    res.status(400).json({ error: "Enter your 10-digit mobile number." });
    return;
  }

  // Codes only go to numbers that have ordered with us - this stops strangers using the form to
  // send WhatsApp messages (which Meta bills us for) to any number.
  const [placed] = await db.select({ id: ordersTable.id, name: ordersTable.customerName }).from(ordersTable).where(ordersForPhone(phone)).orderBy(desc(ordersTable.createdAt)).limit(1);
  if (!placed) {
    res.status(404).json({ error: "We couldn't find any orders placed with this number. Use the mobile number you gave at checkout." });
    return;
  }

  const [existing] = await db.select().from(customersTable).where(eq(customersTable.phone, phone)).limit(1);
  // One code per minute per number.
  const lastRequestedAt = existing?.otpExpiresAt ? existing.otpExpiresAt.getTime() - OTP_TTL_MS : 0;
  if (Date.now() - lastRequestedAt < 60_000) {
    res.status(429).json({ error: "A code was just sent. Wait a minute before asking for another." });
    return;
  }

  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
  const otp = { otpCodeHash: hashOtp(code), otpExpiresAt: new Date(Date.now() + OTP_TTL_MS), otpAttempts: 0 };
  if (existing) await db.update(customersTable).set(otp).where(eq(customersTable.id, existing.id));
  else await db.insert(customersTable).values({ phone, name: placed.name, ...otp });

  const sent = await sendCustomerLoginCodeWhatsApp(phone, code);
  if (!sent) {
    res.status(502).json({ error: "We couldn't send the WhatsApp code right now. Please try again in a few minutes." });
    return;
  }
  res.json({ sent: true });
});

router.post("/account/verify-code", async (req, res) => {
  const parsed = VerifyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter the 6-digit code." });
    return;
  }
  const phone = last10(parsed.data.phone);
  const [customer] = await db.select().from(customersTable).where(eq(customersTable.phone, phone)).limit(1);
  if (!customer?.otpCodeHash || !customer.otpExpiresAt) {
    res.status(401).json({ error: "Invalid or expired code." });
    return;
  }
  if (customer.otpExpiresAt.getTime() < Date.now()) {
    res.status(401).json({ error: "Code expired. Request a new one." });
    return;
  }
  if (customer.otpAttempts >= MAX_OTP_ATTEMPTS) {
    res.status(429).json({ error: "Too many attempts. Request a new code." });
    return;
  }
  if (!sameHash(hashOtp(parsed.data.code), customer.otpCodeHash)) {
    await db.update(customersTable).set({ otpAttempts: customer.otpAttempts + 1 }).where(eq(customersTable.id, customer.id));
    res.status(401).json({ error: "That code isn't right. Check WhatsApp and try again." });
    return;
  }

  // Use the code up so it can't be replayed.
  await db.update(customersTable).set({ otpCodeHash: null, otpExpiresAt: null, otpAttempts: 0, lastLoginAt: new Date() }).where(eq(customersTable.id, customer.id));
  setCustomerSession(res, customer.id);
  res.json({ phone: customer.phone, name: customer.name });
});

router.post("/account/logout", (_req, res) => {
  clearCustomerSession(res);
  res.json({ ok: true });
});

async function signedInCustomer(req: Parameters<typeof getCustomerSession>[0]) {
  const id = getCustomerSession(req);
  if (!id || !z.string().uuid().safeParse(id).success) return null;
  const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, id)).limit(1);
  return customer ?? null;
}

// The profile: name and email they set themselves, else what they gave on their latest order.
async function profileOf(customer: Customer) {
  const [latest] = await db.select({ name: ordersTable.customerName, email: ordersTable.email }).from(ordersTable).where(ordersForPhone(customer.phone)).orderBy(desc(ordersTable.createdAt)).limit(1);
  return {
    phone: customer.phone,
    name: customer.name ?? latest?.name ?? null,
    email: customer.email ?? latest?.email ?? null,
    memberSince: customer.createdAt.toISOString(),
    lastLoginAt: customer.lastLoginAt?.toISOString() ?? null,
  };
}

router.get("/account/me", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  res.json(await profileOf(customer));
});

const ProfileBody = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(80),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email address.").max(120)]),
});

router.put("/account/profile", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const parsed = ProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check your details and try again." });
    return;
  }
  const [updated] = await db.update(customersTable).set({ name: parsed.data.name, email: parsed.data.email || null }).where(eq(customersTable.id, customer.id)).returning();
  res.json(await profileOf(updated!));
});

// ---------- Saved addresses ----------

const MAX_ADDRESSES = 10;
const AddressBody = z.object({
  label: z.string().trim().min(1).max(30).default("Home"),
  name: z.string().trim().min(2, "Enter the name for delivery.").max(80),
  phone: z.string().trim().refine((v) => isMobile(last10(v)), "Enter a 10-digit mobile number."),
  address: z.string().trim().min(5, "Enter the house number and street.").max(300),
  city: z.string().trim().min(2, "Enter the city.").max(60),
  state: z.string().trim().min(2, "Choose the state.").max(60),
  pincode: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit pincode."),
  isDefault: z.boolean().optional(),
});

const addressView = (a: typeof customerAddressesTable.$inferSelect) => ({
  id: a.id, label: a.label, name: a.name, phone: a.phone, address: a.address, city: a.city, state: a.state, pincode: a.pincode, isDefault: a.isDefault,
});

const listAddresses = (customerId: string) =>
  db.select().from(customerAddressesTable).where(eq(customerAddressesTable.customerId, customerId)).orderBy(desc(customerAddressesTable.isDefault), asc(customerAddressesTable.createdAt));

// The first time they open their addresses, the address from their first delivered-to-home order is saved
// as the default. Done once only, so an address they delete doesn't come back.
async function seedAddresses(customer: Customer) {
  if (customer.addressesSeeded) return;
  const [first] = await db
    .select()
    .from(ordersTable)
    .where(and(ordersForPhone(customer.phone), ne(ordersTable.shippingMethod, "pickup")))
    .orderBy(asc(ordersTable.createdAt))
    .limit(1);
  await db.transaction(async (tx) => {
    // Re-checked inside the transaction so two tabs opening at once can't both add it.
    const [fresh] = await tx.select({ seeded: customersTable.addressesSeeded }).from(customersTable).where(eq(customersTable.id, customer.id)).for("update");
    if (fresh?.seeded) return;
    if (first && first.address.trim()) {
      await tx.insert(customerAddressesTable).values({
        customerId: customer.id,
        label: "Home",
        name: first.customerName,
        phone: last10(first.phone),
        address: first.address.trim(),
        city: first.city.trim(),
        state: (first.state ?? "").trim(),
        pincode: first.pincode.trim(),
        isDefault: true,
      });
    }
    await tx.update(customersTable).set({ addressesSeeded: true }).where(eq(customersTable.id, customer.id));
  });
}

router.get("/account/addresses", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  await seedAddresses(customer);
  res.json((await listAddresses(customer.id)).map(addressView));
});

router.post("/account/addresses", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const parsed = AddressBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check the address and try again." });
    return;
  }
  await seedAddresses(customer);
  const existing = await listAddresses(customer.id);
  if (existing.length >= MAX_ADDRESSES) {
    res.status(400).json({ error: `You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.` });
    return;
  }
  const makeDefault = parsed.data.isDefault || existing.length === 0;
  await db.transaction(async (tx) => {
    if (makeDefault) await tx.update(customerAddressesTable).set({ isDefault: false }).where(eq(customerAddressesTable.customerId, customer.id));
    await tx.insert(customerAddressesTable).values({ ...parsed.data, phone: last10(parsed.data.phone), customerId: customer.id, isDefault: makeDefault });
  });
  res.json((await listAddresses(customer.id)).map(addressView));
});

router.put("/account/addresses/:id", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const parsed = AddressBody.safeParse(req.body);
  if (!parsed.success || !z.string().uuid().safeParse(req.params.id).success) {
    res.status(400).json({ error: parsed.success ? "Address not found." : parsed.error.issues[0]?.message ?? "Check the address and try again." });
    return;
  }
  const own = and(eq(customerAddressesTable.id, req.params.id), eq(customerAddressesTable.customerId, customer.id));
  const [found] = await db.select().from(customerAddressesTable).where(own).limit(1);
  if (!found) {
    res.status(404).json({ error: "Address not found." });
    return;
  }
  await db.transaction(async (tx) => {
    if (parsed.data.isDefault) await tx.update(customerAddressesTable).set({ isDefault: false }).where(eq(customerAddressesTable.customerId, customer.id));
    await tx.update(customerAddressesTable).set({ ...parsed.data, phone: last10(parsed.data.phone), isDefault: parsed.data.isDefault || found.isDefault }).where(own);
  });
  res.json((await listAddresses(customer.id)).map(addressView));
});

router.post("/account/addresses/:id/default", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  if (!z.string().uuid().safeParse(req.params.id).success) {
    res.status(404).json({ error: "Address not found." });
    return;
  }
  const own = and(eq(customerAddressesTable.id, req.params.id), eq(customerAddressesTable.customerId, customer.id));
  const [found] = await db.select({ id: customerAddressesTable.id }).from(customerAddressesTable).where(own).limit(1);
  if (!found) {
    res.status(404).json({ error: "Address not found." });
    return;
  }
  await db.transaction(async (tx) => {
    await tx.update(customerAddressesTable).set({ isDefault: false }).where(eq(customerAddressesTable.customerId, customer.id));
    await tx.update(customerAddressesTable).set({ isDefault: true }).where(own);
  });
  res.json((await listAddresses(customer.id)).map(addressView));
});

router.delete("/account/addresses/:id", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  if (!z.string().uuid().safeParse(req.params.id).success) {
    res.status(404).json({ error: "Address not found." });
    return;
  }
  const [deleted] = await db.delete(customerAddressesTable).where(and(eq(customerAddressesTable.id, req.params.id), eq(customerAddressesTable.customerId, customer.id))).returning();
  // Deleting the default makes the oldest remaining address the default.
  if (deleted?.isDefault) {
    const [next] = await listAddresses(customer.id);
    if (next) await db.update(customerAddressesTable).set({ isDefault: true }).where(eq(customerAddressesTable.id, next.id));
  }
  res.json((await listAddresses(customer.id)).map(addressView));
});

type ViewItem = { orderId: string; nameSnapshot: string; quantity: number; priceSnapshot: number; weightGrams: number | null; productId: string | null };
type Milestones = { confirmedAt?: string; shippedAt?: string; deliveredAt?: string; cancelledAt?: string };

// What a customer may see about their own order - no internal notes, payment IDs or admin details.
function customerView(order: Order, items: ViewItem[], imageByProduct: Map<string, string>, milestones: Milestones) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    hasInvoice: Boolean(order.invoiceNumber),
    createdAt: order.createdAt.toISOString(),
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    subtotal: order.subtotal,
    total: order.total,
    shippingFee: order.shippingFee,
    packagingFee: order.packagingFee,
    deliveryVia: order.shippingMethod === "pickup" ? "Store pickup" : order.courierName ?? carrierName(order.shippingMethod),
    trackingNumber: order.trackingNumber,
    trackingUrl: order.trackingUrl,
    shipTo: { name: order.customerName, phone: order.phone },
    address: order.shippingMethod === "pickup" ? null : [order.address, order.city, order.state].filter(Boolean).join(", ") + (order.pincode ? ` - ${order.pincode}` : ""),
    city: order.shippingMethod === "pickup" ? null : order.city,
    // When each step happened, taken from the WhatsApp updates we sent for this order. Missing = not known.
    milestones,
    items: items.map((item) => ({
      name: item.nameSnapshot,
      quantity: item.quantity,
      price: item.priceSnapshot,
      weightGrams: item.weightGrams,
      image: item.productId ? imageByProduct.get(item.productId) ?? null : null,
    })),
  };
}

// Which WhatsApp message marks which step. The earliest one sent for the order counts.
const MILESTONE_TEMPLATES: Record<string, keyof Milestones> = {
  gc_order_confirmed_v1: "confirmedAt",
  gc_order_shipped_v1: "shippedAt",
  gc_admin_order_shipped_v1: "shippedAt",
  gc_order_delivered_v1: "deliveredAt",
  gc_order_cancelled_v1: "cancelledAt",
  gc_admin_order_cancelled_v1: "cancelledAt",
};

router.get("/account/orders", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const orders = await db.select().from(ordersTable).where(ordersForPhone(customer.phone)).orderBy(desc(ordersTable.createdAt));
  if (orders.length === 0) {
    res.json([]);
    return;
  }
  const orderIds = orders.map((o) => o.id);

  const items: ViewItem[] = await db
    .select({
      orderId: orderItemsTable.orderId,
      nameSnapshot: orderItemsTable.nameSnapshot,
      quantity: orderItemsTable.quantity,
      priceSnapshot: orderItemsTable.priceSnapshot,
      weightGrams: productVariantsTable.weightGrams,
      productId: productVariantsTable.productId,
    })
    .from(orderItemsTable)
    .leftJoin(productVariantsTable, eq(orderItemsTable.productVariantId, productVariantsTable.id))
    .where(inArray(orderItemsTable.orderId, orderIds));

  // Website orders store the item by name only ("Filter Coffee Classic · Fine · 500 g"), so match those
  // to a product by its name - the longest product name the item starts with wins.
  const products = await db.select({ id: productsTable.id, name: productsTable.name, shortName: productsTable.shortName }).from(productsTable);
  const byLongestName = products
    .flatMap((p) => [p.name, p.shortName].filter(Boolean).map((n) => ({ id: p.id, name: n.trim().toLowerCase() })))
    .filter((p) => p.name.length >= 3)
    .sort((a, b) => b.name.length - a.name.length);
  for (const item of items) {
    if (!item.productId) item.productId = byLongestName.find((p) => item.nameSnapshot.trim().toLowerCase().startsWith(p.name))?.id ?? null;
    // Pack size from the name ("500 g") when the item isn't linked to a variant.
    if (item.weightGrams == null) item.weightGrams = itemsWeightGrams([{ name: item.nameSnapshot, quantity: 1 }]) || null;
  }

  // One photo per product: the primary one, else the first by sort order.
  const productIds = [...new Set(items.map((i) => i.productId).filter((id): id is string => Boolean(id)))];
  const images = productIds.length
    ? await db.select().from(productImagesTable).where(inArray(productImagesTable.productId, productIds)).orderBy(desc(productImagesTable.isPrimary), asc(productImagesTable.sortOrder))
    : [];
  const imageByProduct = new Map<string, string>();
  for (const image of images) if (!imageByProduct.has(image.productId)) imageByProduct.set(image.productId, publicUrlForObjectKey(image.objectKey));

  const events = await db
    .select({ orderId: whatsappEventsTable.orderId, templateName: whatsappEventsTable.templateName, createdAt: whatsappEventsTable.createdAt })
    .from(whatsappEventsTable)
    .where(and(eq(whatsappEventsTable.type, "message_sent"), inArray(whatsappEventsTable.orderId, orderIds), inArray(whatsappEventsTable.templateName, Object.keys(MILESTONE_TEMPLATES))))
    .orderBy(asc(whatsappEventsTable.createdAt));
  const milestonesByOrder = new Map<string, Milestones>();
  for (const event of events) {
    const key = MILESTONE_TEMPLATES[event.templateName ?? ""];
    if (!event.orderId || !key) continue;
    const m = milestonesByOrder.get(event.orderId) ?? {};
    m[key] ??= event.createdAt.toISOString();
    milestonesByOrder.set(event.orderId, m);
  }

  res.json(orders.map((order) => customerView(order, items.filter((item) => item.orderId === order.id), imageByProduct, milestonesByOrder.get(order.id) ?? {})));
});

// A customer can download the invoice of their own orders only.
router.get("/account/orders/:id/invoice", async (req, res) => {
  const customer = await signedInCustomer(req);
  if (!customer) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  if (!z.string().uuid().safeParse(req.params.id).success) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  const [order] = await db.select().from(ordersTable).where(and(eq(ordersTable.id, req.params.id), ordersForPhone(customer.phone))).limit(1);
  if (!order || !order.invoiceNumber) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  const items = await db.select().from(orderItemsTable).where(eq(orderItemsTable.orderId, order.id));
  const pdf = await generateInvoicePdf(order, items, 1);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="invoice-${order.orderNumber}.pdf"`);
  res.send(Buffer.from(pdf));
});

export default router;
