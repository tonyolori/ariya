"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";

import { useTicketDoor } from "@/app/tickets/[viewKey]/TicketDoor";
import { drawTicket, type TicketPicture } from "@/app/tickets/[viewKey]/ticket-png";
import { Button, buttonClass } from "@/components/Button";
import { DownloadIcon } from "@/components/icons";
import { nextQrCheck, qrValidUntil } from "@/lib/qr-clock";
import { QR_OPTIONS } from "@/lib/qr-options";

type Qr = { token: string; dataUrl: string };

const RETRY_MS = 5000;

/** `stale`: a refresh failed but the code still gets in. `expired`: it no longer does. */
type Freshness = "fresh" | "stale" | "expired";

/**
 * The ticket's QR, fetched again each time its 30-second window turns and whenever the page
 * comes back into view. Once used it keeps a slow watch while the page is in view, so a
 * check-in taken back at the door brings the live code back. The box has a fixed size, so a new code never moves the page. Also
 * offers the ticket as a PNG.
 */
export function RotatingQr({
  viewKey,
  initial,
  checkedIn: checkedInAtLoad,
  picture,
  scanCode = false,
  scannerHref,
}: {
  viewKey: string;
  initial: Qr & { refreshInMs: number };
  checkedIn: boolean;
  picture: Omit<TicketPicture, "qrDataUrl" | "url" | "checkedIn">;
  /** A demo ticket: offer the QR's text, so the visitor can paste it into their own scanner. */
  scanCode?: boolean;
  /** A demo ticket's own door scanner, one tap away. */
  scannerHref?: string;
}) {
  const [qr, setQr] = useState<Qr>({ token: initial.token, dataUrl: initial.dataUrl });
  const [checkedIn, setCheckedIn] = useState(checkedInAtLoad);
  const [freshness, setFreshness] = useState<Freshness>("fresh");
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // Keyed by the token it copied, so "Copied" never outlives the code it describes.
  const [copied, setCopied] = useState<{ token: string; ok: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const validUntil = useRef(0);
  const used = useRef(checkedInAtLoad);
  // The panel beside the ticket says when it was used; it follows what the QR hears.
  const setDoor = useTicketDoor()?.setCheckedInAt;

  /** Fetches the current code now; the Retry button calls it too. Set by the effect below. */
  const refresh = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    let stopped = false;

    async function load() {
      clearTimeout(timer.current);
      if (stopped) return;
      // A used ticket only watches while someone is looking; coming back into view asks at once.
      if (used.current && document.visibilityState === "hidden") return;
      try {
        const response = await fetch(`/api/tickets/${encodeURIComponent(viewKey)}/qr`, { cache: "no-store" });
        if (!response.ok) throw new Error(`QR answered ${response.status}`);
        const body = (await response.json()) as {
          token: string;
          refreshInMs: number;
          checkedIn?: boolean;
          checkedInAt?: string | null;
        };
        if (stopped) return;
        const next = nextQrCheck({ checkedIn: Boolean(body.checkedIn), refreshInMs: body.refreshInMs });
        used.current = next.used;
        setCheckedIn(next.used);
        setDoor?.(next.used ? (body.checkedInAt ?? new Date().toISOString()) : null);
        if (!next.used) {
          const dataUrl = await QRCode.toDataURL(body.token, QR_OPTIONS);
          if (stopped) return;
          validUntil.current = qrValidUntil(Date.now(), body.refreshInMs);
          setQr({ token: body.token, dataUrl });
        }
        setFreshness("fresh");
        timer.current = setTimeout(load, next.inMs);
      } catch {
        if (stopped) return;
        setFreshness(Date.now() < validUntil.current ? "stale" : "expired");
        timer.current = setTimeout(load, RETRY_MS);
      }
    }

    refresh.current = load;
    validUntil.current = qrValidUntil(Date.now(), initial.refreshInMs);
    timer.current = setTimeout(load, nextQrCheck({ checkedIn: used.current, refreshInMs: initial.refreshInMs }).inMs);
    // A phone that slept or a page restored from the back cache has been holding an old code.
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      stopped = true;
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [viewKey, initial.refreshInMs, setDoor]);

  async function download() {
    setSaving(true);
    setSaveFailed(false);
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
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  async function copyScanCode() {
    try {
      await navigator.clipboard.writeText(qr.token);
      setCopied({ token: qr.token, ok: true });
    } catch {
      setCopied({ token: qr.token, ok: false });
    }
  }

  const expired = freshness === "expired" && !checkedIn;
  const copiedNow = copied?.token === qr.token ? copied : null;

  return (
    <div className="flex flex-col items-center">
      <div className="relative size-60 overflow-hidden rounded-control border border-line bg-white p-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing to optimise */}
        <img
          src={qr.dataUrl}
          width={224}
          height={224}
          alt={
            checkedIn
              ? "QR code for a ticket that has been used"
              : expired
                ? "Expired QR code, waiting for a new one"
                : "QR code to scan at the door"
          }
          className={`size-full [image-rendering:pixelated] ${checkedIn || expired ? "opacity-20" : ""}`}
        />
        {(checkedIn || expired) && (
          <span className="absolute inset-0 grid place-items-center">
            <span className="rounded-pill bg-night px-3 py-1 text-sm font-bold text-porcelain">
              {checkedIn ? "Used" : "Expired"}
            </span>
          </span>
        )}
      </div>
      <p className="num stretch-title mt-4 text-center text-lg font-extrabold tracking-[0.04em]">
        <span className="sr-only">Ticket code: </span>
        {picture.code}
      </p>
      <p className="mt-1.5 min-h-10 max-w-[19rem] text-center text-sm text-pretty text-mute" aria-live="polite">
        {checkedIn
          ? "This ticket has been scanned in."
          : expired
            ? "This code has expired and we can't reach Ariya for a new one. Check your connection."
            : freshness === "stale"
              ? "Can't refresh the code right now. Trying again…"
              : "The code changes every 30 seconds, so a screenshot won't get you in."}
      </p>
      {expired && (
        <Button variant="outline" className="mt-3" onClick={() => void refresh.current()}>
          Try again
        </Button>
      )}
      {!checkedIn && (
        <>
          <Button variant="outline" className="mt-4" onClick={download} disabled={saving}>
            <DownloadIcon size={16} />
            {saving ? "Saving…" : "Save ticket image"}
          </Button>
          <p className="mt-2 max-w-[18rem] text-center text-xs text-pretty text-mute" role={saveFailed ? "alert" : undefined}>
            {saveFailed
              ? "Couldn't save the image on this device. Keep this page's link instead: it always opens your live ticket."
              : "The image keeps your ticket code and this page\u2019s link, so you can open it again at the door."}
          </p>
        </>
      )}
      {scanCode && !checkedIn && (
        <div className="mt-5 flex w-full flex-col items-center border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <Button variant="quiet" onClick={copyScanCode}>
              Copy scan code
            </Button>
            {scannerHref && (
              <Link href={scannerHref} className={buttonClass("quiet")}>
                Open your door scanner
              </Link>
            )}
          </div>
          <p className="mt-1.5 max-w-[19rem] text-center text-xs text-pretty text-mute" aria-live="polite">
            {copiedNow?.ok
              ? "Copied. Paste it into your door scanner within a minute."
              : copiedNow
                ? "Couldn't copy here. Select the scan code below and copy it."
                : "Testing your door scanner without a camera? Paste this scan code into it."}
          </p>
          {copiedNow && !copiedNow.ok && (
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
