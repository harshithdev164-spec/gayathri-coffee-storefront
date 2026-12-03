import { db, packingRecipientsTable } from "@workspace/db";

// The WhatsApp alerts a number can be set up to receive. Each one is a Meta-approved template.
export const ALERT_KEYS = ["new_order", "packing_list", "order_shipped", "order_cancelled"] as const;
export type AlertKey = (typeof ALERT_KEYS)[number];

export const ALERT_INFO: Record<AlertKey, { label: string; template: string }> = {
  new_order: { label: "New order details", template: "gc_order_details_v2" },
  packing_list: { label: "Packing list (products only)", template: "gc_packing_list_v1" },
  order_shipped: { label: "Order shipped", template: "gc_admin_order_shipped_v1" },
  order_cancelled: { label: "Order cancelled", template: "gc_admin_order_cancelled_v1" },
};

export function parseAlerts(raw: string | null | undefined): AlertKey[] {
  const wanted = new Set((raw ?? "").split(",").map((part) => part.trim()));
  return ALERT_KEYS.filter((key) => wanted.has(key));
}

export const serializeAlerts = (alerts: readonly string[]): string => parseAlerts(alerts.join(",")).join(",");

// Numbers set in ADMIN_WHATSAPP_NUMBERS (server settings), e.g. "9141737288:order+shipping,8884079777:order".
// A bare number gets every alert except the products-only packing list. "order" = new order + cancelled;
// "shipping" = shipped; "packing" = products-only packing list.
export function envRecipients(): { phone: string; alerts: AlertKey[] }[] {
  return (process.env.ADMIN_WHATSAPP_NUMBERS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [phone, topics] = entry.split(":");
      const wanted = (topics ?? "").split("+").map((t) => t.trim());
      const alerts: AlertKey[] = !topics
        ? ALERT_KEYS.filter((key) => key !== "packing_list")
        : ALERT_KEYS.filter(
            (key) =>
              (wanted.includes("order") && (key === "new_order" || key === "order_cancelled")) ||
              (wanted.includes("packing") && key === "packing_list") ||
              (wanted.includes("shipping") && key === "order_shipped"),
          );
      return { phone: phone!.trim(), alerts };
    });
}

export const last10 = (phone: string) => phone.replace(/\D/g, "").slice(-10);

// Everyone who should get this alert. A number saved in the admin decides for itself - even when it is also in
// the server settings (the admin choice wins, including "no messages"). Numbers only in the server settings
// keep the messages they were given there. Each number appears once.
export async function recipientsFor(alert: AlertKey): Promise<string[]> {
  const rows = await db.select().from(packingRecipientsTable);
  const decidedInAdmin = new Set(rows.map((row) => last10(row.phone)));
  const phones = [
    ...rows.filter((row) => parseAlerts(row.alerts).includes(alert)).map((row) => row.phone),
    ...envRecipients().filter((r) => !decidedInAdmin.has(last10(r.phone)) && r.alerts.includes(alert)).map((r) => r.phone),
  ];
  const seen = new Set<string>();
  return phones.filter((phone) => {
    const key = last10(phone);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
