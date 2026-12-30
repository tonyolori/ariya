import { z } from "zod";

import { confirmOrder } from "@/server/payments/confirm";
import { getPaymentProvider } from "@/server/payments/provider";

const chargeSchema = z.object({
  event: z.literal("charge.success"),
  data: z.object({ reference: z.string() }),
});

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function POST(req: Request): Promise<Response> {
  // The signature covers the exact bytes sent, so read the body as text first.
  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature");
  if (!getPaymentProvider().verifyWebhook(rawBody, signature)) {
    return new Response(null, { status: 401 });
  }

  const charge = chargeSchema.safeParse(parseJson(rawBody));
  if (charge.success) {
    const { reference } = charge.data.data;
    try {
      await confirmOrder(reference);
    } catch (error) {
      console.error(`Webhook could not confirm order ${reference}`, error);
      // Ask Paystack to send it again; confirming is safe to repeat.
      return new Response(null, { status: 500 });
    }
  }
  return new Response(null, { status: 200 });
}
