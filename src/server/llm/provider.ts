import type { z } from "zod";

import { env } from "@/lib/env";
import { fakeProvider } from "@/server/llm/fake";
import { geminiProvider } from "@/server/llm/gemini";

export const EMBEDDING_DIMENSIONS = 768;

export type LLMErrorKind = "timeout" | "rate_limited" | "invalid_output" | "unavailable";

export class LLMError extends Error {
  override readonly name = "LLMError";

  constructor(
    readonly kind: LLMErrorKind,
    options?: { cause?: unknown },
  ) {
    super(`LLM request failed: ${kind}`, options);
  }
}

export type EmbeddingPurpose = "query" | "document";

export type GenerateJsonOptions<T> = {
  system: string;
  prompt: string;
  /** Checks the model's output; what fails is rejected, never repaired. */
  schema: z.ZodType<T>;
  /** Tells the model what shape to answer in. */
  jsonSchema: object;
};

export interface LLMProvider {
  generateJson<T>(options: GenerateJsonOptions<T>): Promise<T>;
  /** One unit vector of EMBEDDING_DIMENSIONS numbers per text, in order. */
  embed(texts: string[], purpose: EmbeddingPurpose): Promise<number[][]>;
}

export function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new LLMError("invalid_output", { cause: result.error });
  return result.data;
}

/** Scales to length 1. A zero vector has no direction, so it stays zero. */
export function normalize(vector: number[]): number[] {
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
}

export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new LLMError("timeout")), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

export function getLLM(): LLMProvider {
  return env.LLM_PROVIDER === "gemini" ? geminiProvider : fakeProvider;
}
