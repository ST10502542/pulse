import { todayIn } from "@/server/domain/dates";
import { validation } from "@/server/errors";
import { execute } from "@/server/insights/answer";
import { ollamaEnabled, rephrase } from "@/server/insights/ollama";
import { parse } from "@/server/insights/parse";
import { MAX_QUESTION_LENGTH } from "@/server/insights/prompts";
import type { AskAnswer } from "@/server/insights/types";
import { rateLimit } from "@/server/rate-limit";
import { loadLedger } from "./data";
import type { Ctx } from "@/server/context";

/** Read-only by construction: only loadLedger touches the DB; parse and execute are pure. The question is never logged. */
export async function ask(ctx: Ctx, question: string, now: Date): Promise<AskAnswer> {
  const q = question.trim();
  if (!q || q.length > MAX_QUESTION_LENGTH) throw validation({ question: [`Questions are limited to ${MAX_QUESTION_LENGTH} characters.`] });
  rateLimit(`ask:${ctx.userId}`, 30, 60_000);
  const parsed = parse(q);
  const answer = execute(parsed, loadLedger(ctx), todayIn(ctx.timezone, now));
  if (answer.kind !== "answer" || !ollamaEnabled()) return answer;
  // Product/country names are imported data: digits in them would join the guard's allowed number set, letting an injected name pass its numbers off as facts.
  const named = parsed.intent.kind === "top_products" || parsed.intent.kind === "countries";
  if (named && answer.numbers?.some((r) => /\d/.test(r.label))) return answer;
  const reworded = await rephrase(answer.message);
  return reworded ? { ...answer, message: reworded, label: "Local AI" } : answer;
}
