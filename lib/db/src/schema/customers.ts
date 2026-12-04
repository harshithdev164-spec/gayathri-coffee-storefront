import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// A customer account. There is no password: customers sign in with their mobile number and a code sent on
// WhatsApp, and see every order placed with that number. A row is created the first time they ask for a code.
export const customersTable = pgTable("customers", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Last 10 digits of the mobile number - the same key used to match their orders.
  phone: text("phone").notNull().unique(),
  name: text("name"),
  otpCodeHash: text("otp_code_hash"),
  otpExpiresAt: timestamp("otp_expires_at"),
  otpAttempts: integer("otp_attempts").notNull().default(0),
  lastLoginAt: timestamp("last_login_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export type Customer = typeof customersTable.$inferSelect;
