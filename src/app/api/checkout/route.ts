import { eq } from "drizzle-orm";
import { z } from "zod";

import { env } from "@/lib/env";
import { ipHash } from "@/lib/hash";
import { clientIp } from "@/lib/request";
import { db } from "@/server/db/client";
import { ticketTiers } from "@/server/db/schema";
import { placeHold } from "@/server/inventory";
import { confirmOrder } from "@/server/payments/confirm";
import { getPaymentProvider } from "@/server/payments/provider";

// Shape only: placeHold owns the business rules and names the one that failed.
const bodySchema = z.object({
  tierId: z.string(),
  quantity: z.number(),
  buyerName: z.string(),
  buyerEmail: z.string().trim(),
});

export async function POST(req: Request): Promise<Response> {
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return Response.json({ error: "invalid_request" }, { status: 400 });
  const { tierId, quantity, buyerEmail } = body.data;

  const hold = await placeHold({ ...body.data, ipHash: ipHash(clientIp(req)) });
  if (!hold.ok) return Response.json({ reason: hold.reason }, { status: 409 });
  const { reference } = hold;

  const [tier] = await db
    .select({ priceKobo: ticketTiers.priceKobo })
    .from(ticketTiers)
    .where(eq(ticketTiers.id, tierId));
  const amountKobo = tier.priceKobo * quantity;

  if (amountKobo === 0) {
    await confirmOrder(reference, undefined, { skipVerify: true });
    return Response.json({ redirectUrl: `/orders/${reference}` });
  }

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
    return Response.json({ error: "payment_unavailable" }, { status: 502 });
  }
}
