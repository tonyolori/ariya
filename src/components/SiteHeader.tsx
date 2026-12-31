import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { SiteHeaderBar, type HeaderCurrent } from "@/components/SiteHeaderBar";
import { shortTimeLeft, timeLeft } from "@/lib/time-left";
import { getSession } from "@/server/sandbox";

/**
 * The site header, told on the server whether the visitor is in a demo sandbox: the signed
 * cookie decides, never a script reading it in the browser.
 */
export async function SiteHeader(props: {
  search?: ReactNode;
  searchOpen?: boolean;
  current?: HeaderCurrent;
}) {
  const session = getSession(await cookies());
  return <SiteHeaderBar {...props} demo={session ? { timeLeft: timeLeft(session.expiresAt), short: shortTimeLeft(session.expiresAt) } : null} />;
}
