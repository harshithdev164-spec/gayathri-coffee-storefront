import { eq } from "drizzle-orm";
import { db, ordersTable, type Order } from "@workspace/db";
import { sendShippingUpdateEmail } from "./email";
import { sendNotifications } from "./notify";
import { nextInvoiceNumber } from "./order-shape";
import { sendOrderShippedWhatsApp, sendAdminOrderShippedAlert, sendAdminOrderCancelledAlert, sendOrderStatusWhatsApp } from "./whatsapp";

type OrderPatch = {
  status?: string;
  trackingNumber?: string | null;
  trackingUrl?: string | null;
  paymentStatus?: string;
  razorpayPaymentId?: string | null;
};

// Shared by the admin "update order" route and the Shiprocket/Razorpay webhook
// handlers so a status transition always fires the same notifications no
// matter which path triggered it.
export async function updateOrderStatus(existing: Order, patch: OrderPatch): Promise<Order> {
  // A draft has no bill number yet; it gets the next one the moment it becomes a real order, so bills stay gap-free.
  const invoicePatch = leavesDraft(existing, patch.status) ? { invoiceNumber: await nextInvoiceNumber() } : {};
  const [order] = await db.update(ordersTable).set({ ...patch, ...invoicePatch }).where(eq(ordersTable.id, existing.id)).returning();
  if (!order) {
    throw new Error(`Order ${existing.id} disappeared during update`);
  }

  await notifyOrderStatusTransition(existing, order);
  return order;
}

// The messages for a status change, wherever it happened (status dropdown, courier webhook, editing an
// offline order). Customers hear about confirmed / shipped / delivered / cancelled; admins about shipped and
// cancelled. Draft orders tell nobody anything - finishing a draft is announced by the manual-order route.
export async function notifyOrderStatusTransition(existing: Order, order: Order): Promise<void> {
  if (order.status === existing.status || existing.status === "draft" || order.status === "draft") return;

  if (order.status === "shipped") {
    await sendNotifications(`order ${order.orderNumber} shipped`, [
      sendShippingUpdateEmail(order),
      sendOrderShippedWhatsApp(order),
      sendAdminOrderShippedAlert(order),
    ]);
  } else if (order.status === "cancelled") {
    await sendNotifications(`order ${order.orderNumber} cancelled`, [
      sendAdminOrderCancelledAlert(order),
      sendOrderStatusWhatsApp(order, "cancelled"),
    ]);
  } else if (order.status === "confirmed" || order.status === "delivered") {
    await sendNotifications(`order ${order.orderNumber} ${order.status}`, [sendOrderStatusWhatsApp(order, order.status)]);
  }
}

// True when a draft order (saved by hand, waiting for payment) is being turned into a real order.
// Cancelling a draft does not count - a cancelled draft never needs a bill.
export function leavesDraft(existing: Pick<Order, "status" | "invoiceNumber">, nextStatus: string | undefined): boolean {
  return existing.status === "draft" && !existing.invoiceNumber && Boolean(nextStatus) && nextStatus !== "draft" && nextStatus !== "cancelled";
}

const STATUS_RANK: Record<string, number> = { draft: -1, pending: 0, confirmed: 1, shipped: 2, delivered: 3 };

// Courier webhooks can arrive out of order (retries, duplicate delivery).
// Never let a later/duplicate event move a terminal or further-along status backwards.
export function isForwardStatusTransition(from: string, to: string): boolean {
  if (to === "cancelled") return from !== "delivered";
  const fromRank = STATUS_RANK[from] ?? -1;
  const toRank = STATUS_RANK[to] ?? -1;
  return toRank > fromRank;
}
