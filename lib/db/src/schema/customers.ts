import { boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// A customer account. There is no password: customers sign in with their mobile number and a code sent on
// WhatsApp, and see every order placed with that number. A row is created the first time they ask for a code.
export const customersTable = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Last 10 digits of the mobile number - the same key used to match their orders.
  phone: text("phone").notNull().unique(),
  name: text("name"),
  email: text("email"),
  // True once their first order's address has been copied into Saved Addresses, so deleting it doesn't bring it back.
  addressesSeeded: boolean("addresses_seeded").notNull().default(false),
  otpCodeHash: text("otp_code_hash"),
  otpExpiresAt: timestamp("otp_expires_at"),
  otpAttempts: integer("otp_attempts").notNull().default(0),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type Customer = typeof customersTable.$inferSelect;

// Delivery addresses a customer keeps in My Account. One is the default and fills in checkout.
export const customerAddressesTable = pgTable(
  "customer_addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id").notNull().references(() => customersTable.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Home"),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    address: text("address").notNull(),
    city: text("city").notNull(),
    state: text("state").notNull(),
    pincode: text("pincode").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("customer_addresses_customer_idx").on(table.customerId)],
);

export type CustomerAddress = typeof customerAddressesTable.$inferSelect;
