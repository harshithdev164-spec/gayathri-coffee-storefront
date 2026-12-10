import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, settingsTable } from "@workspace/db";

// Questions and answers the team writes in Admin → WhatsApp, which the bot uses word for word.
// Matching is by keywords, not AI: an entry answers a message that contains any of its keywords.
export const BOT_KNOWLEDGE_KEY = "whatsapp_bot_knowledge";

export const BotKnowledgeSchema = z
  .array(
    z.object({
      question: z.string().trim().min(2).max(160),
      keywords: z.string().trim().min(2).max(300),
      answer: z.string().trim().min(2).max(2000),
    }),
  )
  .max(100);

export type BotKnowledge = z.infer<typeof BotKnowledgeSchema>;

export async function readBotKnowledge(): Promise<BotKnowledge> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, BOT_KNOWLEDGE_KEY)).limit(1);
  if (!row) return [];
  try {
    const parsed = BotKnowledgeSchema.safeParse(JSON.parse(row.value));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

// The saved answer whose keywords best match the message (most keywords found wins), or null.
export async function matchBotKnowledge(text: string): Promise<string | null> {
  const message = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
  let best: { answer: string; hits: number } | null = null;
  for (const entry of await readBotKnowledge()) {
    const keywords = entry.keywords.split(",").map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 2);
    const hits = keywords.filter((k) => message.includes(k)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { answer: entry.answer, hits };
  }
  return best?.answer ?? null;
}
