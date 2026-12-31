"use client";

import type { Html5Qrcode } from "html5-qrcode";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { SoldBar } from "@/app/organizer/SoldBar";
import { Button, buttonClass } from "@/components/Button";
import { AlertIcon, CheckIcon, ClockIcon, CloseIcon } from "@/components/icons";
import { Notice } from "@/components/Notice";
import { LIMITS } from "@/lib/constants";
import { lagosDateParts, shortDay } from "@/lib/display-date";
import { inFlight } from "@/lib/in-flight";
import { cssColor } from "@/lib/palette";
import { isPrintedCode, shouldCheckCameraRead } from "@/lib/scan-input";

type Stats = { checkedIn: number; sold: number };
type Admitted = { ticketId: string; checkedInAt: string };
type Verdict =
  | { result: "valid"; ticket: { tierName: string; buyerName: string }; undo?: Admitted }
  | { result: "already_used"; checkedInAt: string }
  | { result: "wrong_event"; eventTitle?: string }
  | { result: "invalid" };
/** A check that got no answer: the ticket was not checked either way. */
type Problem = "session" | "gone" | "network" | "server";
type Source = "camera" | "paste";
type Camera = "idle" | "starting" | "on" | "error";
type Failure = { problem: Problem; token: string; source: Source };
type LastAdmit = Admitted & { buyerName: string };

/** A green answer lands and goes; a refusal stays up while the door talks to the guest. */
const HOLD_MS = { valid: 2000, refused: 5000 } as const;
/** Html5QrcodeScannerState.SCANNING and PAUSED. */
const SCANNING = 2;
const PAUSED = 3;

const LOOKS = {
  valid: { ground: "bg-green text-night", Icon: CheckIcon, word: "Valid" },
  already_used: { ground: "bg-amber text-night", Icon: ClockIcon, word: "Already used" },
  wrong_event: { ground: "bg-scarlet text-porcelain", Icon: CloseIcon, word: "Wrong event" },
  invalid: { ground: "bg-scarlet text-porcelain", Icon: CloseIcon, word: "Not a ticket" },
} as const;

const PROBLEMS: Record<Problem, { title: string; body: string }> = {
  network: { title: "No connection", body: "Ticket not checked. Check the connection, then try again." },
  server: { title: "Couldn't check", body: "Ticket not checked: Ariya had a problem. Try again in a moment." },
  session: { title: "Your demo has ended", body: "Ticket not checked. This scanner can't check tickets any more." },
  gone: { title: "Event not found", body: "Ticket not checked. This event isn't in your sandbox any more." },
};

function detail(verdict: Verdict): string {
  switch (verdict.result) {
    case "valid":
      return `${verdict.ticket.tierName} · ${verdict.ticket.buyerName}`;
    case "already_used": {
      const at = new Date(verdict.checkedInAt);
      const day = shortDay(at) === shortDay(new Date()) ? "" : ` on ${shortDay(at)}`;
      return `Scanned in at ${lagosDateParts(at).time}${day}`;
    }
    case "wrong_event":
      return verdict.eventTitle ? `This ticket is for ${verdict.eventTitle}.` : "This ticket is for a different event.";
    case "invalid":
      return "Not an Ariya ticket, or its code has expired. Ask the guest to reopen their ticket.";
  }
}

function cameraProblem(error: unknown): string {
  const text = String(error instanceof Error ? `${error.name} ${error.message}` : error);
  if (/NotAllowed|Permission/i.test(text)) {
    return "The camera wasn't allowed. Paste scan codes below, or allow the camera in your browser's settings.";
  }
  if (/NotFound|not found|no camera/i.test(text)) return "No camera was found. Paste scan codes below instead.";
  return "The camera didn't start. Paste scan codes below instead.";
}

/** Corner marks of the viewfinder, drawn while the camera is off. */
function Corners() {
  const corner = "absolute size-9 border-porcelain-3";
  return (
    <span aria-hidden="true" className="absolute inset-[14%]">
      <span className={`${corner} top-0 left-0 rounded-tl-control border-t-[3px] border-l-[3px]`} />
      <span className={`${corner} top-0 right-0 rounded-tr-control border-t-[3px] border-r-[3px]`} />
      <span className={`${corner} bottom-0 left-0 rounded-bl-control border-b-[3px] border-l-[3px]`} />
      <span className={`${corner} right-0 bottom-0 rounded-br-control border-r-[3px] border-b-[3px]`} />
    </span>
  );
}

/**
 * The door scanner: the camera reads a ticket's QR, or a scan code is pasted, and the answer fills
 * the screen in colour, icon and word: two seconds for Valid, five for a refusal, or until tapped.
 * A check that gets no answer says so on a midnight screen of its own and waits for the door.
 */
export function Scanner({ eventId, initialStats }: { eventId: string; initialStats: Stats }) {
  const readerId = `reader-${useId().replaceAll(":", "")}`;
  const pasteId = useId();
  const [camera, setCamera] = useState<Camera>("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [stats, setStats] = useState(initialStats);
  const [shown, setShown] = useState<Verdict | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<Source | null>(null);
  const [code, setCode] = useState("");
  const [printedCode, setPrintedCode] = useState(false);
  const [lastAdmit, setLastAdmit] = useState<LastAdmit | null>(null);
  const [undoNote, setUndoNote] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);

  const scanner = useRef<Html5Qrcode | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const holding = useRef(false);
  const checking = useRef(false);
  const starting = useRef(false);
  /** The last code the camera got an answer for: it stays in view after the scan. */
  const lastVerdictToken = useRef<string | null>(null);
  /** The last code whose check failed, and when: the camera waits before trying it again. */
  const failedRead = useRef<{ token: string; at: number } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const undoGuard = useRef(inFlight());
  const fromPaste = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const failureActions = useRef<HTMLDivElement>(null);
  const wakeLock = useRef<WakeLockSentinel | null>(null);

  const pauseCamera = () => {
    try {
      if (scanner.current?.getState() === SCANNING) scanner.current.pause(true);
    } catch {}
  };
  const resumeCamera = () => {
    try {
      if (scanner.current?.getState() === PAUSED) scanner.current.resume();
    } catch {}
  };

  const dismiss = useCallback(() => {
    clearTimeout(hold.current);
    holding.current = false;
    setShown(null);
    setFailure(null);
    setAnnouncement("");
    resumeCamera();
    if (fromPaste.current) {
      setCode("");
      input.current?.focus();
    }
  }, []);

  function fail(problem: Problem, token: string, source: Source) {
    if (source === "camera") failedRead.current = { token, at: Date.now() };
    holding.current = true;
    fromPaste.current = false;
    pauseCamera();
    setFailure({ problem, token, source });
    requestAnimationFrame(() => failureActions.current?.querySelector<HTMLElement>("a, button")?.focus());
  }

  async function check(token: string, source: Source) {
    if (checking.current || holding.current) return;
    checking.current = true;
    setBusy(source);
    setPrintedCode(false);
    try {
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, eventId }),
      });
      if (response.status === 401) return fail("session", token, source);
      if (response.status === 404) return fail("gone", token, source);
      if (response.status === 400) return show({ result: "invalid" }, stats, token, source);
      if (!response.ok) return fail("server", token, source);
      const { stats: next, ...verdict } = (await response.json()) as Verdict & { stats: Stats };
      failedRead.current = null;
      setStats(next);
      show(verdict, next, token, source);
    } catch {
      fail("network", token, source);
    } finally {
      checking.current = false;
      setBusy(null);
    }
  }

  function show(verdict: Verdict, count: Stats, token: string, source: Source) {
    // Only an answered read is remembered: one dropped while busy, or one whose check failed, is
    // read again the next time the camera sees it.
    if (source === "camera") lastVerdictToken.current = token;
    holding.current = true;
    fromPaste.current = source === "paste";
    pauseCamera();
    setShown(verdict);
    setAnnouncement(
      `${LOOKS[verdict.result].word}. ${detail(verdict)}. ${count.checkedIn} of ${count.sold} checked in.`,
    );
    if (verdict.result === "valid" && verdict.undo) {
      clearTimeout(undoTimer.current);
      setUndoNote(null);
      setLastAdmit({ ...verdict.undo, buyerName: verdict.ticket.buyerName });
      undoTimer.current = setTimeout(() => setLastAdmit(null), LIMITS.checkInUndoSeconds * 1000);
    }
    hold.current = setTimeout(dismiss, verdict.result === "valid" ? HOLD_MS.valid : HOLD_MS.refused);
  }

  function retry() {
    if (!failure) return;
    const { token, source } = failure;
    failedRead.current = null;
    holding.current = false;
    setFailure(null);
    void check(token, source);
  }

  async function undoLast() {
    const admit = lastAdmit;
    if (!admit) return;
    await undoGuard.current.run(async () => {
      setUndoing(true);
      try {
        const response = await fetch("/api/scan/undo", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ eventId, ticketId: admit.ticketId, checkedInAt: admit.checkedInAt }),
        });
        if (response.ok) {
          const body = (await response.json()) as { stats: Stats };
          setStats(body.stats);
          setUndoNote(`${admit.buyerName}'s check-in was taken back. Their ticket works again.`);
          // The QR may still be in view: let the camera read it afresh.
          lastVerdictToken.current = null;
        } else if (response.status === 409) {
          setUndoNote("Too late to take that check-in back.");
        } else {
          setUndoNote("That check-in has changed since, so it was left as it is.");
        }
      } catch {
        setUndoNote("No connection, so the check-in still stands. Try again.");
        return;
      } finally {
        setUndoing(false);
      }
      clearTimeout(undoTimer.current);
      setLastAdmit(null);
    });
  }

  useEffect(() => {
    // Moving the page under the viewfinder would only get in the way while the camera is on.
    if ((printedCode || undoNote) && camera !== "on") feedback.current?.scrollIntoView({ block: "nearest" });
  }, [printedCode, undoNote, camera]);

  // The camera calls back many times a second; it always reaches the latest `check`.
  const onDecoded = useRef(check);
  useEffect(() => {
    onDecoded.current = check;
  });

  // The phone stays awake between guests while the camera is on, and asks again after a lock.
  useEffect(() => {
    if (camera !== "on" || !("wakeLock" in navigator)) return;
    let released = false;
    const acquire = async () => {
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (released) void lock.release();
        else wakeLock.current = lock;
      } catch {}
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLock.current?.release().catch(() => {});
      wakeLock.current = null;
    };
  }, [camera]);

  async function startCamera() {
    if (starting.current) return;
    starting.current = true;
    lastVerdictToken.current = null;
    setCamera("starting");
    setCameraError(null);
    try {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      const reader = new Html5Qrcode(readerId, {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      });
      scanner.current = reader;
      await reader.start(
        { facingMode: "environment" },
        {
          fps: 10,
          aspectRatio: 1,
          qrbox: (width, height) => {
            const side = Math.floor(Math.min(width, height) * 0.72);
            return { width: side, height: side };
          },
        },
        (text) => {
          const state = {
            checking: checking.current,
            holding: holding.current,
            lastVerdictToken: lastVerdictToken.current,
            failed: failedRead.current,
          };
          if (shouldCheckCameraRead(text, state)) void onDecoded.current(text, "camera");
        },
        () => {},
      );
      setCamera("on");
    } catch (error) {
      scanner.current = null;
      setCamera("error");
      setCameraError(cameraProblem(error));
    } finally {
      starting.current = false;
    }
  }

  async function stopCamera() {
    const reader = scanner.current;
    scanner.current = null;
    lastVerdictToken.current = null;
    try {
      if (reader && [SCANNING, PAUSED].includes(reader.getState())) await reader.stop();
      reader?.clear();
    } catch {}
    setCamera("idle");
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && holding.current) dismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      clearTimeout(hold.current);
      clearTimeout(undoTimer.current);
      const reader = scanner.current;
      if (reader && [SCANNING, PAUSED].includes(reader.getState())) {
        reader.stop().then(() => reader.clear(), () => {});
      }
    };
  }, [dismiss]);

  function paste(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = code.trim();
    // Check stays focusable while it works (aria-disabled); a second press is ignored here.
    if (!token || checking.current) return;
    // The printed code is for help with an order; it never checks a ticket in.
    setPrintedCode(isPrintedCode(token));
    if (!isPrintedCode(token)) void check(token, "paste");
  }

  const look = shown ? LOOKS[shown.result] : null;
  const holdMs = shown?.result === "valid" ? HOLD_MS.valid : HOLD_MS.refused;

  return (
    <>
      <div className="mt-6 grid flex-1 content-start gap-6 pb-32 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:gap-14 lg:pb-14">
        <section aria-label="Camera">
          <div className="relative aspect-square w-full overflow-hidden rounded-card border border-night-3 bg-night-2">
            <div id={readerId} className="absolute inset-0 [&_video]:!h-full [&_video]:!w-full [&_video]:object-cover" />
            {camera !== "on" && (
              <div className="absolute inset-0 grid place-items-center p-8 text-center">
                <Corners />
                <div className="relative flex flex-col items-center">
                  <p className="max-w-[22ch] text-md text-pretty text-porcelain-2">
                    Point the camera at the QR code on the guest&rsquo;s ticket.
                  </p>
                  <Button
                    size="lg"
                    className="mt-5"
                    onClick={startCamera}
                    aria-disabled={camera === "starting" || undefined}
                  >
                    {camera === "starting" ? "Starting camera…" : "Scan with camera"}
                  </Button>
                  {cameraError && (
                    <p role="alert" className="mt-4 max-w-[30ch] text-sm font-semibold text-pretty text-scarlet-light">
                      {cameraError}
                    </p>
                  )}
                </div>
              </div>
            )}
            {/* A read is being checked: the band says so, over the picture. */}
            <p
              role="status"
              className={`absolute inset-x-0 bottom-0 flex h-12 items-center justify-center gap-2 bg-night/85 text-md font-bold text-porcelain ${busy === "camera" ? "" : "sr-only"}`}
            >
              {busy === "camera" ? "Checking ticket…" : ""}
            </p>
          </div>
          {camera === "on" && (
            <Button variant="outline-night" className="mt-4" onClick={stopCamera}>
              Stop camera
            </Button>
          )}
        </section>

        <div className="flex flex-col lg:max-w-[34rem]">
          <form onSubmit={paste} aria-label="Check a scan code">
            <label htmlFor={pasteId} className="block text-md font-bold">
              Paste scan code
            </label>
            <p id={`${pasteId}-hint`} className="mt-1 text-sm text-pretty text-porcelain-2">
              For when there&rsquo;s no camera: copy the scan code from the guest&rsquo;s ticket page. It
              changes every 30 seconds, so paste it within a minute.
            </p>
            <div className="mt-3 flex gap-2">
              <input
                id={pasteId}
                ref={input}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  setPrintedCode(false);
                }}
                maxLength={200}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-describedby={`${pasteId}-hint`}
                className="num h-12 w-0 min-w-0 flex-1 rounded-control border border-porcelain-3 bg-night-2 px-4 text-base text-porcelain transition-colors placeholder:text-porcelain-3 hover:border-porcelain-2 focus:border-porcelain-2 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber"
              />
              <button
                type="submit"
                aria-disabled={busy === "paste" || !code.trim() || undefined}
                className={`${buttonClass("outline-night", "lg")} px-6`}
              >
                {busy === "paste" ? "Checking…" : "Check"}
              </button>
            </div>
          </form>
          {/* On a phone the door count is pinned over the page's foot: keep these clear of it. */}
          <div ref={feedback} className="scroll-mb-36 lg:scroll-mb-0">
            {printedCode && (
              <Notice tone="info" role="status" className="mt-4">
                That&rsquo;s the printed code. Scan the QR or paste the scan code.
              </Notice>
            )}
          </div>

          <section
            aria-label="Door count"
            className="max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:border-t max-lg:border-night-3 max-lg:bg-night lg:mt-10 lg:border-t lg:border-night-3 lg:pt-6"
          >
            <div className="max-lg:page flex items-center gap-5 max-lg:py-3.5 lg:flex-col lg:items-start lg:gap-0">
              <p className="num stretch-title shrink-0 text-2xl leading-none font-extrabold lg:text-[4rem]">
                {stats.checkedIn}
                <span className="text-porcelain-3"> / {stats.sold}</span>
              </p>
              <div className="min-w-0 flex-1 lg:mt-3 lg:w-full lg:max-w-[24rem]">
                <p className="num text-sm font-bold text-porcelain-2">checked in · {stats.sold.toLocaleString("en-NG")} sold</p>
                <SoldBar part={stats.checkedIn} whole={stats.sold} ink={cssColor("porcelain")} onNight className="mt-2" />
              </div>
            </div>
            <div role="status" className="max-lg:page empty:hidden max-lg:pb-3 lg:mt-4">
              {lastAdmit && (
                <button
                  type="button"
                  onClick={() => void undoLast()}
                  aria-disabled={undoing || undefined}
                  className="text-sm font-semibold text-porcelain underline decoration-porcelain/40 underline-offset-3 hover:decoration-current aria-disabled:opacity-60"
                >
                  {undoing ? "Taking it back…" : `Undo check-in for ${lastAdmit.buyerName}`}
                </button>
              )}
              {undoNote && <p className="text-sm text-pretty text-porcelain-2">{undoNote}</p>}
            </div>
          </section>
        </div>
      </div>

      <p className="sr-only" aria-live="assertive">
        {announcement}
      </p>

      {shown && look && (
        <div
          aria-hidden="true"
          onClick={dismiss}
          className={`fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center px-6 text-center motion-safe:animate-scan-in ${look.ground}`}
        >
          <span className="grid size-28 place-items-center rounded-full border-[6px] border-current md:size-36">
            <look.Icon size={64} strokeWidth={3} />
          </span>
          <p className="stretch-display mt-6 text-[3.5rem] leading-none font-extrabold tracking-[-0.03em] md:text-[6rem]">
            {look.word}
          </p>
          <p className="mt-4 max-w-[26ch] text-lg font-bold text-balance md:text-[1.75rem] md:leading-tight">
            {detail(shown)}
          </p>
          <p className="num mt-8 text-xl font-extrabold">
            {stats.checkedIn} / {stats.sold} checked in
          </p>
          {shown.result !== "valid" && <p className="mt-6 text-md font-semibold opacity-80">Tap for the next guest</p>}
          <span
            className="absolute inset-x-0 bottom-0 h-2 origin-left animate-scan-hold bg-current opacity-35"
            style={{ animationDuration: `${holdMs}ms` }}
          />
        </div>
      )}

      {failure && (
        // Not a verdict, so not a verdict colour: midnight and porcelain, held until the door acts.
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={`${pasteId}-failure`}
          aria-describedby={`${pasteId}-failure-body`}
          onClick={(event) => {
            if (event.target === event.currentTarget) dismiss();
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-night px-6 text-center text-porcelain motion-safe:animate-scan-in"
        >
          <span className="grid size-28 place-items-center rounded-full border-[6px] border-porcelain-3 md:size-36">
            <AlertIcon size={64} strokeWidth={3} />
          </span>
          <p
            id={`${pasteId}-failure`}
            className="stretch-display mt-6 text-[2.75rem] leading-none font-extrabold tracking-[-0.03em] md:text-[4.5rem]"
          >
            {PROBLEMS[failure.problem].title}
          </p>
          <p id={`${pasteId}-failure-body`} className="mt-4 max-w-[28ch] text-lg font-bold text-balance text-porcelain-2">
            {PROBLEMS[failure.problem].body}
          </p>
          <div ref={failureActions} className="mt-8 flex flex-wrap items-center justify-center gap-3">
            {failure.problem === "session" ? (
              <Link href="/organizer" className={buttonClass("primary", "lg")}>
                Start a new demo
              </Link>
            ) : failure.problem === "gone" ? (
              <Link href="/organizer" className={buttonClass("primary", "lg")}>
                Back to your events
              </Link>
            ) : (
              <Button size="lg" onClick={retry}>
                Try again
              </Button>
            )}
            <Button variant="outline-night" size="lg" onClick={dismiss}>
              Back to scanning
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
