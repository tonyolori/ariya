import { NextResponse, type NextRequest } from "next/server";

import { env } from "@/lib/env";
import { ipHash } from "@/lib/hash";
import { clientIp } from "@/lib/request";
import { LimitError } from "@/server/errors";
import { createSandbox, readSession, SESSION_COOKIE, signSession } from "@/server/sandbox";

const seeOther = (path: string) => NextResponse.redirect(new URL(path, env.APP_URL), 303);

/** "Try the organizer demo": gives the visitor a sandbox of their own. */
export async function POST(req: NextRequest): Promise<NextResponse> {
  if (readSession(req.cookies.get(SESSION_COOKIE)?.value)) return seeOther("/organizer");

  let sandbox;
  try {
    sandbox = await createSandbox(ipHash(clientIp(req)));
  } catch (error) {
    if (error instanceof LimitError) {
      return seeOther(error.scope === "site" ? "/demo?limited=today" : "/demo?limited=1");
    }
    // A button never ends on an error page: say what happened and offer the way back.
    console.error("Could not start a demo", error);
    return seeOther("/demo?limited=failed");
  }

  const { sandboxId, organizerId, expiresAt } = sandbox;
  const response = seeOther("/organizer");
  response.cookies.set(SESSION_COOKIE, signSession(sandboxId, organizerId, expiresAt), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: env.APP_URL.startsWith("https"),
    maxAge: Math.floor((expiresAt.getTime() - Date.now()) / 1000),
  });
  return response;
}
