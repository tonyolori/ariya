import { env } from "@/lib/env";
import { confirmOrder } from "@/server/payments/confirm";

/** Where the provider sends the buyer back to. */
export async function GET(req: Request): Promise<Response> {
  const reference = new URL(req.url).searchParams.get("reference");
  if (!reference) return Response.redirect(new URL("/", env.APP_URL), 303);

  try {
    await confirmOrder(reference);
  } catch (error) {
    // The order page shows where things stand; the webhook confirms independently.
    console.error(`Callback could not confirm order ${reference}`, error);
  }
  return Response.redirect(new URL(`/orders/${encodeURIComponent(reference)}`, env.APP_URL), 303);
}
