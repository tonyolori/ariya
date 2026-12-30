import { createHash } from "node:crypto";

import {
  EMBEDDING_DIMENSIONS,
  LLMError,
  normalize,
  validate,
  type LLMErrorKind,
  type LLMProvider,
} from "@/server/llm/provider";

type Responder = (input: { system: string; prompt: string }) => unknown;

/** No filters at all, so a search falls back to matching on the text alone. */
const emptyFilters: Responder = () => ({});

let responder = emptyFilters;
let failure: LLMErrorKind | undefined;

/** Test controls for the fake provider. */
export const fakeLLM = {
  /** How many times generateJson was called. */
  calls: 0,
  respondWith(fn: Responder): void {
    responder = fn;
  },
  /** Makes every call, embed included, fail until reset. */
  failWith(kind: LLMErrorKind): void {
    failure = kind;
  },
  reset(): void {
    responder = emptyFilters;
    failure = undefined;
    this.calls = 0;
  },
};

const STOPWORDS = new Set(
  "a an and are as at be by for i in is it me my of on or so the to we".split(" "),
);
const HASHES_PER_WORD = 2;

/** Words add up in a few hashed, signed positions, so shared words mean a higher cosine. */
function embedText(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const word of words) {
    if (STOPWORDS.has(word)) continue;
    const digest = createHash("sha256").update(word).digest();
    for (let i = 0; i < HASHES_PER_WORD; i++) {
      const hash = digest.readUInt32BE(i * 4);
      vector[(hash >>> 1) % EMBEDDING_DIMENSIONS] += hash & 1 ? 1 : -1;
    }
  }
  // Nothing to hash: any fixed direction will do.
  if (!vector.some(Boolean)) vector[0] = 1;
  return normalize(vector);
}

/** Stands in for Gemini locally and in tests; env.ts rejects it in production. */
export const fakeProvider: LLMProvider = {
  async generateJson({ system, prompt, schema }) {
    fakeLLM.calls++;
    if (failure) throw new LLMError(failure);
    return validate(schema, responder({ system, prompt }));
  },

  async embed(texts) {
    if (failure) throw new LLMError(failure);
    return texts.map(embedText);
  },
};
