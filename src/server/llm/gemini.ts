import { ApiError, GoogleGenAI } from "@google/genai";

import { LIMITS } from "@/lib/constants";
import { env } from "@/lib/env";
import {
  EMBEDDING_DIMENSIONS,
  LLMError,
  normalize,
  validate,
  withTimeout,
  type LLMProvider,
} from "@/server/llm/provider";

export const GEMINI_MODEL = "gemini-2.5-flash";
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-001";

/** The most texts the Gemini API embeds in one request. */
const EMBEDDING_BATCH_SIZE = 100;

const TASK_TYPES = { query: "RETRIEVAL_QUERY", document: "RETRIEVAL_DOCUMENT" } as const;

let client: GoogleGenAI | undefined;
const models = () => (client ??= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })).models;

function toLLMError(error: unknown): LLMError {
  if (error instanceof LLMError) return error;
  const cause = { cause: error };
  if (error instanceof ApiError && error.status === 429) return new LLMError("rate_limited", cause);
  // The abort signal below can fire just before withTimeout does.
  if (error instanceof Error && error.name === "AbortError") return new LLMError("timeout", cause);
  if (error instanceof SyntaxError) return new LLMError("invalid_output", cause);
  return new LLMError("unavailable", cause);
}

/** One attempt (the SDK does not retry unless asked), cancelled after the timeout. */
async function call<T>(run: (abortSignal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  try {
    return await withTimeout(run(controller.signal), LIMITS.llmTimeoutMs);
  } catch (error) {
    controller.abort();
    throw toLLMError(error);
  }
}

export const geminiProvider: LLMProvider = {
  async generateJson({ system, prompt, schema, jsonSchema }) {
    const response = await call((abortSignal) =>
      models().generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseSchema: jsonSchema,
          abortSignal,
        },
      }),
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
    for (let start = 0; start < texts.length; start += EMBEDDING_BATCH_SIZE) {
      const contents = texts.slice(start, start + EMBEDDING_BATCH_SIZE);
      const { embeddings = [] } = await call((abortSignal) =>
        models().embedContent({
          model: GEMINI_EMBEDDING_MODEL,
          contents,
          config: {
            outputDimensionality: EMBEDDING_DIMENSIONS,
            taskType: TASK_TYPES[purpose],
            abortSignal,
          },
        }),
      );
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
