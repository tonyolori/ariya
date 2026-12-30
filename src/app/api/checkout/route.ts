import type { NextRequest } from "next/server";
import { z } from "zod";

import { env } from "@/lib/env";
import { ipHash } from "@/lib/hash";
import { clientIp } from "@/lib/request";
import { tierVisibleTo } from "@/server/catalog";
import { placeHold, releaseHold } from "@/server/inventory";
import { confirmOrder } from "@/server/payments/confirm";
import { getPaymentProvider } from "@/server/payments/provider";
import { getViewer } from "@/server/sandbox";

// Shape only: placeHold owns the business rules and names the one that failed.
const bodySchema = z.object({
  tierId: z.string(),
  quantity: z.number(),
  buyerName: z.string(),
  buyerEmail: z.string().trim(),
});

/** A free order never reaches the provider, so it is confirmed here. */
async function confirmFree(reference: string): Promise<Response> {
  try {
    const { status } = await confirmOrder(reference, undefined, { skipVerify: true });
    if (status === "paid") return Response.json({ redirectUrl: `/orders/${reference}` });
    // The hold lapsed and the tier sold out before it could be confirmed.
    if (status === "paid_unfulfilled") {
      return Response.json({ reason: "sold_out" }, { status: 409 });
    }
    console.error(`Free order ${reference} came back ${status}`);
  } catch (error) {
    console.error(`Could not confirm free order ${reference}`, error);
  }
  return Response.json({ error: "checkout_failed" }, { status: 500 });
}

export async function POST(req: NextRequest): Promise<Response> {
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid_request" }, { status: 400 });
  const { tierId, buyerEmail } = body.data;

  // A sandbox's events are its owner's alone: to anyone else the tier does not exist.
  if (!(await tierVisibleTo(tierId, getViewer(req.cookies)))) {
    return Response.json({ reason: "event_unavailable" }, { status: 404 });
  }

  const hold = await placeHold({ ...body.data, ipHash: ipHash(clientIp(req)) });
  if (!hold.ok) return Response.json({ reason: hold.reason }, { status: 409 });
  const { reference, amountKobo } = hold;

  if (amountKobo === 0) return confirmFree(reference);

  try {
    const { authorizationUrl } = await getPaymentProvider().initialize({
      reference,
      amountKobo,
      email: buyerEmail,
      callbackUrl: new URL("/checkout/callback", env.APP_URL).toString(),
    });
    return Response.json({ redirectUrl: authorizationUrl });
  } catch (error) {
    console.error(`Could not start payment for order ${reference}`, error);
    await releaseHold(reference).catch((releaseError) => {
      // The hold still expires on its own.
      console.error(`Could not release order ${reference}`, releaseError);
    });
    return Response.json({ error: "payment_unavailable" }, { status: 502 });
  }
}
