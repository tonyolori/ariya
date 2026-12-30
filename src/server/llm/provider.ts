import { env } from "@/lib/env";
import type { LLMProvider } from "@/server/llm/core";
import { fakeProvider } from "@/server/llm/fake";
import { geminiProvider } from "@/server/llm/gemini";

export * from "@/server/llm/core";

export function getLLM(): LLMProvider {
  return env.LLM_PROVIDER === "gemini" ? geminiProvider : fakeProvider;
}
