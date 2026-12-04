import { Router, type IRouter } from "express";
import { z } from "zod";
import { desc, notInArray } from "drizzle-orm";
import { db, ordersTable } from "@workspace/db";
import { requireAdmin, requirePermission } from "../../middlewares/require-admin";
import { isWhatsAppConfigured, sendWhatsAppTemplate } from "../../lib/whatsapp";
import { audit } from "../../lib/audit";

const router: IRouter = Router();
router.use(requireAdmin);

const last10 = (phone: string) => phone.replace(/\D/g, "").slice(-10);
const MAX_PER_REQUEST = 25;

type GraphTemplate = {
  name: string;
  status: string;
  category: string;
  language: string;
  components?: { type: string; text?: string; format?: string; buttons?: { type: string; text?: string; url?: string }[] }[];
};

async function fetchTemplates(): Promise<GraphTemplate[]> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!token || !wabaId) throw new Error("WhatsApp isn't connected on this server (missing business account id).");
  const res = await fetch(`https://graph.facebook.com/v22.0/${wabaId}/message_templates?fields=name,status,category,language,components&limit=200`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json().catch(() => null)) as { data?: GraphTemplate[]; error?: { message?: string } } | null;
  if (!res.ok || !data?.data) throw new Error(data?.error?.message ?? "Could not load the templates from WhatsApp.");
  return data.data;
}

// What the bulk sender can fill in: plain text variables in the body. Templates with a media header or a
// button that takes a variable need extra values this screen doesn't collect, so they are marked unsupported.
function describe(template: GraphTemplate) {
  const body = template.components?.find((c) => c.type === "BODY")?.text ?? "";
  const header = template.components?.find((c) => c.type === "HEADER");
  const buttons = template.components?.find((c) => c.type === "BUTTONS")?.buttons ?? [];
  const variables = [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  const needsExtras = Boolean((header && header.format && header.format !== "TEXT") || header?.text?.includes("{{") || buttons.some((b) => b.url?.includes("{{")));
  return { name: template.name, language: template.language, category: template.category, body, variableCount: variables.length, supported: !needsExtras && !/^\s*$/.test(body) };
}

// Every template with its approval status, for the Templates screen (pending and rejected ones included).
router.get("/whatsapp/templates", requirePermission("whatsapp"), async (_req, res) => {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!token || !wabaId) {
    res.status(503).json({ error: "WhatsApp isn't connected on this server (missing business account id)." });
    return;
  }
  const response = await fetch(`https://graph.facebook.com/v22.0/${wabaId}/message_templates?fields=name,status,category,language,components,rejected_reason&limit=200`, { headers: { Authorization: `Bearer ${token}` } });
  const data = (await response.json().catch(() => null)) as { data?: (GraphTemplate & { rejected_reason?: string })[]; error?: { message?: string } } | null;
  if (!response.ok || !data?.data) {
    res.status(502).json({ error: data?.error?.message ?? "Could not load the templates from WhatsApp." });
    return;
  }
  res.json(
    data.data.map((t) => ({
      name: t.name,
      status: t.status,
      category: t.category,
      language: t.language,
      header: t.components?.find((c) => c.type === "HEADER")?.text ?? null,
      body: t.components?.find((c) => c.type === "BODY")?.text ?? "",
      footer: t.components?.find((c) => c.type === "FOOTER")?.text ?? null,
      buttons: (t.components?.find((c) => c.type === "BUTTONS")?.buttons ?? []).map((b) => ({ type: b.type, text: b.text ?? "", url: b.url ?? null })),
      rejectedReason: t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null,
    })),
  );
});

const CreateTemplateBody = z.object({
  name: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/, "Use lowercase letters, numbers and underscores only, starting with a letter."),
  category: z.enum(["MARKETING", "UTILITY"]),
  language: z.string().min(2).max(10).default("en"),
  body: z.string().trim().min(1).max(1024),
  footer: z.string().trim().max(60).optional(),
  button: z.object({ text: z.string().trim().min(1).max(25), url: z.string().trim().url().max(2000).refine((u) => u.startsWith("https://"), "The link must start with https://") }).optional(),
  examples: z.array(z.string().trim().min(1).max(200)).max(20),
});

// Submits a new template to Meta for approval. It starts as PENDING; Meta usually answers within minutes to a day.
router.post("/whatsapp/templates", requirePermission("whatsapp"), async (req, res) => {
  const parsed = CreateTemplateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check the template details." });
    return;
  }
  const { name, category, language, body, footer, button, examples } = parsed.data;
  const numbers = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  const count = new Set(numbers).size;
  if (numbers.some((n) => n < 1 || n > count) || /\{\{[^}]*[^}\d][^}]*\}\}/.test(body)) {
    res.status(400).json({ error: "Variables must be numbered {{1}}, {{2}}, {{3}} in order, with none skipped." });
    return;
  }
  if (/^\s*\{\{\d+\}\}/.test(body) || /\{\{\d+\}\}\s*$/.test(body)) {
    res.status(400).json({ error: "WhatsApp doesn't allow a variable at the very start or end of the message - add a few words around it." });
    return;
  }
  if (examples.length !== count) {
    res.status(400).json({ error: `Give a sample value for each of the ${count} variable${count === 1 ? "" : "s"} - Meta needs them to review the template.` });
    return;
  }
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const wabaId = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;
  if (!token || !wabaId) {
    res.status(503).json({ error: "WhatsApp isn't connected on this server (missing business account id)." });
    return;
  }
  const components: Record<string, unknown>[] = [{ type: "BODY", text: body, ...(count > 0 ? { example: { body_text: [examples] } } : {}) }];
  if (footer) components.push({ type: "FOOTER", text: footer });
  if (button) components.push({ type: "BUTTONS", buttons: [{ type: "URL", text: button.text, url: button.url }] });

  const response = await fetch(`https://graph.facebook.com/v22.0/${wabaId}/message_templates`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, category, language, components }),
  });
  const data = (await response.json().catch(() => null)) as { id?: string; status?: string; error?: { message?: string; error_user_msg?: string } } | null;
  if (!response.ok) {
    res.status(502).json({ error: data?.error?.error_user_msg ?? data?.error?.message ?? "WhatsApp rejected the template." });
    return;
  }
  await audit(res, "whatsapp.template_submitted", name, category);
  res.json({ id: data?.id ?? null, status: data?.status ?? "PENDING" });
});

// Approved templates that can be broadcast. Login-code (authentication) templates are never offered.
router.get("/whatsapp/bulk/templates", requirePermission("whatsapp"), async (_req, res) => {
  try {
    const templates = (await fetchTemplates()).filter((t) => t.status === "APPROVED" && t.category !== "AUTHENTICATION");
    res.json(templates.map(describe));
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Could not load the templates." });
  }
});

// Everyone who has ordered (cancelled orders ignored), one row per phone number.
router.get("/whatsapp/bulk/customers", requirePermission("whatsapp"), async (_req, res) => {
  const orders = await db
    .select({ name: ordersTable.customerName, phone: ordersTable.phone, city: ordersTable.city, state: ordersTable.state, total: ordersTable.total, createdAt: ordersTable.createdAt, source: ordersTable.source })
    .from(ordersTable)
    .where(notInArray(ordersTable.status, ["cancelled", "draft"]))
    .orderBy(desc(ordersTable.createdAt));

  const byPhone = new Map<string, { phone: string; name: string; city: string; state: string | null; orders: number; spent: number; lastOrderAt: string; firstOrderAt: string }>();
  for (const order of orders) {
    const key = last10(order.phone);
    if (key.length !== 10) continue;
    const existing = byPhone.get(key);
    if (existing) {
      existing.orders += 1;
      existing.spent += order.total;
      existing.firstOrderAt = order.createdAt.toISOString();
    } else {
      byPhone.set(key, { phone: key, name: order.name, city: order.city, state: order.state, orders: 1, spent: order.total, lastOrderAt: order.createdAt.toISOString(), firstOrderAt: order.createdAt.toISOString() });
    }
  }
  res.json([...byPhone.values()]);
});

const Param = z.discriminatedUnion("type", [
  z.object({ type: z.literal("name") }),
  z.object({ type: z.literal("city") }),
  z.object({ type: z.literal("text"), text: z.string().trim().min(1).max(500) }),
]);
const SendBody = z.object({
  template: z.string().min(1),
  language: z.string().min(1).default("en"),
  params: z.array(Param).max(20),
  phones: z.array(z.string()).min(1).max(MAX_PER_REQUEST),
});

// Sends to one small batch (the screen calls this repeatedly, so a long list never hits a request timeout).
router.post("/whatsapp/bulk/send", requirePermission("whatsapp"), async (req, res) => {
  const parsed = SendBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: `Send at most ${MAX_PER_REQUEST} numbers at a time, with a template chosen.` });
    return;
  }
  if (!isWhatsAppConfigured()) {
    res.status(503).json({ error: "WhatsApp isn't connected on this server." });
    return;
  }
  const { template, language, params, phones } = parsed.data;

  let found: GraphTemplate | undefined;
  try {
    found = (await fetchTemplates()).find((t) => t.name === template && t.language === language);
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Could not check the template." });
    return;
  }
  if (!found || found.status !== "APPROVED" || found.category === "AUTHENTICATION") {
    res.status(400).json({ error: "That template isn't approved for sending." });
    return;
  }
  const info = describe(found);
  if (!info.supported) {
    res.status(400).json({ error: "This template has a media header or a button with a variable, which bulk send doesn't support yet." });
    return;
  }
  if (params.length !== info.variableCount) {
    res.status(400).json({ error: `This template has ${info.variableCount} variable${info.variableCount === 1 ? "" : "s"} - fill in all of them.` });
    return;
  }

  // Names and cities come from the orders, never from the browser.
  const orders = await db.select({ name: ordersTable.customerName, phone: ordersTable.phone, city: ordersTable.city }).from(ordersTable).orderBy(desc(ordersTable.createdAt));
  const known = new Map<string, { name: string; city: string }>();
  for (const order of orders) if (!known.has(last10(order.phone))) known.set(last10(order.phone), { name: order.name, city: order.city });

  const unique = [...new Set(phones.map(last10).filter((p) => p.length === 10))];
  const results: { phone: string; ok: boolean; error?: string }[] = [];
  for (const phone of unique) {
    const customer = known.get(phone);
    const values = params.map((param) =>
      param.type === "name" ? (customer?.name.trim().split(/\s+/)[0] || "there") : param.type === "city" ? (customer?.city.trim() || "your city") : param.text.replace(/\s*[\r\n]+\s*/g, " "),
    );
    try {
      await sendWhatsAppTemplate(phone, template, values);
      results.push({ phone, ok: true });
    } catch (err) {
      results.push({ phone, ok: false, error: err instanceof Error ? err.message.slice(0, 300) : "Failed" });
    }
  }

  await audit(res, "whatsapp.bulk_send", template, `${results.filter((r) => r.ok).length}/${results.length} accepted`);
  res.json({ results });
});

export default router;
