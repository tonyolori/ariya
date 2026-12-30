"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/Button";
import { Notice } from "@/components/Notice";

const EVERY_MS = 3000;
const FOR_MS = 30_000;

/** Re-reads the order every 3 s for up to 30 s, then hands over to the buyer. */
export function PendingRefresh() {
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (gaveUp) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started >= FOR_MS) {
        clearInterval(timer);
        setGaveUp(true);
        return;
      }
      router.refresh();
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [router, gaveUp, round]);

  if (!gaveUp) {
    return (
      <Notice tone="pending" title="Waiting for Paystack to confirm" role="status">
        This page checks again every few seconds. Your tickets appear here as soon as the payment is
        confirmed.
      </Notice>
    );
  }
  return (
    <Notice tone="warning" title="This is taking longer than usual" role="status">
      If you finished paying, your tickets will appear here once Paystack confirms, usually within a
      few minutes. Keep this page, or come back to it.
      <div className="mt-2.5">
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setGaveUp(false);
            setRound((count) => count + 1);
            router.refresh();
          }}
        >
          Check again
        </Button>
      </div>
    </Notice>
  );
}
