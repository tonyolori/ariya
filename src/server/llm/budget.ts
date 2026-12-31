import { env } from "@/lib/env";
import { hit } from "@/server/ratelimit";

export const LLM_DAILY_KEY = "llm:daily";
const DAY_SECONDS = 24 * 60 * 60;

/**
 * Counts one model call against the whole site's daily allowance and says whether it may go
 * ahead. Every call a visitor can cause goes through here: parse, embeddings and reasons.
 */
export async function spendModelCall(now = new Date()): Promise<boolean> {
  return (await hit(LLM_DAILY_KEY, env.LLM_DAILY_CAP, DAY_SECONDS, now)).allowed;
}
