import type { ReactNode } from "react";

import { inkFor, labelFor, type Ink } from "@/lib/category-ink";
import { posterLines } from "@/lib/poster-lines";

// Events have no photography, so every cover is drawn from its category's line ink and its title.
// The same title always draws the same poster.

const NIGHT = "#0e1b3d";
const PORCELAIN = "#f5f3ee";
const AMBER = "#f4b400";

/** FNV-1a: a stable number from the title, to pick a layout and a motif variant. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) {
    value ^= char.codePointAt(0)!;
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

type Palette = { bg: string; fg: string; accent: string; lines: [string, string] };

/** Three ways to lay the ink: as the ground, on the night, or on porcelain. */
function palette(ink: Ink, mode: number): Palette {
  const accentOnInk = ink.on === "night" ? PORCELAIN : AMBER;
  if (mode === 0) {
    return {
      bg: ink.ink,
      fg: NIGHT,
      accent: accentOnInk,
      lines: ink.on === "porcelain" ? [PORCELAIN, NIGHT] : [NIGHT, NIGHT],
    };
  }
  if (mode === 1) {
    return { bg: NIGHT, fg: ink.ink, accent: ink.ink === AMBER ? PORCELAIN : AMBER, lines: [ink.light, PORCELAIN] };
  }
  return { bg: PORCELAIN, fg: NIGHT, accent: ink.ink, lines: [NIGHT, ink.text] };
}

/** A motif per category, drawn in a 400 x 120 frame, kept to the right of the lettering. */
function motif(category: string, p: Palette, variant: number): ReactNode {
  switch (category) {
    case "music":
      return variant % 2 ? (
        <g fill="none" stroke={p.fg} strokeWidth="6">
          <circle cx="262" cy="60" r="26" />
          <circle cx="292" cy="60" r="26" opacity=".75" />
          <circle cx="322" cy="60" r="26" opacity=".5" />
          <circle cx="352" cy="60" r="26" opacity=".3" />
        </g>
      ) : (
        <>
          <circle cx="318" cy="88" r="42" fill={p.accent} />
          <g fill={p.fg}>
            <rect x="230" y="88" width="170" height="5" />
            <rect x="230" y="99" width="170" height="7" />
            <rect x="230" y="112" width="170" height="8" />
          </g>
        </>
      );
    case "nightlife":
      return (
        <>
          <circle cx="330" cy="48" r="30" fill={p.accent} />
          <circle cx="345" cy="38" r="27" fill={p.bg} />
          <g fill={p.fg}>
            <rect x="244" y="82" width="22" height="38" />
            <rect x="270" y="66" width="18" height="54" />
            <rect x="292" y="90" width="26" height="30" />
            <rect x="322" y="74" width="16" height="46" />
            <rect x="342" y="94" width="24" height="26" />
            <rect x="370" y="80" width="30" height="40" />
            <circle cx="262" cy="30" r="2.5" />
            <circle cx="296" cy="18" r="2" />
            <circle cx="384" cy="26" r="2.5" />
          </g>
        </>
      );
    case "food":
      return (
        <>
          <circle cx="324" cy="66" r="46" fill={p.fg} />
          <circle cx="324" cy="66" r="31" fill="none" stroke={p.accent} strokeWidth="4" />
          <circle cx="324" cy="66" r="13" fill={p.accent} />
          <g fill="none" stroke={p.fg} strokeWidth="4">
            <path d="M256 30v40M248 30v14a8 8 0 0 0 16 0V30" />
            <path d="M392 30v62" />
          </g>
        </>
      );
    case "tech":
      return (
        <>
          <g fill={p.fg} opacity=".28">
            {[0, 1, 2, 3].flatMap((row) =>
              [0, 1, 2, 3, 4, 5].map((col) => (
                <circle key={`${row}-${col}`} cx={250 + col * 28} cy={22 + row * 26} r="1.8" />
              )),
            )}
          </g>
          <path
            d={variant % 2 ? "M236 98h64l30-30h70" : "M236 40h56l34 34h74"}
            fill="none"
            stroke={p.fg}
            strokeWidth="7"
            strokeLinejoin="round"
          />
          <g fill={p.bg} stroke={p.accent} strokeWidth="4">
            <circle cx="236" cy={variant % 2 ? 98 : 40} r="7" />
            <circle cx="300" cy={variant % 2 ? 98 : 40} r="7" />
            <circle cx="360" cy={variant % 2 ? 68 : 74} r="7" />
          </g>
        </>
      );
    case "comedy":
      return (
        <>
          <rect x="252" y="22" width="124" height="62" rx="31" fill={p.accent} />
          <path d="M282 80l-10 26 30-22z" fill={p.accent} />
          <g fill={p.fg}>
            <circle cx="292" cy="53" r="6" />
            <circle cx="314" cy="53" r="6" />
            <circle cx="336" cy="53" r="6" />
          </g>
        </>
      );
    case "art":
      return (
        <>
          <circle cx="296" cy="120" r="72" fill={p.accent} />
          <circle cx="360" cy="120" r="52" fill={p.fg} />
          <circle cx="352" cy="34" r="14" fill="none" stroke={p.fg} strokeWidth="4" />
        </>
      );
    case "faith":
      return (
        <g fill="none" stroke={p.fg} strokeWidth="5">
          <path d="M262 120V64a50 50 0 0 1 100 0v56" />
          <path d="M280 120V68a32 32 0 0 1 64 0v52" opacity=".7" />
          <path d="M298 120V74a14 14 0 0 1 28 0v46" stroke={p.accent} />
        </g>
      );
    case "sports":
      return (
        <>
          <g fill="none" stroke={p.fg} strokeWidth="4">
            <path d="M236 120a84 84 0 0 1 168 0" />
            <path d="M252 120a68 68 0 0 1 136 0" opacity=".75" />
            <path d="M268 120a52 52 0 0 1 104 0" opacity=".5" />
          </g>
          <circle cx="320" cy="40" r="16" fill={p.accent} />
        </>
      );
    case "family":
      return (
        <>
          <g fill="none" stroke={p.fg} strokeWidth="1.5">
            <path d="M282 64c-4 18 6 30 0 56M326 50c4 22-4 40 2 70M362 70c-4 16 4 30-2 50" />
          </g>
          <ellipse cx="282" cy="44" rx="18" ry="22" fill={p.accent} />
          <ellipse cx="326" cy="30" rx="18" ry="22" fill={p.fg} />
          <ellipse cx="362" cy="50" rx="16" ry="20" fill={p.accent} opacity=".85" />
        </>
      );
    default:
      return <circle cx="320" cy="60" r="40" fill={p.accent} />;
  }
}

/** Heavy wide caps run about 0.86 em each. */
const CAP_EM = 0.86;

/**
 * The largest size, up to `size`, at which the longest line fits `maxWidth`, but not below
 * `floor`: past that the line is squeezed to fit instead, never cut.
 */
export function fitSize(lines: string[], size: number, maxWidth: number, floor: number): number {
  const longest = Math.max(...lines.map((line) => line.length));
  return Math.max(floor, Math.min(size, Math.floor(maxWidth / (longest * CAP_EM))));
}

function Lettering({
  lines,
  colors,
  x,
  baseline,
  size,
  maxWidth,
  anchor = "start",
}: {
  lines: string[];
  colors: [string, string];
  x: number;
  baseline: number;
  size: number;
  maxWidth: number;
  anchor?: "start" | "end";
}) {
  return lines.map((line, index) => {
    const fits = line.length * size * CAP_EM <= maxWidth;
    return (
      <text
        key={line + index}
        x={x}
        y={baseline + index * size}
        fontSize={size}
        letterSpacing={anchor === "end" ? -2 : 0}
        textAnchor={anchor}
        fill={colors[index] ?? colors[0]}
        {...(!fits && { textLength: maxWidth, lengthAdjust: "spacingAndGlyphs" })}
      >
        {line}
      </text>
    );
  });
}

type PosterProps = { title: string; category: string; className?: string };

/** The cover's lettering ends at x = 218, clear of every motif, which start at 224 or later. */
const COVER_TEXT_WIDTH = 200;

/** A card cover, 400 x 120, sliced to fill whatever box it is given. */
export function PosterCover({ title, category, className }: PosterProps) {
  const seed = hash(title);
  const p = palette(inkFor(category), seed % 3);
  const lines = posterLines(title);
  const single = lines.length === 1;
  const size = fitSize(lines, single ? (lines[0].length <= 7 ? 40 : 30) : 26, COVER_TEXT_WIDTH, 15);

  return (
    <svg
      viewBox="0 0 400 120"
      preserveAspectRatio="xMinYMid slice"
      className={`poster ${className ?? ""}`}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="400" height="120" fill={p.bg} />
      {motif(category, p, seed >> 2)}
      <Lettering
        lines={lines}
        colors={p.lines}
        x={18}
        baseline={single ? 60 + size * 0.35 : 60 - size * 0.3}
        size={size}
        maxWidth={COVER_TEXT_WIDTH}
      />
    </svg>
  );
}

/**
 * The featured event's poster for the hero, 1344 x 336, drawn onto the midnight field: rings of
 * the venue's sound, the category's ink at the centre, the title set large to the right.
 */
export function PosterHero({ title, category, area, className }: PosterProps & { area: string }) {
  const ink = inkFor(category);
  const lines = posterLines(title);
  const caption = `${labelFor(category)} · ${area}`.toUpperCase();
  const maxWidth = 520;
  const size = fitSize(lines, 74, maxWidth, 48);
  const lastBaseline = 112 + (lines.length - 1) * size;
  // The rings sit clear of the lettering's left edge, but never under the title copy.
  const widest = Math.max(...lines.map((line) => Math.min(line.length * size * CAP_EM, maxWidth)));
  const cx = Math.max(650, Math.min(930, 1248 - widest - 100));

  return (
    <svg viewBox="0 0 1344 336" className={`poster ${className ?? ""}`} aria-hidden="true" focusable="false">
      <g fill="none" stroke={PORCELAIN}>
        <circle cx={cx} cy="168" r="106" strokeWidth="3" opacity=".22" />
        <circle cx={cx} cy="168" r="154" strokeWidth="16" opacity=".07" />
        <circle cx={cx} cy="168" r="212" strokeWidth="2" opacity=".16" />
        <circle cx={cx} cy="168" r="268" strokeWidth="20" opacity=".05" />
      </g>
      <circle cx={cx} cy="168" r="62" fill="none" stroke={ink.ink} strokeWidth="9" />
      <circle cx={cx} cy="168" r="30" fill={ink.ink === AMBER ? PORCELAIN : AMBER} />
      <Lettering
        lines={lines}
        colors={[PORCELAIN, ink.light]}
        x={1248}
        baseline={112}
        size={size}
        maxWidth={maxWidth}
        anchor="end"
      />
      <rect x={1010} y={lastBaseline + 20} width="238" height="2" fill={AMBER} />
      <text
        x="1248"
        y={lastBaseline + 46}
        textAnchor="end"
        fontSize="14"
        letterSpacing="4"
        fill={PORCELAIN}
        style={{ fontWeight: 700, fontStretch: "100%" }}
      >
        {caption}
      </text>
    </svg>
  );
}
