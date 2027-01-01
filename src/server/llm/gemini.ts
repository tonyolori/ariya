import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";
import {
  EMBEDDING_DIMENSIONS,
  LLMError,
  normalize,
  validate,
  withTimeout,
  type LLMProvider,
} from "@/server/llm/core";

// gemini-2.5-flash is closed to new API keys; Google names this as its replacement.
export const GEMINI_MODEL = "gemini-3.5-flash-lite";
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";

/** The most texts the Gemini API embeds in one request. */
const EMBEDDING_BATCH_SIZE = 100;

/** Seeding and publishing embed whole batches, and nobody is waiting on a search. */
const DOCUMENT_EMBEDDING_TIMEOUT_MS = 30_000;

const TASK_TYPES = { query: "RETRIEVAL_QUERY", document: "RETRIEVAL_DOCUMENT" } as const;

let client: GoogleGenAI | undefined;
const models = () => (client ??= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })).models;

function toLLMError(error: unknown): LLMError {
  if (error instanceof LLMError) return error;
  const cause = { cause: error };
  if (error instanceof ApiError && error.status === 429) return new LLMError("rate_limited", cause);
  // We abort only after withTimeout gives up, so this abort came from the SDK or the network.
  if (error instanceof Error && error.name === "AbortError") return new LLMError("timeout", cause);
  if (error instanceof SyntaxError) return new LLMError("invalid_output", cause);
  return new LLMError("unavailable", cause);
}

/** One attempt (the SDK does not retry unless asked), cancelled after the timeout. */
async function call<T>(
  run: (abortSignal: AbortSignal) => Promise<T>,
  timeoutMs: number = LIMITS.llmTimeoutMs,
): Promise<T> {
  const controller = new AbortController();
  try {
    return await withTimeout(run(controller.signal), timeoutMs);
  } catch (error) {
    controller.abort();
    throw toLLMError(error);
  }
}

/**
 * The free tier counts every text in a batch against a per-minute quota (100 a minute), so
 * the second batch of a 150-event seed is refused. Document embeds have nobody waiting on
 * them: wait out the minute and try again. Searches never wait.
 */
const RATE_LIMIT_WAIT_MS = 60_000;
const RATE_LIMIT_RETRIES = 3;

async function retryRateLimited<T>(run: () => Promise<T>): Promise<T> {
  for (let retries = 0; ; retries++) {
    try {
      return await run();
    } catch (error) {
      const limited = error instanceof LLMError && error.kind === "rate_limited";
      if (!limited || retries === RATE_LIMIT_RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, RATE_LIMIT_WAIT_MS));
    }
  }
}

export const geminiProvider: LLMProvider = {
  async generateJson({ system, prompt, schema, jsonSchema, timeoutMs }) {
    const response = await call((abortSignal) =>
      models().generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseSchema: jsonSchema,
          // Filling in a form needs no reasoning, and thinking eats into the timeout.
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          abortSignal,
        },
      }),
      timeoutMs,
    );
    let value: unknown;
    try {
      value = JSON.parse(response.text ?? "");
    } catch (error) {
      throw new LLMError("invalid_output", { cause: error });
    }
    return validate(schema, value);
  },

  async embed(texts, purpose) {
    const vectors: number[][] = [];
    const timeoutMs = purpose === "document" ? DOCUMENT_EMBEDDING_TIMEOUT_MS : LIMITS.llmTimeoutMs;
    for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
      const contents = texts.slice(start, start + EMBEDDING_BATCH_SIZE);
      const attempt = () =>
        call(
          (abortSignal) =>
            models().embedContent({
              model: GEMINI_EMBEDDING_MODEL,
              contents,
              config: {
                outputDimensionality: EMBEDDING_DIMENSIONS,
                taskType: TASK_TYPES[purpose],
                abortSignal,
              },
            }),
          timeoutMs,
        );
      const { embeddings = [] } =
        purpose === "document" ? await retryRateLimited(attempt) : await attempt();
      const complete =
        embeddings.length === contents.length &&
        embeddings.every(({ values }) => values?.length === EMBEDDING_DIMENSIONS);
      if (!complete) throw new LLMError("invalid_output");
      // Gemini only returns unit vectors at its full size, not at 768.
      vectors.push(...embeddings.map(({ values }) => normalize(values!)));
    }
    return vectors;
  },
};
