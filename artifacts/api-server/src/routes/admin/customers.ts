import { Router, type IRouter } from "express";
import { desc, notInArray } from "drizzle-orm";
import { db, customersTable, ordersTable } from "@workspace/db";
import { requireAdmin, requirePermission } from "../../middlewares/require-admin";

// The admin "Users" tab: every customer who has ordered, one row per mobile number, with their order count,
// spend, and whether they have signed in to "My orders" on the website.
const router: IRouter = Router();
router.use(requireAdmin);

const last10 = (phone: string) => phone.replace(/\D/g, "").slice(-10);

router.get("/customers", requirePermission("orders.view"), async (_req, res) => {
  const [orders, accounts] = await Promise.all([
    db
      .select({ name: ordersTable.customerName, phone: ordersTable.phone, email: ordersTable.email, city: ordersTable.city, state: ordersTable.state, total: ordersTable.total, createdAt: ordersTable.createdAt, source: ordersTable.source })
      .from(ordersTable)
      .where(notInArray(ordersTable.status, ["cancelled", "draft"]))
      .orderBy(desc(ordersTable.createdAt)),
    db.select({ phone: customersTable.phone, lastLoginAt: customersTable.lastLoginAt, createdAt: customersTable.createdAt }).from(customersTable),
  ]);
  const accountByPhone = new Map(accounts.map((a) => [a.phone, a]));

  type Row = { phone: string; name: string; email: string | null; city: string; state: string | null; orders: number; spent: number; firstOrderAt: string; lastOrderAt: string; website: number; offline: number; hasAccount: boolean; lastLoginAt: string | null };
  const byPhone = new Map<string, Row>();
  for (const order of orders) {
    const phone = last10(order.phone);
    if (phone.length !== 10) continue;
    const row = byPhone.get(phone);
    if (row) {
      // Orders come newest first, so the first one seen holds the latest name, email and city.
      row.orders += 1;
      row.spent += order.total;
      row.firstOrderAt = order.createdAt.toISOString();
      row.email ??= order.email;
      if (order.source === "offline") row.offline += 1; else row.website += 1;
    } else {
      const account = accountByPhone.get(phone);
      byPhone.set(phone, {
        phone,
        name: order.name,
        email: order.email,
        city: order.city,
        state: order.state,
        orders: 1,
        spent: order.total,
        firstOrderAt: order.createdAt.toISOString(),
        lastOrderAt: order.createdAt.toISOString(),
        website: order.source === "offline" ? 0 : 1,
        offline: order.source === "offline" ? 1 : 0,
        hasAccount: Boolean(account?.lastLoginAt),
        lastLoginAt: account?.lastLoginAt?.toISOString() ?? null,
      });
    }
  }
  res.json([...byPhone.values()]);
});

export default router;
