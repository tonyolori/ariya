import type { ReactNode } from "react";

import { inkFor, labelFor, type Ink } from "@/lib/category-ink";
import { PALETTE } from "@/lib/palette";
import { fitLettering, lineWidth, POSTER_FIT, type Fit } from "@/lib/poster-fit";
import { posterLines } from "@/lib/poster-lines";
import { posterVariant } from "@/lib/poster-variant";

// Events have no photography, so every cover is drawn from its category's line ink and its
// wordmark, chosen from the event's title alone: the same event draws the same poster in every
// list and on every page, and a sandbox copy draws its own.

const NIGHT = PALETTE.night;
const PORCELAIN = PALETTE.porcelain;
const AMBER = PALETTE.amber;

/** `a` moved toward `b` by `t`: the ink seen at 75% or 50% over its ground, as a solid colour. */
function mix(a: string, b: string, t: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) => Math.round(channel(a, at) + (channel(b, at) - channel(a, at)) * t))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

type Palette = {
  bg: string;
  /** The motif's ink at full strength, then as it reads at 75% and 50% over the ground. */
  tones: [string, string, string];
  /** A second, solid colour for a sun, a plate or a balloon. */
  accent: string;
  /** The wordmark's two lines. */
  lines: [string, string];
};

/**
 * Three grounds: the ink itself, the night, or porcelain. On the night and on porcelain the motif
 * is drawn in the ink; on the ink it is drawn in night, toned toward the ink. Never a grey.
 */
function palette(ink: Ink, ground: number): Palette {
  const amber = ink.ink === AMBER;
  if (ground === 0) {
    return {
      bg: ink.ink,
      tones: [NIGHT, mix(NIGHT, ink.ink, 0.3), mix(NIGHT, ink.ink, 0.55)],
      accent: ink.on === "night" ? PORCELAIN : AMBER,
      lines: ink.on === "porcelain" ? [PORCELAIN, NIGHT] : [NIGHT, NIGHT],
    };
  }
  if (ground === 1) {
    return {
      bg: NIGHT,
      tones: [ink.ink, mix(ink.ink, NIGHT, 0.25), mix(ink.ink, NIGHT, 0.5)],
      accent: amber ? PORCELAIN : AMBER,
      lines: [ink.light, PORCELAIN],
    };
  }
  return {
    bg: PORCELAIN,
    tones: [ink.ink, mix(ink.ink, PORCELAIN, 0.25), mix(ink.ink, PORCELAIN, 0.5)],
    accent: NIGHT,
    lines: [NIGHT, ink.text],
  };
}

/**
 * Three motifs per category, drawn in a 400 x 120 frame from x = 236, clear of the wordmark
 * (which ends by x = 218). The parts that matter sit left of x = 350, which a narrow card keeps.
 */
function motif(category: string, p: Palette, variant: number): ReactNode {
  const [t0, t1, t2] = p.tones;
  const v = variant % 3;
  switch (category) {
    case "music":
      if (v === 0) {
        return (
          <g fill="none" strokeWidth="6">
            <circle cx="264" cy="60" r="26" stroke={t0} />
            <circle cx="294" cy="60" r="26" stroke={t1} />
            <circle cx="324" cy="60" r="26" stroke={t2} />
          </g>
        );
      }
      if (v === 1) {
        return (
          <>
            <circle cx="318" cy="88" r="42" fill={p.accent} />
            <g fill={t0}>
              <rect x="236" y="88" width="164" height="5" />
              <rect x="236" y="99" width="164" height="7" />
              <rect x="236" y="112" width="164" height="8" />
            </g>
          </>
        );
      }
      return (
        <g>
          {[46, 78, 30, 92, 60, 40, 70].map((height, index) => (
            <rect
              key={index}
              x={240 + index * 22}
              y={120 - height}
              width="14"
              height={height}
              fill={[t0, t1, t2][index % 3]}
            />
          ))}
          <circle cx="292" cy="22" r="7" fill={p.accent} />
        </g>
      );
    case "nightlife":
      if (v === 0) {
        return (
          <>
            <circle cx="330" cy="46" r="28" fill={p.accent} />
            <circle cx="344" cy="36" r="25" fill={p.bg} />
            <g fill={t0}>
              <rect x="240" y="82" width="22" height="38" />
              <rect x="266" y="66" width="18" height="54" />
              <rect x="288" y="90" width="26" height="30" />
              <rect x="318" y="74" width="16" height="46" />
              <rect x="338" y="94" width="24" height="26" />
              <rect x="366" y="80" width="34" height="40" />
            </g>
          </>
        );
      }
      if (v === 1) {
        return (
          <>
            <line x1="306" y1="0" x2="306" y2="16" stroke={t0} strokeWidth="3" />
            <circle cx="306" cy="58" r="42" fill={t0} />
            <g stroke={p.bg} strokeWidth="3">
              <path d="M264 44h84M264 58h84M264 72h84" />
              <path d="M292 16v84M320 16v84" />
            </g>
            <g fill={p.accent}>
              <circle cx="252" cy="22" r="4" />
              <circle cx="366" cy="96" r="5" />
              <circle cx="372" cy="28" r="3" />
            </g>
          </>
        );
      }
      return (
        <g fill="none" strokeWidth="10" strokeLinecap="round">
          <path d="M244 112L330 8" stroke={t0} />
          <path d="M276 112L362 8" stroke={t1} />
          <path d="M308 112L394 8" stroke={t2} />
          <circle cx="252" cy="26" r="6" fill={p.accent} stroke="none" />
        </g>
      );
    case "food":
      if (v === 0) {
        return (
          <>
            <circle cx="314" cy="62" r="44" fill={t0} />
            <circle cx="314" cy="62" r="30" fill="none" stroke={p.accent} strokeWidth="4" />
            <circle cx="314" cy="62" r="12" fill={p.accent} />
            <path d="M248 28v40M240 28v14a8 8 0 0 0 16 0V28" fill="none" stroke={t0} strokeWidth="4" />
            <path d="M380 28v62" fill="none" stroke={t0} strokeWidth="4" />
          </>
        );
      }
      if (v === 1) {
        return (
          <>
            <path d="M252 64h108v14a40 40 0 0 1-40 40h-28a40 40 0 0 1-40-40z" fill={t0} />
            <rect x="244" y="56" width="124" height="10" rx="5" fill={t0} />
            <g fill="none" strokeWidth="5" strokeLinecap="round">
              <path d="M276 44c-8-8 8-14 0-24" stroke={t1} />
              <path d="M306 44c-8-8 8-14 0-24" stroke={t2} />
              <path d="M336 44c-8-8 8-14 0-24" stroke={t1} />
            </g>
          </>
        );
      }
      return (
        <>
          <path d="M240 106L388 18" stroke={t0} strokeWidth="5" strokeLinecap="round" />
          <circle cx="270" cy="88" r="15" fill={t0} />
          <circle cx="302" cy="69" r="15" fill={p.accent} />
          <circle cx="334" cy="50" r="15" fill={t1} />
          <circle cx="366" cy="31" r="15" fill={t2} />
        </>
      );
    case "tech":
      if (v < 2) {
        const low = v === 1;
        return (
          <>
            <g fill={t2}>
              {[0, 1, 2, 3].flatMap((row) =>
                [0, 1, 2, 3, 4, 5].map((col) => (
                  <circle key={`${row}-${col}`} cx={250 + col * 28} cy={22 + row * 26} r="1.8" />
                )),
              )}
            </g>
            <path
              d={low ? "M236 98h64l30-30h70" : "M236 40h56l34 34h74"}
              fill="none"
              stroke={t0}
              strokeWidth="7"
              strokeLinejoin="round"
            />
            <g fill={p.bg} stroke={p.accent} strokeWidth="4">
              <circle cx="244" cy={low ? 98 : 40} r="7" />
              <circle cx="300" cy={low ? 98 : 40} r="7" />
              <circle cx="360" cy={low ? 68 : 74} r="7" />
            </g>
          </>
        );
      }
      return (
        <>
          <g stroke={t1} strokeWidth="4">
            {[0, 1, 2, 3].map((index) => (
              <path
                key={index}
                d={`M${276 + index * 16} 8v14M${276 + index * 16} 98v14M246 ${38 + index * 16}h14M352 ${38 + index * 16}h14`}
              />
            ))}
          </g>
          <rect x="260" y="22" width="92" height="76" rx="6" fill={t0} />
          <rect x="286" y="44" width="40" height="32" rx="3" fill={p.accent} />
        </>
      );
    case "comedy":
      if (v === 0) {
        return (
          <>
            <rect x="248" y="20" width="124" height="62" rx="31" fill={t0} />
            <path d="M278 78l-10 26 30-22z" fill={t0} />
            <g fill={p.bg}>
              <circle cx="288" cy="51" r="6" />
              <circle cx="310" cy="51" r="6" />
              <circle cx="332" cy="51" r="6" />
            </g>
          </>
        );
      }
      if (v === 1) {
        return (
          <>
            <g fill="none" strokeWidth="4" strokeLinecap="round">
              <path d="M262 22a40 40 0 0 0 0 44" stroke={t1} />
              <path d="M370 22a40 40 0 0 1 0 44" stroke={t1} />
              <path d="M248 12a58 58 0 0 0 0 64" stroke={t2} />
              <path d="M384 12a58 58 0 0 1 0 64" stroke={t2} />
            </g>
            <rect x="300" y="14" width="32" height="50" rx="16" fill={t0} />
            <path d="M288 50a28 28 0 0 0 56 0M316 78v28M296 110h40" fill="none" stroke={t0} strokeWidth="5" />
          </>
        );
      }
      return (
        <>
          <rect x="290" y="12" width="96" height="50" rx="25" fill={t1} />
          <path d="M360 58l12 22-26-18z" fill={t1} />
          <rect x="240" y="44" width="104" height="52" rx="26" fill={t0} />
          <path d="M266 92l-8 22 26-20z" fill={t0} />
          <g fill={p.bg}>
            <circle cx="274" cy="70" r="5" />
            <circle cx="292" cy="70" r="5" />
            <circle cx="310" cy="70" r="5" />
          </g>
        </>
      );
    case "art":
      if (v === 0) {
        return (
          <>
            <circle cx="300" cy="120" r="64" fill={p.accent} />
            <circle cx="364" cy="120" r="52" fill={t0} />
            <circle cx="352" cy="34" r="14" fill="none" stroke={t0} strokeWidth="4" />
          </>
        );
      }
      if (v === 1) {
        return (
          <g fill="none" strokeLinecap="round">
            <path d="M246 92c30-40 60 8 96-34" stroke={t0} strokeWidth="16" />
            <path d="M258 40c34 6 54-22 92-12" stroke={t1} strokeWidth="11" />
            <path d="M272 112c24-14 56-6 80-24" stroke={t2} strokeWidth="8" />
          </g>
        );
      }
      // A print hung on a wire: a hairline frame and one bold half-disc on its mat.
      return (
        <>
          <path d="M262 30L302 8L342 30" fill="none" stroke={t0} strokeWidth="1.5" />
          <circle cx="302" cy="8" r="3" fill={t0} />
          <rect x="258" y="30" width="88" height="84" fill={t2} fillOpacity=".3" stroke={t0} strokeWidth="1.5" />
          <path d="M296 38a34 34 0 0 1 0 68z" fill={p.accent} />
        </>
      );
    case "faith":
      if (v === 0) {
        return (
          <g fill="none" strokeWidth="5">
            <path d="M260 120V64a50 50 0 0 1 100 0v56" stroke={t0} />
            <path d="M278 120V68a32 32 0 0 1 64 0v52" stroke={t1} />
            <path d="M296 120V74a14 14 0 0 1 28 0v46" stroke={t2} />
          </g>
        );
      }
      if (v === 1) {
        return (
          <>
            <g stroke={t0} strokeWidth="4" strokeLinecap="round">
              {[-60, -30, 0, 30, 60].map((angle) => {
                const rad = (angle * Math.PI) / 180;
                const x = (r: number) => (304 + Math.sin(rad) * r).toFixed(1);
                const y = (r: number) => (120 - Math.cos(rad) * r).toFixed(1);
                return <path key={angle} d={`M${x(52)} ${y(52)}L${x(92)} ${y(92)}`} />;
              })}
            </g>
            <circle cx="304" cy="120" r="40" fill={p.accent} />
          </>
        );
      }
      return (
        <>
          {[
            [256, 62, t1],
            [298, 44, t0],
            [340, 70, t2],
          ].map(([x, top, fill]) => (
            <g key={String(x)}>
              <rect x={Number(x)} y={Number(top)} width="22" height={120 - Number(top)} fill={String(fill)} />
              <path
                d={`M${Number(x) + 11} ${Number(top) - 26}c8 10 8 16 0 20c-8-4-8-10 0-20z`}
                fill={p.accent}
              />
            </g>
          ))}
        </>
      );
    case "sports":
      if (v === 0) {
        return (
          <>
            <g fill="none" strokeWidth="4">
              <path d="M236 120a84 84 0 0 1 168 0" stroke={t0} />
              <path d="M252 120a68 68 0 0 1 136 0" stroke={t1} />
              <path d="M268 120a52 52 0 0 1 104 0" stroke={t2} />
            </g>
            <circle cx="320" cy="34" r="14" fill={p.accent} />
          </>
        );
      }
      if (v === 1) {
        return (
          <>
            <circle cx="300" cy="60" r="42" fill={t0} />
            <g fill="none" stroke={p.bg} strokeWidth="4">
              <path d="M258 60h84M300 18v84" />
              <path d="M270 30a42 42 0 0 1 0 60M330 30a42 42 0 0 0 0 60" />
            </g>
          </>
        );
      }
      return (
        <>
          <g strokeWidth="5">
            <path d="M236 34H400" stroke={t2} />
            <path d="M236 60H400" stroke={t1} />
            <path d="M236 86H400" stroke={t0} />
          </g>
          <circle cx="318" cy="73" r="9" fill={p.accent} />
          <path d="M278 73h28" stroke={p.accent} strokeWidth="4" strokeLinecap="round" />
        </>
      );
    case "family":
      if (v === 0) {
        return (
          <>
            <path
              d="M280 64c-4 18 6 30 0 56M322 50c4 22-4 40 2 70M358 70c-4 16 4 30-2 50"
              fill="none"
              stroke={t0}
              strokeWidth="1.5"
            />
            <ellipse cx="280" cy="44" rx="18" ry="22" fill={p.accent} />
            <ellipse cx="322" cy="30" rx="18" ry="22" fill={t0} />
            <ellipse cx="358" cy="50" rx="16" ry="20" fill={t1} />
          </>
        );
      }
      if (v === 1) {
        return (
          <>
            <path d="M300 6l34 40-34 40-34-40z" fill={t0} />
            <path d="M266 46h68M300 6v80" stroke={p.bg} strokeWidth="2.5" />
            <path d="M300 86c-10 10 10 14 0 24s10 10 4 16" fill="none" stroke={t1} strokeWidth="2" />
            <g fill={p.accent}>
              <path d="M292 96l8 4-8 4z" />
              <path d="M308 108l-8 4 8 4z" />
            </g>
          </>
        );
      }
      return (
        <>
          <g>
            <path d="M304 60L304 14A46 46 0 0 1 350 60z" fill={t0} />
            <path d="M304 60L350 60A46 46 0 0 1 304 106z" fill={p.accent} />
            <path d="M304 60L304 106A46 46 0 0 1 258 60z" fill={t1} />
            <path d="M304 60L258 60A46 46 0 0 1 304 14z" fill={t2} />
          </g>
          <circle cx="304" cy="60" r="5" fill={p.bg} />
        </>
      );
    default:
      return <circle cx="320" cy="60" r="40" fill={p.accent} />;
  }
}

/** The wordmark, at one fitted size and one width of Archivo's width axis. Never squeezed. */
function Lettering({
  lines,
  colors,
  fit,
  x,
  baseline,
  step,
  letterSpacing,
  anchor = "start",
}: {
  lines: string[];
  colors: [string, string];
  fit: Fit;
  x: number;
  baseline: number;
  step: number;
  letterSpacing: number;
  anchor?: "start" | "end";
}) {
  return lines.map((line, index) => (
    <text
      key={line + index}
      x={x}
      y={baseline + index * step}
      fontSize={fit.size}
      letterSpacing={letterSpacing}
      textAnchor={anchor}
      fill={colors[index] ?? colors[0]}
      style={{ fontStretch: `${fit.stretch}%` }}
    >
      {line}
    </text>
  ));
}

type PosterProps = {
  title: string;
  category: string;
  /** A sandbox's copy of a seed event: same title, but a cover of its own. */
  copy?: boolean;
  className?: string;
};

/** A card cover, 400 x 120, sliced to fill whatever box it is given. */
export function PosterCover({ title, category, copy = false, className }: PosterProps) {
  const { ground, variant } = posterVariant(title, { copy });
  const p = palette(inkFor(category), ground);
  const lines = posterLines(title);
  const spec = POSTER_FIT.cover;
  const fit = fitLettering(lines, spec);
  const single = lines.length === 1;

  return (
    <svg
      viewBox="0 0 400 120"
      preserveAspectRatio="xMinYMid slice"
      className={`poster ${className ?? ""}`}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="400" height="120" fill={p.bg} />
      {motif(category, p, variant)}
      <Lettering
        lines={lines}
        colors={p.lines}
        fit={fit}
        x={18}
        baseline={single ? 60 + fit.size * 0.36 : 60 - fit.size * 0.36}
        step={fit.size}
        letterSpacing={spec.letterSpacing}
      />
    </svg>
  );
}

/** The hero's rings: the ink ring's outer edge, and the clear space kept beside the lettering. */
const RING_OUTER = 66.5;
const RING_GAP = 40;

/**
 * The featured event's poster for the hero, 1344 x 336, drawn onto the midnight field: rings of
 * the venue's sound, the category's ink at the centre, the wordmark set large to the right. A
 * sandbox copy swaps the ink ring and the centre, so it never shares its seed's poster.
 */
export function PosterHero({ title, category, area, copy = false, className }: PosterProps & { area: string }) {
  const ink = inkFor(category);
  const spot = ink.ink === AMBER ? PORCELAIN : AMBER;
  const [ring, centre] = copy ? [spot, ink.ink] : [ink.ink, spot];
  const lines = posterLines(title);
  const caption = `${labelFor(category)} · ${area}`.toUpperCase();
  const spec = POSTER_FIT.hero;
  const fit = fitLettering(lines, spec);
  const step = Math.round(fit.size * 0.925);
  const firstBaseline = lines.length === 1 ? 150 : 112;
  const lastBaseline = firstBaseline + (lines.length - 1) * step;
  const widest = Math.max(...lines.map((line) => lineWidth(line, fit.size, fit.stretch, spec.letterSpacing)));
  // The rings sit at least RING_GAP clear of the lettering, but never under the title copy.
  const cx = Math.max(650, Math.min(930, 1248 - widest - RING_GAP - RING_OUTER));

  return (
    <svg viewBox="0 0 1344 336" className={`poster ${className ?? ""}`} aria-hidden="true" focusable="false">
      <g fill="none" stroke={PORCELAIN}>
        <circle cx={cx} cy="168" r="106" strokeWidth="3" opacity=".22" />
        <circle cx={cx} cy="168" r="154" strokeWidth="16" opacity=".07" />
        <circle cx={cx} cy="168" r="212" strokeWidth="2" opacity=".16" />
        <circle cx={cx} cy="168" r="268" strokeWidth="20" opacity=".05" />
      </g>
      <circle cx={cx} cy="168" r="62" fill="none" stroke={ring} strokeWidth="9" />
      <circle cx={cx} cy="168" r="30" fill={centre} />
      <Lettering
        lines={lines}
        colors={[PORCELAIN, ink.light]}
        fit={fit}
        x={1248}
        baseline={firstBaseline}
        step={step}
        letterSpacing={spec.letterSpacing}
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
