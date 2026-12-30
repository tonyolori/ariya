import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// HMAC-SHA512 of BODY under SECRET, computed with openssl rather than the code under test.
const SECRET = "sk_test_dummy";
const BODY = '{"event":"charge.success","data":{"reference":"ariya-0123456789abcdef01234567"}}';
const SIGNATURE = "ed6851311d96aeda8d201c381a2bb1832305c0a874b9e46ac468dbf6a455515c860e11c9425b35bc24b95dc6c349f5aa41cfe58eaf520e8194bb32e6b66fd23d";

const fetchMock = vi.fn();

/** `env` caches on first read, so each test loads a fresh module graph. */
async function paystack() {
  vi.resetModules();
  const provider = await import("@/server/payments/provider");
  return provider.getPaymentProvider();
}

function reply(data: unknown, init: { status?: number; ok?: boolean } = {}) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify({ status: init.ok ?? true, message: "msg", data }), {
      status: init.status ?? 200,
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("PAYMENT_PROVIDER", "paystack");
  vi.stubEnv("PAYSTACK_SECRET_KEY", SECRET);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("paystack webhook signature", () => {
  it("accepts the signature of the body", async () => {
    expect((await paystack()).verifyWebhook(BODY, SIGNATURE)).toBe(true);
  });

  it.each([
    ["a tampered body", BODY.replace("4567", "4568"), SIGNATURE],
    ["a missing signature", BODY, null],
    ["a short signature", BODY, SIGNATURE.slice(0, -2)],
    ["a padded signature", BODY, `${SIGNATURE}zz`],
    ["a non-hex signature", BODY, "z".repeat(SIGNATURE.length)],
  ])("rejects %s", async (_label, body, signature) => {
    expect((await paystack()).verifyWebhook(body, signature)).toBe(false);
  });
});

describe("paystack HTTP", () => {
  const authorization = { Authorization: `Bearer ${SECRET}` };

  it("initializes a transaction", async () => {
    reply({ authorization_url: "https://checkout.paystack.com/x" });

    const result = await (await paystack()).initialize({
      reference: "ariya-0123456789abcdef01234567",
      amountKobo: 1_500_000,
      email: "ada@example.com",
      callbackUrl: "http://localhost:3000/checkout/callback",
    });

    expect(result).toEqual({ authorizationUrl: "https://checkout.paystack.com/x" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.paystack.co/transaction/initialize");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ ...authorization, "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({
      email: "ada@example.com",
      amount: 1_500_000,
      reference: "ariya-0123456789abcdef01234567",
      callback_url: "http://localhost:3000/checkout/callback",
    });
  });

  it.each([
    ["success", "success"],
    ["failed", "failed"],
    ["abandoned", "pending"],
    ["reversed", "failed"],
    ["ongoing", "pending"],
    ["pending", "pending"],
    ["processing", "pending"],
    ["queued", "pending"],
    ["something_new", "pending"],
  ])("maps the Paystack status %s to %s", async (theirs, ours) => {
    reply({ status: theirs, amount: 750_000 });

    expect(await (await paystack()).verify("ariya/a b")).toEqual({
      status: ours,
      amountKobo: 750_000,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.paystack.co/transaction/verify/ariya%2Fa%20b");
    expect(init.method).toBe("GET");
    expect(init.headers).toMatchObject(authorization);
  });

  it("refunds by reference", async () => {
    reply({});

    await (await paystack()).refund("ariya-0123456789abcdef01234567");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.paystack.co/refund");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ transaction: "ariya-0123456789abcdef01234567" });
  });

  it.each([
    ["an HTTP error", { status: 401 }],
    ["a status:false body", { ok: false }],
  ])("throws on %s", async (_label, init) => {
    reply(null, init);

    await expect((await paystack()).refund("ariya-0123456789abcdef01234567")).rejects.toThrow(/Paystack/);
  });

  it("gives up on a request after 8 seconds by throwing", async () => {
    const timedOut = AbortSignal.abort(new DOMException("timed out", "TimeoutError"));
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timedOut);
    fetchMock.mockImplementationOnce(async (_url: string, init: RequestInit) => {
      init.signal?.throwIfAborted();
      return new Response("{}");
    });

    await expect((await paystack()).verify("ariya-0123456789abcdef01234567")).rejects.toThrow("timed out");
    expect(timeout).toHaveBeenCalledExactlyOnceWith(8000);
    timeout.mockRestore();
  });
});
