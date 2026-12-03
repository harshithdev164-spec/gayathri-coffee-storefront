import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const packingRecipientsTable = pgTable("packing_recipients", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  // Which WhatsApp alerts this number receives, as comma-separated keys (new_order, order_shipped, order_cancelled).
  // Numbers added before this existed only ever got the new-order details, so that is the default.
  alerts: text("alerts").notNull().default("new_order"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const insertPackingRecipientSchema = createInsertSchema(packingRecipientsTable).omit({
  id: true,
  createdAt: true,
});
export type InsertPackingRecipient = z.infer<typeof insertPackingRecipientSchema>;
export type PackingRecipient = typeof packingRecipientsTable.$inferSelect;
