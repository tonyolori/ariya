"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

import { drawTicket, type TicketPicture } from "@/app/tickets/[viewKey]/ticket-png";
import { Button } from "@/components/Button";
import { DownloadIcon } from "@/components/icons";
import { QR_OPTIONS } from "@/lib/qr-options";

type Qr = { token: string; dataUrl: string };

/** Ask again a little after the window turns, so the server is surely on the new one. */
const SETTLE_MS = 250;
const RETRY_MS = 5000;

/**
 * The ticket's QR, fetched again each time its 30-second window turns. The box has a fixed size,
 * so a new code never moves the page. Also offers the ticket as a PNG.
 */
export function RotatingQr({
  viewKey,
  initial,
  checkedIn,
  picture,
  scanCode = false,
}: {
  viewKey: string;
  initial: Qr & { refreshInMs: number };
  checkedIn: boolean;
  picture: Omit<TicketPicture, "qrDataUrl" | "url" | "checkedIn">;
  /** A demo ticket: offer the QR's text, so the visitor can paste it into their own scanner. */
  scanCode?: boolean;
}) {
  const [qr, setQr] = useState<Qr>(initial);
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    async function refresh() {
      try {
        const response = await fetch(`/api/tickets/${encodeURIComponent(viewKey)}/qr`, { cache: "no-store" });
        if (!response.ok) throw new Error(`QR answered ${response.status}`);
        const { token, refreshInMs } = (await response.json()) as { token: string; refreshInMs: number };
        const dataUrl = await QRCode.toDataURL(token, QR_OPTIONS);
        if (stopped) return;
        setQr({ token, dataUrl });
        setStale(false);
        timer = setTimeout(refresh, refreshInMs + SETTLE_MS);
      } catch {
        if (stopped) return;
        setStale(true);
        timer = setTimeout(refresh, RETRY_MS);
      }
    }

    timer = setTimeout(refresh, initial.refreshInMs + SETTLE_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [viewKey, initial.refreshInMs]);

  async function download() {
    setSaving(true);
    try {
      const fontFamily = getComputedStyle(document.body).fontFamily;
      await document.fonts.ready;
      const blob = await drawTicket(
        { ...picture, qrDataUrl: qr.dataUrl, url: window.location.href, checkedIn },
        fontFamily,
      );
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `ariya-ticket-${picture.code}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } finally {
      setSaving(false);
    }
  }

  async function copyScanCode() {
    try {
      await navigator.clipboard.writeText(qr.token);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="flex flex-col items-center">
      <div className="relative size-60 overflow-hidden rounded-control border border-line bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing to optimise */}
        <img
          src={qr.dataUrl}
          width={224}
          height={224}
          alt={checkedIn ? "QR code for a ticket that has been used" : "QR code to scan at the door"}
          className={`size-full [image-rendering:pixelated] ${checkedIn ? "opacity-20" : ""}`}
        />
        {checkedIn && (
          <span className="absolute inset-0 grid place-items-center">
            <span className="rounded-pill bg-night px-3 py-1 text-sm font-bold text-porcelain">Used</span>
          </span>
        )}
      </div>
      <p className="num stretch-title mt-4 text-center text-lg font-extrabold tracking-[0.04em]">
        <span className="sr-only">Ticket code: </span>
        {picture.code}
      </p>
      <p className="mt-1.5 min-h-10 text-center text-sm text-mute" aria-live="polite">
        {stale
          ? "Can't refresh the code right now. Trying again…"
          : checkedIn
            ? "This ticket has been scanned in."
            : "The code changes every 30 seconds, so a screenshot won't get you in."}
      </p>
      <Button variant="outline" className="mt-4" onClick={download} disabled={saving}>
        <DownloadIcon size={16} />
        {saving ? "Saving…" : "Save ticket image"}
      </Button>
      <p className="mt-2 max-w-[18rem] text-center text-xs text-mute">
        The image keeps your ticket code and this page&rsquo;s link, so you can open it again at the door.
      </p>
      {scanCode && !checkedIn && (
        <div className="mt-5 flex w-full flex-col items-center border-t border-line pt-4">
          <Button variant="quiet" onClick={copyScanCode}>
            Copy scan code
          </Button>
          <p className="mt-1.5 max-w-[19rem] text-center text-xs text-mute" aria-live="polite">
            {copied === "yes"
              ? "Copied. Paste it into your door scanner within a minute."
              : copied === "failed"
                ? "Couldn't copy here. Select the code below and copy it."
                : "Testing your door scanner without a camera? Paste this code into it."}
          </p>
          {copied === "failed" && (
            <input
              readOnly
              value={qr.token}
              aria-label="Scan code"
              onFocus={(event) => event.currentTarget.select()}
              className="num mt-2 h-9 w-full rounded-control border border-line-2 px-2 text-xs text-ink"
            />
          )}
        </div>
      )}
    </div>
  );
}
