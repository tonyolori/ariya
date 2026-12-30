import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn<typeof fetch>();
const MAIL = { to: "ada@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

/** `env` caches on first read, so each test loads a fresh module graph. */
async function resend() {
  vi.resetModules();
  const email = await import("@/server/email");
  return email.getEmailProvider();
}

beforeEach(() => {
  vi.stubEnv("EMAIL_PROVIDER", "resend");
  vi.stubEnv("RESEND_API_KEY", "re_dummy");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("resend provider", () => {
  it("posts the mail from the Ariya sender", async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"id":"1"}', { status: 200 }));

    await (await resend()).send(MAIL);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(init?.body as string)).toMatchObject({
      ...MAIL,
      from: "Ariya <tickets@ariya.tonyolori.com>",
    });
  });

  it("throws when Resend refuses the mail", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('{"name":"validation_error","message":"bad from"}', { status: 422 }),
    );

    await expect((await resend()).send(MAIL)).rejects.toThrow("validation_error: bad from");
  });

  it("gives up on a hung send after 8 seconds", async () => {
    const timeout = new AbortController();
    const spy = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
    fetchMock.mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    );

    const sending = (await resend()).send(MAIL);
    const refused = expect(sending).rejects.toThrow();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    timeout.abort();

    await refused;
    expect(spy).toHaveBeenCalledWith(8000);
  });
});
