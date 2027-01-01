import { ApiError, ThinkingLevel } from "@google/genai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { fakeLLM } from "@/server/llm/fake";
import { GEMINI_EMBEDDING_MODEL, GEMINI_MODEL, geminiProvider } from "@/server/llm/gemini";
import { getLLM, LLMError, withTimeout } from "@/server/llm/provider";

const sdk = vi.hoisted(() => ({ generateContent: vi.fn(), embedContent: vi.fn() }));

vi.mock("@google/genai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@google/genai")>()),
  GoogleGenAI: class {
    models = sdk;
  },
}));

const schema = z.object({ area: z.string().optional() });
const request = { system: "system text", prompt: "prompt text", schema, jsonSchema: {} };

const cosine = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const norm = (a: number[]) => Math.sqrt(cosine(a, a));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  fakeLLM.reset();
});

describe("fake embed", () => {
  it("is deterministic and similar texts score higher", async () => {
    const texts = ["live music lekki", "acoustic live music", "tech meetup"];
    const [query, similar, other] = await getLLM().embed(texts, "query");
    const [again] = await getLLM().embed(["Live music, in LEKKI!"], "document");

    expect(again).toEqual(query);
    expect(cosine(query, similar)).toBeGreaterThan(cosine(query, other));
  });

  it("returns unit vectors of length 768, also for empty text", async () => {
    const [words, empty, stopwords] = await getLLM().embed(["jazz night", "", "in the"], "query");

    for (const vector of [words, empty, stopwords]) {
      expect(vector).toHaveLength(768);
      expect(norm(vector)).toBeCloseTo(1);
    }
    expect(stopwords).toEqual(empty);
  });
});

describe("fake generateJson", () => {
  it("returns empty filters by default", async () => {
    await expect(getLLM().generateJson(request)).resolves.toEqual({});
  });

  it("returns the programmed value and counts calls", async () => {
    fakeLLM.respondWith(({ system, prompt }) => ({ area: `${system}|${prompt}` }));

    await expect(getLLM().generateJson(request)).resolves.toEqual({
      area: "system text|prompt text",
    });
    expect(fakeLLM.calls).toBe(1);

    fakeLLM.reset();
    expect(fakeLLM.calls).toBe(0);
    await expect(getLLM().generateJson(request)).resolves.toEqual({});
  });

  it("throws invalid_output when schema fails", async () => {
    fakeLLM.respondWith(() => ({ area: 42 }));

    await expect(getLLM().generateJson(request)).rejects.toMatchObject({
      name: "LLMError",
      kind: "invalid_output",
    });
  });

  it("simulates provider errors until reset", async () => {
    fakeLLM.failWith("rate_limited");

    await expect(getLLM().generateJson(request)).rejects.toMatchObject({ kind: "rate_limited" });
    await expect(getLLM().embed(["x"], "query")).rejects.toMatchObject({ kind: "rate_limited" });

    fakeLLM.reset();
    await expect(getLLM().generateJson(request)).resolves.toEqual({});
  });
});

describe("withTimeout", () => {
  it("rejects with LLMError timeout after 4000ms", async () => {
    vi.useFakeTimers();
    const settled = vi.fn();
    const result = withTimeout(new Promise(() => {}), 4000).catch((error: unknown) => error);
    void result.then(settled);

    await vi.advanceTimersByTimeAsync(3999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    const error = await result;
    expect(error).toBeInstanceOf(LLMError);
    expect(error).toMatchObject({ kind: "timeout" });
  });

  it("clears its timer when the promise resolves or rejects", async () => {
    vi.useFakeTimers();

    await expect(withTimeout(Promise.resolve("ok"), 4000)).resolves.toBe("ok");
    await expect(withTimeout(Promise.reject(new Error("boom")), 4000)).rejects.toThrow("boom");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("gemini provider", () => {
  beforeEach(() => {
    sdk.generateContent.mockResolvedValue({ text: '{"area":"Yaba"}' });
  });

  it("asks for JSON with the given schema", async () => {
    const jsonSchema = { type: "object", properties: { area: { type: "string" } } };

    await expect(geminiProvider.generateJson({ ...request, jsonSchema })).resolves.toEqual({
      area: "Yaba",
    });
    expect(sdk.generateContent).toHaveBeenCalledWith({
      model: GEMINI_MODEL,
      contents: "prompt text",
      config: {
        systemInstruction: "system text",
        responseMimeType: "application/json",
        responseSchema: jsonSchema,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        abortSignal: expect.any(AbortSignal),
      },
    });
    expect(GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
  });

  it.each([
    ["output that fails the schema", { text: '{"area":42}' }],
    ["output that is not JSON", { text: "```json\n{}\n```" }],
    ["a response with no text", {}],
  ])("throws invalid_output for %s", async (_name, response) => {
    sdk.generateContent.mockResolvedValue(response);

    await expect(geminiProvider.generateJson(request)).rejects.toMatchObject({
      kind: "invalid_output",
    });
  });

  it.each([
    ["HTTP 429", new ApiError({ status: 429, message: "quota" }), "rate_limited"],
    ["HTTP 503", new ApiError({ status: 503, message: "down" }), "unavailable"],
    ["a network failure", new TypeError("fetch failed"), "unavailable"],
    ["an aborted request", new DOMException("aborted", "AbortError"), "timeout"],
  ])("maps %s", async (_name, cause, kind) => {
    sdk.generateContent.mockRejectedValue(cause);
    sdk.embedContent.mockRejectedValue(cause);

    await expect(geminiProvider.generateJson(request)).rejects.toMatchObject({ kind, cause });
    await expect(geminiProvider.embed(["x"], "query")).rejects.toMatchObject({ kind, cause });
  });

  it("times out a call that never answers", async () => {
    vi.useFakeTimers();
    sdk.generateContent.mockReturnValue(new Promise(() => {}));
    const result = geminiProvider.generateJson(request).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(4000);

    await expect(result).resolves.toMatchObject({ kind: "timeout" });
  });

  it("aborts the request it gave up on", async () => {
    vi.useFakeTimers();
    sdk.generateContent.mockReturnValue(new Promise(() => {}));
    const result = geminiProvider.generateJson(request).catch((error: unknown) => error);
    const { abortSignal } = sdk.generateContent.mock.calls[0][0].config;

    await vi.advanceTimersByTimeAsync(3999);
    expect(abortSignal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await result;
    expect(abortSignal.aborted).toBe(true);
  });

  it.each([
    ["query", 4000],
    ["document", 30_000],
  ] as const)("gives a %s embedding batch %ims", async (purpose, ms) => {
    vi.useFakeTimers();
    sdk.embedContent.mockReturnValue(new Promise(() => {}));
    const settled = vi.fn();
    const result = geminiProvider.embed(["jazz"], purpose).catch((error: unknown) => error);
    void result.then(settled);

    await vi.advanceTimersByTimeAsync(ms - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toMatchObject({ kind: "timeout" });
  });

  const embeddings = (count: number) => ({
    embeddings: Array.from({ length: count }, () => ({ values: Array(768).fill(2) })),
  });

  it.each([
    ["query", "RETRIEVAL_QUERY"],
    ["document", "RETRIEVAL_DOCUMENT"],
  ] as const)("embeds for %s with 768 normalised dimensions", async (purpose, taskType) => {
    sdk.embedContent.mockResolvedValue(embeddings(1));

    const [vector] = await geminiProvider.embed(["jazz"], purpose);

    expect(norm(vector)).toBeCloseTo(1);
    expect(sdk.embedContent).toHaveBeenCalledWith({
      model: GEMINI_EMBEDDING_MODEL,
      contents: ["jazz"],
      config: { outputDimensionality: 768, taskType, abortSignal: expect.any(AbortSignal) },
    });
    expect(GEMINI_EMBEDDING_MODEL).toBe("gemini-embedding-001");
  });

  it("waits a minute and retries a rate-limited document batch, but not a query", async () => {
    vi.useFakeTimers();
    const quota = new ApiError({ status: 429, message: "quota" });
    sdk.embedContent.mockRejectedValueOnce(quota).mockResolvedValueOnce(embeddings(1));
    const result = geminiProvider.embed(["jazz"], "document");

    await vi.advanceTimersByTimeAsync(59_999);
    expect(sdk.embedContent).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toHaveLength(1);
    expect(sdk.embedContent).toHaveBeenCalledTimes(2);

    sdk.embedContent.mockRejectedValueOnce(quota);
    await expect(geminiProvider.embed(["jazz"], "query")).rejects.toMatchObject({
      kind: "rate_limited",
    });
  });

  it("gives up on a document batch after three retries", async () => {
    vi.useFakeTimers();
    sdk.embedContent.mockRejectedValue(new ApiError({ status: 429, message: "quota" }));
    const result = geminiProvider.embed(["jazz"], "document").catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(3 * 60_000);

    await expect(result).resolves.toMatchObject({ kind: "rate_limited" });
    expect(sdk.embedContent).toHaveBeenCalledTimes(4);
  });

  it("splits large inputs into batches of 100 and keeps their order", async () => {
    sdk.embedContent.mockImplementation(async ({ contents }: { contents: string[] }) =>
      embeddings(contents.length),
    );
    const texts = Array.from({ length: 150 }, (_, i) => `event ${i}`);

    await expect(geminiProvider.embed(texts, "document")).resolves.toHaveLength(150);
    expect(sdk.embedContent.mock.calls.map(([call]) => call.contents)).toEqual([
      texts.slice(0, 100),
      texts.slice(100),
    ]);
  });

  it.each([
    ["too few vectors", { embeddings: [] }],
    ["a vector of the wrong length", { embeddings: [{ values: [1, 2] }] }],
  ])("throws invalid_output for %s", async (_name, response) => {
    sdk.embedContent.mockResolvedValue(response);

    await expect(geminiProvider.embed(["x"], "query")).rejects.toMatchObject({
      kind: "invalid_output",
    });
  });
});

describe("getLLM", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["fake", "fakeProvider", "@/server/llm/fake"],
    ["gemini", "geminiProvider", "@/server/llm/gemini"],
  ])("picks the %s provider from LLM_PROVIDER", async (name, exported, path) => {
    vi.resetModules();
    vi.stubEnv("LLM_PROVIDER", name);
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fresh = await import("@/server/llm/provider");

    expect(fresh.getLLM()).toBe((await import(path))[exported]);
  });
});
