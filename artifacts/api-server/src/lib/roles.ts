export type Role = "superadmin" | "finance" | "logistics";
export const ROLES: Role[] = ["superadmin", "finance", "logistics"];

export type Permission =
  | "orders.view" //   see orders and customer / delivery details
  | "orders.edit" //   add offline orders, edit orders before they ship, check Razorpay payments
  | "orders.ship" //   shipping, tracking, AWB labels, pickup, India Post tracking, order status
  | "orders.invoice" // download / print invoices
  | "payments" //      check Razorpay payments
  | "analytics" //     analytics dashboard
  | "export" //        full Excel export (tracking sheet is available to everyone who can view orders)
  | "packing" //       packing-team WhatsApp recipients
  | "products"
  | "settings"
  | "whatsapp" //      WhatsApp chats and replies
  | "wallet" //        Shiprocket wallet balance on the dashboard
  | "users"; //        add / change / deactivate team members, see the audit log

const FINANCE: Permission[] = ["orders.view", "orders.edit", "orders.invoice", "payments", "analytics", "export", "wallet"];
// Logistics has the full superadmin toolset, but only on the Orders and WhatsApp pages: everything an order needs
// (view, add and edit, shipping and tracking, invoices, checking payments, Excel exports, the Shiprocket wallet) and
// WhatsApp chats, bulk messages and templates. No products, analytics, settings, packing-team numbers or team management.
const LOGISTICS: Permission[] = ["orders.view", "orders.edit", "orders.ship", "orders.invoice", "payments", "export", "wallet", "whatsapp"];
const ALL: Permission[] = [
  "orders.view", "orders.edit", "orders.ship", "orders.invoice", "payments", "analytics", "export",
  "packing", "products", "settings", "whatsapp", "wallet", "users",
];

// What each permission is called in the Team screen, grouped by the part of the admin panel it covers.
export const PERMISSION_INFO: Record<Permission, { label: string; hint: string; group: string }> = {
  "orders.view": { group: "Orders", label: "View orders", hint: "See orders and customer / delivery details" },
  "orders.edit": { group: "Orders", label: "Add and edit orders", hint: "Offline orders, edit before shipping" },
  "orders.ship": { group: "Orders", label: "Shipping and tracking", hint: "Shiprocket, India Post tracking, AWB labels, order status" },
  "orders.invoice": { group: "Orders", label: "Invoices", hint: "Download and print invoices" },
  payments: { group: "Money", label: "Check payments", hint: "Check Razorpay payments" },
  export: { group: "Money", label: "Excel exports", hint: "Full and state-wise Excel exports" },
  wallet: { group: "Money", label: "Shiprocket wallet", hint: "Wallet balance on the dashboard" },
  analytics: { group: "Money", label: "Analytics", hint: "Analytics dashboard" },
  products: { group: "Catalogue", label: "Products", hint: "Add, edit and delete products, upload images" },
  whatsapp: { group: "WhatsApp", label: "WhatsApp", hint: "Chats, bulk messages and templates" },
  packing: { group: "WhatsApp", label: "Alert numbers", hint: "Packing-team WhatsApp alert numbers" },
  settings: { group: "Admin", label: "Settings", hint: "Shipping rates, free-delivery limit, prices" },
  users: { group: "Admin", label: "Team and activity log", hint: "Add and change team members, see the activity log" },
};

export function isPermission(value: string): value is Permission {
  return (ALL as string[]).includes(value);
}

// Stored as "orders.view,orders.edit". null means "use the role's defaults".
export function parsePermissions(raw: string | null | undefined): Permission[] | null {
  if (raw === null || raw === undefined) return null;
  return raw.split(",").map((p) => p.trim()).filter(isPermission);
}

export const serializePermissions = (permissions: readonly string[]): string => ALL.filter((p) => permissions.includes(p)).join(",");

// A superadmin always has everything. Anyone else gets the list chosen for them, or their role's defaults.
export function effectivePermissions(role: string, custom: string | null | undefined): Permission[] {
  if (role === "superadmin") return ALL;
  return parsePermissions(custom) ?? permissionsFor(role);
}

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = { superadmin: ALL, finance: FINANCE, logistics: LOGISTICS };

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as string[]).includes(value);
}

export function permissionsFor(role: string): Permission[] {
  return isRole(role) ? ROLE_PERMISSIONS[role] : [];
}

export function can(role: string, ...anyOf: Permission[]): boolean {
  const have = permissionsFor(role);
  return anyOf.some((permission) => have.includes(permission));
}
