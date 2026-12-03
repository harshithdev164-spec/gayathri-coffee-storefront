import { Router, type IRouter } from "express";
import { desc, eq } from "drizzle-orm";
import { db, packingRecipientsTable, type PackingRecipient } from "@workspace/db";
import {
  AdminListPackingRecipientsResponse,
  AdminCreatePackingRecipientBody,
  AdminCreatePackingRecipientResponse,
  AdminUpdatePackingRecipientBody,
  AdminUpdatePackingRecipientResponse,
  AdminDeletePackingRecipientResponse,
} from "@workspace/api-zod";
import { requireAdmin, requirePermission } from "../../middlewares/require-admin";
import { ALERT_KEYS, envRecipients, last10, parseAlerts, serializeAlerts } from "../../lib/alert-recipients";
import { audit } from "../../lib/audit";

const router: IRouter = Router();
router.use(requireAdmin);

const serverPhones = () => new Set(envRecipients().map((r) => last10(r.phone)));

function shapeRecipient(recipient: PackingRecipient) {
  return {
    id: recipient.id,
    name: recipient.name,
    phone: recipient.phone,
    alerts: parseAlerts(recipient.alerts),
    fromServerSettings: serverPhones().has(last10(recipient.phone)),
    createdAt: recipient.createdAt.toISOString(),
  };
}

// Numbers that exist only in the server settings are listed too, so the screen shows everyone who gets alerts.
// Saving a choice for one turns it into a normal saved number (and the saved choice then wins).
function shapeServerOnly(saved: PackingRecipient[]) {
  const alreadySaved = new Set(saved.map((row) => last10(row.phone)));
  return envRecipients()
    .map((recipient, index) => ({ recipient, index }))
    .filter(({ recipient }) => !alreadySaved.has(last10(recipient.phone)))
    .map(({ recipient, index }) => ({
      id: `server-${index}`,
      name: "Set in server settings",
      phone: recipient.phone,
      alerts: recipient.alerts,
      fromServerSettings: true,
      createdAt: new Date(0).toISOString(),
    }));
}

const validKeys = (alerts: readonly string[]) => alerts.every((a) => (ALERT_KEYS as readonly string[]).includes(a));
const isRealId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

router.get("/packing-recipients", requirePermission("packing"), async (_req, res) => {
  const saved = await db.select().from(packingRecipientsTable).orderBy(desc(packingRecipientsTable.createdAt));
  res.json(AdminListPackingRecipientsResponse.parse([...saved.map(shapeRecipient), ...shapeServerOnly(saved)]));
});

router.post("/packing-recipients", requirePermission("packing"), async (req, res) => {
  const parsed = AdminCreatePackingRecipientBody.safeParse(req.body);
  if (!parsed.success || parsed.data.alerts.length === 0 || !validKeys(parsed.data.alerts)) {
    res.status(400).json({ error: "Enter a name and number, and pick at least one alert." });
    return;
  }
  const { alerts, ...rest } = parsed.data;
  const [recipient] = await db.insert(packingRecipientsTable).values({ ...rest, alerts: serializeAlerts(alerts) }).returning();
  if (!recipient) {
    res.status(500).json({ error: "Failed to add recipient" });
    return;
  }
  await audit(res, "alerts.added", recipient.phone, serializeAlerts(alerts));
  res.status(201).json(AdminCreatePackingRecipientResponse.parse(shapeRecipient(recipient)));
});

// Changes which messages a number gets. Picking none pauses the number (it receives nothing). For a number that
// only exists in the server settings, this saves it as a normal number with the chosen messages.
router.patch("/packing-recipients/:id", requirePermission("packing"), async (req, res) => {
  const parsed = AdminUpdatePackingRecipientBody.safeParse(req.body);
  if (!parsed.success || !validKeys(parsed.data.alerts)) {
    res.status(400).json({ error: "Those messages aren't recognised." });
    return;
  }
  const alerts = serializeAlerts(parsed.data.alerts);
  const id = req.params.id;

  let recipient: PackingRecipient | undefined;
  const serverMatch = /^server-(\d+)$/.exec(id);
  if (serverMatch) {
    const fromServer = envRecipients()[Number(serverMatch[1])];
    if (!fromServer) {
      res.status(404).json({ error: "Number not found." });
      return;
    }
    const existing = (await db.select().from(packingRecipientsTable)).find((row) => last10(row.phone) === last10(fromServer.phone));
    if (existing) {
      [recipient] = await db.update(packingRecipientsTable).set({ alerts }).where(eq(packingRecipientsTable.id, existing.id)).returning();
    } else {
      [recipient] = await db.insert(packingRecipientsTable).values({ name: "Admin number", phone: fromServer.phone, alerts }).returning();
    }
  } else if (isRealId(id)) {
    [recipient] = await db.update(packingRecipientsTable).set({ alerts }).where(eq(packingRecipientsTable.id, id)).returning();
  }
  if (!recipient) {
    res.status(404).json({ error: "Number not found." });
    return;
  }
  await audit(res, "alerts.changed", recipient.phone, alerts || "none (paused)");
  res.json(AdminUpdatePackingRecipientResponse.parse(shapeRecipient(recipient)));
});

router.delete("/packing-recipients/:id", requirePermission("packing"), async (req, res) => {
  const { id } = req.params;
  if (!isRealId(id)) {
    res.status(400).json({ error: "Numbers set in the server settings can't be removed here. Untick all messages to pause one." });
    return;
  }
  await db.delete(packingRecipientsTable).where(eq(packingRecipientsTable.id, id));
  res.json(AdminDeletePackingRecipientResponse.parse({ ok: true }));
});

export default router;
