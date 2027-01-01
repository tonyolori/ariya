---
name: Ariya
description: "Midnight Lines: a midnight-enamel field over a white catalogue, with one line ink per category."
colors:
  night: "#0e1b3d"
  night-2: "#18284f"
  night-3: "#2b3c6b"
  porcelain: "#f5f3ee"
  porcelain-2: "#c3c9da"
  porcelain-3: "#8e98b6"
  white: "#ffffff"
  paper: "#faf9f6"
  ink: "#0e1b3d"
  ink-2: "#3a4257"
  mute: "#5b6173"
  line: "#e4e2dc"
  line-2: "#d2cfc6"
  line-3: "#8c877c"
  scarlet: "#e63946"
  scarlet-text: "#c52a37"
  scarlet-light: "#ff8a93"
  cobalt: "#3a7bea"
  cobalt-text: "#2160c9"
  cobalt-light: "#8db4ff"
  amber: "#f4b400"
  amber-press: "#dca200"
  amber-text: "#8a5e00"
  green: "#2bb673"
  green-text: "#17784a"
  orange: "#f07c26"
  orange-text: "#b4520c"
  magenta: "#d6409f"
  magenta-text: "#b02a80"
  magenta-light: "#f08acb"
  teal: "#14a3b8"
  teal-text: "#0b7384"
  scarlet-wash: "#fdecee"
  amber-wash: "#fff6d9"
  green-wash: "#e6f6ee"
  cobalt-wash: "#ebf1fd"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1.02
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 110"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "2.125rem"
    fontWeight: 800
    lineHeight: 1.06
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 110"
  section:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 800
    lineHeight: "1.75rem"
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 110"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 700
    lineHeight: "1.45rem"
    letterSpacing: "-0.005em"
    fontVariation: "'wdth' 104"
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: "1.125rem"
  micro:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: "1rem"
  wordmark:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 115"
  verdict:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "3.5rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 110"
  verdict-wide:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "6rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontVariation: "'wdth' 110"
  door-count:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1
    fontVariation: "'wdth' 104"
  door-count-wide:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "4rem"
    fontWeight: 800
    lineHeight: 1
    fontVariation: "'wdth' 104"
  board-figure:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 10cqi, 4rem)"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontVariation: "'wdth' 104"
rounded:
  control: "0.625rem"
  card: "0.875rem"
  pill: "999px"
spacing:
  xs: "0.5rem"
  sm: "0.75rem"
  md: "1rem"
  gutter: "1.25rem"
  lg: "1.5rem"
  xl: "2rem"
  2xl: "3.5rem"
  page-end: "4rem"
components:
  button-primary:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.night}"
    rounded: "{rounded.pill}"
    height: "3rem"
    padding: "0 1.75rem"
  button-primary-hover:
    backgroundColor: "{colors.amber-press}"
  button-outline:
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "2.5rem"
    padding: "0 1.125rem"
  button-outline-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.porcelain}"
  button-outline-night:
    textColor: "{colors.porcelain}"
    rounded: "{rounded.pill}"
    height: "2.5rem"
    padding: "0 1.125rem"
  category-pill:
    textColor: "{colors.ink-2}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "2.375rem"
    padding: "0 1rem"
  category-pill-current:
    backgroundColor: "{colors.night}"
    textColor: "{colors.porcelain}"
  route-stop:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    height: "1.875rem"
    padding: "0 0.375rem 0 0.75rem"
  badge-smart:
    backgroundColor: "{colors.night}"
    textColor: "{colors.porcelain}"
    typography: "{typography.micro}"
    rounded: "{rounded.pill}"
    height: "1.375rem"
    padding: "0 0.625rem"
  badge-keyword:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink-2}"
    typography: "{typography.micro}"
    rounded: "{rounded.pill}"
    height: "1.375rem"
    padding: "0 0.625rem"
  event-card:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.card}"
  input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "2.75rem"
    padding: "0 0.875rem"
  search-field:
    backgroundColor: "{colors.night-2}"
    textColor: "{colors.porcelain}"
    rounded: "{rounded.pill}"
    height: "2.875rem"
  progress-track:
    backgroundColor: "{colors.porcelain}"
    rounded: "{rounded.pill}"
    height: "0.375rem"
  progress-track-night:
    backgroundColor: "{colors.night-3}"
    rounded: "{rounded.pill}"
    height: "0.375rem"
  verdict-valid:
    backgroundColor: "{colors.green}"
    textColor: "{colors.night}"
    typography: "{typography.verdict}"
  verdict-used:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.night}"
    typography: "{typography.verdict}"
  verdict-rejected:
    backgroundColor: "{colors.scarlet}"
    textColor: "{colors.porcelain}"
    typography: "{typography.verdict}"
  input-night:
    backgroundColor: "{colors.night-2}"
    textColor: "{colors.porcelain}"
    rounded: "{rounded.control}"
    height: "3rem"
    padding: "0 1rem"
---

# Design System: Ariya

## Overview

**Creative North Star: "Midnight Lines"**

A metropolitan rail map fired in midnight enamel. The header and the top plate of every page are one deep field with porcelain type; below it is a white, ordinary ticket catalogue that stays out of the way. Colour means something: each category runs on its own line ink, and amber is the one thing to press. What the search understood is drawn as stops on a single line that the visitor can edit.

The structure is that of a category-standard ticket marketplace. The character lives in the field, the line inks, the event photography and the route line, not in unusual layouts. The page is not a map dashboard: the rail idea appears in inks, station dots and the route, and nowhere else.

**Key Characteristics:**
- Midnight field on top, white catalogue below, joined with no transition.
- Seven line inks across nine categories, plus one amber primary action.
- One family, Archivo, with its width axis doing the display work.
- The field is lit, not flat: a dark gradient with a fine grain, and it closes the page again in the footer.
- Every event has a real photo, chosen from its category and title.

## Colors

A midnight navy and porcelain pair, white for the catalogue, and saturated enamel line inks.

### Primary
- **Night** (night, ink): the field, body text, the current category pill, the night badge and the route stop border. `ink` and `night` are one value: `night` as a surface, `ink` as type.
- **Amber** (amber, amber-press): the primary button, the search arrow, the wordmark's period on the field, the focus ring on the field and text selection. Text on amber is always night.

### Secondary: the line inks
| Category | Ink (fills, dots, top rules) | Text on white | On the field | Lettering on the ink |
|---|---|---|---|---|
| music | scarlet | scarlet-text | scarlet-light | porcelain |
| tech | cobalt | cobalt-text | cobalt-light | porcelain |
| food, nightlife | amber | amber-text | amber | night |
| family, faith | green | green-text | green | night |
| comedy | orange | orange-text | orange | night |
| art | magenta | magenta-text | magenta-light | porcelain |
| sports | teal | teal-text | teal | night |

The source of this table is `src/lib/category-ink.ts`; use `inkFor(category)` and `labelFor(category)`. An unknown category gets a night ink.

Cobalt-text also serves as the focus ring and caret on white. Scarlet-text also means sold out, low stock, removal and error.

### Neutral
- **Porcelain** (porcelain, porcelain-2, porcelain-3): primary, secondary and quiet text on the field.
- **Night steps** (night-2, night-3): the search field and on-field chips, and their borders.
- **White and paper** (white, paper): catalogue ground; paper for row hover, disabled rows and skeletons.
- **Greys** (ink-2, mute): secondary text and captions.
- **Rules** (line, line-2, line-3): line for dividers and card edges; line-2 for pill and chip outlines, dashed boxes and table-head rules; line-3 for the border that marks a form control (text inputs, textarea, select, steppers). Line-3 is 3.58:1 on white, clear of the 3:1 non-text minimum.
- **Washes** (scarlet-wash, amber-wash, green-wash, cobalt-wash): notice grounds and the selected ticket tier.

The tokens live in `globals.css` under `@theme static`, so every colour exists as a `var(--color-*)` even when no class uses it. `src/lib/palette.ts` mirrors them for SVG, canvas, email and the QR, and a test keeps the two identical. In the DOM use `cssColor(token)`.

### Named Rules
**The Three Strengths Rule.** A line ink has three uses that never swap: the ink fills shapes, `-text` sets type on white, `-light` sets type on the field. Every `-text` colour is at least 5:1 on white; every on-field colour is at least 5.5:1 on night.

**The One Amber Action Rule.** Amber fill marks the one primary action. Secondary actions are outlines or underlined text.

**The Ink Plus Word Rule.** An ink never carries meaning alone: a dot sits beside its label, a date or a cover.

**The Verdict Ground Rule.** On the scanner, a full-bleed green, amber or scarlet ground is a verdict and nothing else: Valid, Already used, or Wrong event and Not a ticket. Category ink appears there only on the date line, in its `-light` step; the door count bar is porcelain.

**The Large-Text Scarlet Rule.** Porcelain on scarlet is about 3.8:1. The scarlet verdict ground carries large text only, 1.5rem bold or bigger, never anything smaller. Green and amber grounds take night.

## Typography

**Display, body and label font:** Archivo through `next/font` (`latin`, `latin-ext` for the naira sign, `wdth` axis), falling back to system-ui, sans-serif.

**Character:** One grotesque stretched for signage. Width, not a second family, separates display from text.

### Hierarchy
- **Display** (800, 3rem, 1.02, wdth 110): page and hero headings from 1024px up; below that they use headline.
- **Headline** (800, 2.125rem, 1.06, wdth 110): the same headings on small screens, and the home ask heading.
- **Section** (800, 1.5rem, wdth 110): section and panel headings.
- **Title** (700, 1.0625rem, wdth 104): card and summary titles, at most two lines.
- **Body** (400, 0.9375rem, 1.45): default. The 1.0625rem step (`text-md`) has a 1.45rem line. The event description uses it at 1.6, capped at 65ch; explanatory copy (how a search was read, how insights are counted) is capped at 68ch.
- **Label** (600 to 700, 0.8125rem): pills, stops, captions, card dates, reasons.
- **Micro** (700, 0.75rem): badges and small qualifiers such as "from".
- **Wordmark** (800, 1.625rem, wdth 115): "ariya" plus a period, amber on the field, amber-text on white.
- **Figures**: the hero price and large values use weight 800 at wdth 104.
- **Verdict** (800, 3.5rem, 1, wdth 110, tracking -0.03em; 6rem from 768px): the scanner's one-word answer. Its detail line is 1.5rem bold (1.75rem from 768px) and its count 2.125rem extrabold.
- **Door count** (800, 3rem, 1, wdth 104; 4rem from 1024px): checked in over sold on the scanner, with "/ sold" in porcelain-3. The event page's "At the door" figure is 3rem with a 1.75rem denominator in mute.
- **Board figure** (800, `clamp(1.75rem, 10cqi, 4rem)`, 1, wdth 104, tracking -0.025em): the four figures on the departures board. They are sized against the board as a size container: `10cqi` in the 2 by 2 layout, `5cqi` across four from 1024px, so each figure follows its cell's width and outranks the page title where there is room. A unit ("ms") is bold in ink-2, 1.0625rem and then 1.5rem from 1024px, 0.25rem and then 0.375rem after the number, and may wrap under it.
- **Scanner failure title** (800, 2.75rem, 1, wdth 110, tracking -0.03em; 4.5rem from 768px): "No connection" and its siblings, one step under the verdict word.

Width utilities: `stretch-wide` (115%), `stretch-display` (110%), `stretch-title` (104%).

### Named Rules
**The Tabular Figures Rule.** Prices, times, counts, codes and references carry the `num` class.

**The Sentence Case Rule.** Interface text is sentence case. Capitals belong to small tracked labels only, such as the footer's column headings.

**The Dates In Words Rule.** `cardDate` writes "Today", "Tonight" (today from 18:00) or "Tomorrow" with the time, in Lagos, and "Fri 2 Jan · 19:00" otherwise. Event heroes and the saved ticket image keep the calendar date.

**The Door Distance Rule.** An answer at the door is read at arm's length: one word at verdict size with a large icon, never a toast and never colour alone.

## Layout

One centred column (`page` utility): 78rem content plus 1.25rem gutters. Every page is `SiteHeader` inside `Field`, a top plate in the same field, then `main#main.page` ending with 4rem of space, then the footer pinned to the bottom.

- **Top plate:** the event hero, or a heading block padded 2rem/2.25rem (2.5rem/2.75rem from 768px).
- **Event grid:** one column, two from 640px, three from 1024px; gap 1rem, 1.5rem from 768px.
- **Detail pages:** content plus a 24rem side column from 1024px with a 3.5rem gap. On the event page checkout comes first in source order and is sticky at 1.5rem.
- **Ticket:** centred at 54rem, a 22rem ticket beside instructions from 768px. On a phone the ticket card drops its photo, so the code comes sooner.
- **Hero:** 23rem tall from 1280px with the photo fading in from the right; below that it stacks, or splits with a 24rem photo from 768px.
- **Phone:** header folds to wordmark, search toggle and menu; pill rows and the route scroll sideways edge to edge (`scroll-row` with `-mx-5 px-5`). Below 768px the route row also takes `edge-fade`, a mask that fades its last 28px so a cut-off stop reads as more to come. The home search row stays open.
- **Home with a query:** the ask heading and featured hero give way to the results, and the category pills are not shown. From 768px the featured event stays as one line on the field, "Featured {title} · {when} · {area}", with the title linked; on a phone it is left out.
- **Sold out last:** the home page's "Coming up" grid puts sold-out events after every event still on sale.
- **Browse:** on the field, the area pill row, then a day pill row in the same style (Any day, Tonight, Tomorrow, This weekend, Next 7 days, plus a dated pill when a single night was linked). The category pills sit under a rule on white.
- **Dashboard rows:** ruled rows, not cards. From 1024px the columns are 11rem cover, fluid event, 12rem sold, 9rem revenue, 8rem check-ins; below that three columns with cover and event spanning all. Tier lines sit under each row on a CSS subgrid so their figures share the row's columns.
- **Event sales:** tiers table plus a 22rem "At the door" column behind a 1px rule from 1024px.
- **New and edit event:** a form up to 42rem beside a 20rem sticky preview from 1024px; below that the preview is left out and a 4rem cover strip over the 3px ink rule follows the first group. Groups are separated by a top rule with 2rem to 2.5rem of space.
- **Insights:** the departures board, then two ranked lists (one column, two from 1024px; gap 3rem, then 3.5rem), then "How this is counted" above a top rule, its list capped at 68ch.
- **Scanner:** the whole page is inside `Field`, at least one viewport tall. From 1024px a square camera up to 28rem sits beside the paste field and count; below that they stack and the door count is pinned to the bottom with a night-3 top rule.

Rhythm runs on a 0.25rem base: 0.5 to 0.75rem within a group, 1 to 1.25rem inside panels, 2 to 3.5rem between sections.

## Elevation & Depth

Depth is mostly tonal: night against white, night-2 on night for wells, paper and washes on white, with 1px rules for edges. Three things go further, and only these. The field is a dark gradient (midnight falling to abyss, lit from the top left) with a 7% grain. An event card lifts 4px on hover with a soft offset shadow, and its photo zooms slowly. Photos on the field sit in a faint porcelain ring with a deep shadow, or fade into the field with a mask.

### Named Rules
**The Lit Field Rule.** Gradients, grain and masks belong to the field and to photos on it. The white catalogue stays flat: no gradients, glows or glass on white surfaces.

The pinned door count and the verdict overlay are layers, not elevation: flat fills with no shadow.

## Shapes

Three radii: control (0.625rem) for inputs, notices, tier lists and the QR box; card (0.875rem) for cards, panels and tickets; pill for buttons, pills, stops, badges and the search field. Round dots and stations echo the map. Emphasis borders are the 3px ink rule under a cover, the 1.5px night border of a route stop, and the 2px route line. Dashed borders mean provisional or stand-in: keyword search, empty results, the test-card box, the ticket's tear line.

## Components

### Buttons (`Button`, `buttonClass`)
Confident pills. Variants: `primary` (amber, weight 800), `outline` (ink border, inverts on hover), `outline-night` (porcelain at 70% border on the field, inverts), `quiet` (underlined text, no pill). Sizes: lg 3rem, md 2.5rem, sm 2rem. Disabled and `aria-disabled` are both 50% opacity. An action in flight (Pay, Publish, Check, Scan with camera, the demo button) is `aria-disabled` with an in-flight guard rather than `disabled`, so it keeps focus; its label says what is happening. Transitions are 150ms colour only, on `ease-out` `cubic-bezier(0.16, 1, 0.3, 1)`. Links that act as buttons use `buttonClass`. Text links are underlined with a 3px offset, the decoration at 35% ink until hover.

### Focus
2px cobalt-text outline at 2px offset; amber inside `.field`. A card with a linked title shows the ring around the whole card.

### Category pills (`CategoryNav`) and area pills
Outline pill with an 0.5rem ink dot, in fixed order: All, Music, Nightlife, Food, Comedy, Tech, Art, Sports, Family, Faith. Current is night fill with porcelain text and `aria-current`. Area pills on the field (browse) are porcelain at 25% border; current is porcelain fill with night text.

### Route line (`RouteLine`, `FilterChips`)
The signature component. A horizontal list: white stops with a night border, joined by a 2px line with a hollow station dot between each pair. The line and stations take the ink of the first understood category, scarlet when there is none. Each stop has a remove button, a 1.5rem circle in scarlet-text (scarlet-wash on hover) with a target of about 44px, labelled "Remove {stop}"; "Clear all" sits outside the line. On a phone "Clear all" moves to the badge line and the sort control drops below the line.

- **Change a stop:** where there is something to change it to, the stop's label is a button with a dotted underline (solid while open). It opens a panel under the line headed "Change {stop} to": control radius, line-2 border, paper ground, pill choices at least 2.25rem tall, and a quiet "Keep {stop}". Escape closes it.
- **Undo:** after a change, a status line in ink-2 says what happened ("Removed {stop}.") with "· Undo".
- **Focus:** after a removal it moves to the stop that took the place, else the previous one, else "Clear all", else the results heading.
- **Address:** an edited line and the sort live in the URL (`edited`, `area`, `cat`, `from`, `to`, `max`, `free`, `words`, `sort`), so Back, refresh and a shared link keep them.
- **Smart:** solid line, with a night badge and amber dot, "Smart search".
- **Fallback:** dashed line, with a white outlined badge and porcelain-3 dot, "Keyword search", and a warning notice.
- **No stops:** the line is not drawn; a mute sentence says every upcoming event was in play.
- **Busy:** stop buttons `aria-disabled`, previous results at 55% opacity.

A "How Ariya read this" disclosure with a rotating chevron follows.

### Badges (`Badge`, `PrivateBadge`, `SellingFast`)
1.375rem filled pills with an optional dot; tones night, porcelain, line. `PrivateBadge` ("Only you can see this", amber dot) marks every sandbox-owned event, porcelain tone on the field. `SellingFast` has a scarlet dot: bare text on white, a night-2 chip on the field.

### Event card (`EventCard`, `EventGrid`)
A 16:10 photo with a soft dark fade at its foot and the category as a dark pill with its ink dot at the top left, a 3px ink rule, then: date in ink text ("Fri 2 Jan · 19:00") with any badges at the right; title; venue and area truncated in mute beside the price ("from ₦8,000", "Free", or "Sold out" in scarlet-text); and, for search hits, a ruled reason line with a check icon. The title link covers the card. Hover lifts the card, zooms the photo, darkens the border and underlines the title. Cards rise into view as they scroll in, where the browser supports scroll timelines.

### Event hero (`EventHero`, `MetaLine`)
On the field: title left, date in the light ink, time and venue, badges, a large amber "Get tickets" and the price. Sold out replaces both with scarlet-light text.

### Event photos (`EventPhoto`, `eventPhoto`)
Free-licence Unsplash photos, picked by hand, about ten per category, credited in the footer. They are decorative (`alt=""`): the title always sits beside them.

- **One photo per event.** The photo comes from a hash of the title, so an event looks the same in every list and page. A sandbox copy passes `copy`, which turns one step so it never matches its seed. Always pass the event's own title, category and `copy`.
- **Served by Unsplash's CDN** at 400 to 1920 wide through `srcSet` and `sizes`; the hero's photo loads first, the rest lazily. A dark gradient shows while one loads.
- **Picking more:** on-theme for Lagos, people or the thing itself, no Unsplash+ images, and nothing that reads as another city's landmark.
- **Crops:** `object-cover` to the box. Cards are 16:10; summary, ticket and dashboard covers 16:9; the event hero's photo fades into the field on the left, at its right edge and toward its foot from 1280px.

### Notices (`Notice`)
Tinted box with a 1px tone border, one icon, optional bold title, ink-2 body: info (cobalt), warning (amber), success (green), error (scarlet), pending (paper, clock). Live ones take `role="status"` or `"alert"`.

### Search field, inputs and checkout
- **Search field:** night-2 pill with a night-3 border (porcelain-3 on focus), icon, porcelain input and a round amber arrow.
- **Inputs:** 2.75rem, line-3 border, ink on focus, visible label above. An invalid field has a scarlet-text border; a read-only one is paper with ink-2 text.
- **Tier list:** ruled radio rows; selected is cobalt-wash; sold out is paper with mute struck price; low stock says "Only N left" in scarlet-text. A group ticket says "One ticket admits N", and the total line adds "Admits N in all". A tier that sells out while the page is open is marked gone and focus moves to the first tier still open.
- **Stepper:** 2.5rem round buttons with a line-3 border (ink on hover) around a tabular count.
- **Total:** with no tier chosen, the line reads "No ticket chosen" beside a muted dash and the button reads "Choose a ticket"; neither says "Free".
- **Buyer fields:** errors sit in small semibold scarlet-text under each field, and focus goes to the first bad one.
- **Test-card box:** on a paid total in test mode, a dashed line-2 box on paper above Pay gives the test card with an underlined "Copy".
- **Sold out panel:** replaces checkout with a sentence and an outline link to what else is on that night.

### Tickets and order
Order and ticket panels are a cover, the ink rule, then a `dl` with mute terms and bold values. Ticket rows are ruled links with a numbered night circle and an "Open" arrow. The QR sits in a 15rem white box, fades to 20% under a night "Used" pill once scanned, with the code large and tabular beneath. The downloadable PNG repeats the field, ink rule and code.

- **Order page:** an amber "Show my ticket" (or "tickets") leads, above the email status and the ticket rows. A failed or late payment says where the money stands in a status notice. A demo event notes that it is deleted with its sandbox after 24 hours, and the ticket page says the same.
- **Between tickets:** "Ticket 2 of 3", previous and next, and "Back to your order" are underlined links read from `sessionStorage`, so they show only in the tab that opened the order.
- **Used:** a used ticket keeps a slow check while in view and returns to the live QR if the check-in is undone.

### Navigation and states
`SiteHeader` (wordmark, search, Browse, "Try the organizer demo") and a footer on the field again: the wordmark and line, Explore links (all events and five categories), About links ("How search is doing", the organizer demo), then a ruled line stating the demo, test mode and the photo credit. The header search cycles its placeholder through short example asks (it stays put under reduced motion) and lights an amber ring on focus. Loading is pulsing paper skeletons in card shape; empty is a dashed card-radius box with a sentence and a way out. Icons are one inline stroke set (`icons.tsx`): 24 grid, round caps, 2.2 to 2.6 stroke, `currentColor`.

A page that fails on the server (`error.tsx`) keeps the header and field, says so in an error notice, and offers an amber "Try again" and an outline "Try a search". The not-found page uses the same "Try a search" wording.

### Organizer header and back link
In a demo, `SiteHeader` swaps "Try the organizer demo" for "Your organizer demo" (outline-night, porcelain fill on the dashboard) with "{time} left" in porcelain-3. Below 360px the label shortens ("22h left") so the header stays one row. `SiteHeader` reads the session on the server. `BackLink` is a small porcelain-2 link with a reversed arrow above the page title on the field. On the field, a tertiary action is an underlined porcelain link.

### Event row (`EventRow`)
A timetable line: cover over the 3px ink rule; date in ink text, title, venue; "Scan door" (outline, 2.5rem) and "Open" (quiet); then labelled figures (micro mute label, 1.0625rem extrabold value, mute denominator). Tier lines beneath show name and price, sold over capacity with what is left and a bar, and revenue.

### Data table (event sales)
Plain and ruled: micro mute column heads over a line-2 rule, line rules between rows, a `th` per row, an extrabold total in `tfoot`, revenue right-aligned, no zebra or box. Below 640px the price column folds under the ticket name.

### Progress bar (`SoldBar`)
0.375rem pill: a porcelain track with an inset 1px line ring on white, night-3 on the field. The fill is the event's line ink (porcelain on the scanner); on the ranked lists it is the category's ink, or night for an area. Any non-zero value shows at least 0.375rem. It is `aria-hidden`: the figures beside it always carry the value.

### Departures board (`/insights`)
Four figures on one ruled row, not tiles. A `dl` with line rules above and below and 1px rules between cells (a 1px gap over a line ground, cells white): four across from 1024px, 2 by 2 below. Each cell is a label (label size, semibold, ink-2), the board figure, and one plain explanation (label size, mute, at most 30ch). The outer cells sit flush with the page column. No box, fill, icon, trend or chart. A figure with nothing to show is a muted dash, read as "None yet" or "Not enough yet", with a note saying why; a true zero count is "0". The fallback share needs 20 searches that needed the model, and p95 needs 20 model answers; under that the note reads "Too few … yet (N)". The p50 note says how many model answers it comes from. Under the fallback figure a tabular line splits "Limits · Timeouts · Unavailable". Cells share three subgrid rows so labels, figures and notes align.

Below the board, mute notes say what is not in the model's times ("Not in the model's times: …"), and, under 20 searches or 5 visitors, that one person moves the figures a lot. The field states the full period in Lagos time. The board has a screen-reader heading.

### Ranked rows (`/insights`)
A numbered list with a section-size heading and a mute line saying what the share is of. Each row sits between line rules: a 1.75rem numbered station (1.5px night ring, tabular bold), the name in semibold, then the count in bold ink with its unit and share in mute. A `SoldBar` under the name and count draws the share of all searches on the porcelain track: areas in night; categories in their line ink, with a 0.5rem dot of the same ink beside the name. No line joins the stations. A list with no rows is one ink-2 sentence under a rule. Ties share a place and read "=N". When a list is cut, its intro reads "Top N of M", and it ends with a mute "Named no area" or "Named no category" count and share.

### Quiet week
When there are no searches, one box replaces both lists: card radius, dashed line-2 border, capped at 68ch (body at 60ch), a semibold sentence, what is missing and why in ink-2, and an outline "Try a search". The board stays, showing 0 and dashes. It is left-aligned in the page column, not stretched across it.

**The Aggregates Only Rule.** What people typed into search is never published: no surface shows query text from the logs, not as a sample, a "top searches" list or an example. Public search reporting is counts, shares and timings, over names from the fixed area and category lists only.

### Forms and field groups (`EventForm`)
Each group is a `fieldset` with a section-size legend (What it is, When, Where, Tickets), divided by rules, never boxed. Inputs follow the input token; optional hints sit in mute beside the label. Textarea has a tabular character count ("N / 20 minimum", then N of the maximum), and hints state limits ("3 to 100 characters"). The area field is a native select with a chevron; date and time are native inputs. Price has a ₦ prefix. Category is a radio set drawn as category pills. Ticket tiers are ruled rows with a round scarlet-text remove button and a quiet "Add another ticket". The amber "Publish event" is disabled and relabelled while busy. The preview is a live event card with a generated cover; before there is a title and category it is a dashed box. A save that fails says so in a notice beside the Publish button. A draft kept in the tab is offered back in an info notice, "Carry on with it" or "Start afresh".

**Editing** reuses the same form, reached by a quiet "Edit event" link. A tier with orders shows its sold count, keeps its price read-only, cannot lose capacity, and cannot be removed.

### Errors and error summary
A field error is small semibold scarlet-text with an alert icon under the field, joined by `aria-describedby`, and the input border turns scarlet-text (`aria-invalid`). Submitting with errors shows an error `Notice` at the top of the form, "Check N things before publishing", with one underlined link per field in form order; it takes focus. Success replaces the form with a card: generated cover, ink rule, focused heading, the suggested search in a night-bordered pill and the amber "Find it with AI search".

### Scanner and verdicts (`Scanner`)
Under the h1, the event title in bold porcelain and its date in the light ink. A night-2 square viewfinder with porcelain-3 corner marks while the camera is off, a paste field on night-2, and the door count, captioned "checked in · N sold". While a camera read is checked, a night band over the foot of the viewfinder says "Checking ticket…"; a pasted code turns the button to "Checking…".

A verdict covers the screen: a ringed icon (check, clock or cross) at 7rem (9rem from 768px), the word, the detail line, the running count and a 0.5rem drain line in the text colour at 35%. It enters in 160ms and closes early on tap or Escape. Valid holds 2s; a refusal holds 5s and adds "Tap for the next guest". The overlay is visual only; a live region announces the same words. A printed order code is not checked: an info notice says to scan the QR or paste the scan code.

**Can't check.** A check that gets no answer is not a verdict. A night `alertdialog` with a porcelain-3 ringed alert icon says "No connection" or "Couldn't check", that the ticket was not checked, and offers an amber "Try again" (which takes focus) and an outline-night "Back to scanning". It is held until the door acts. An ended demo or a missing event swaps the amber action for the way back to the organizer pages. The camera waits 3s before reading the same failed code again.

While the camera is on, the screen is kept awake and the page is not scrolled for feedback. After an admit, an underlined "Undo check-in for {name}" sits under the door count for 30s.

No tabs or toggle component exists yet; the "Can't check" screen is the one dialog.

## Do's and Don'ts

### Do:
- **Do** start every page with `Field` and `SiteHeader`, and keep content in the `page` column.
- **Do** take category colour from `inkFor`, using `ink`, `text` or `light` according to the ground.
- **Do** reuse `Button`, `Badge`, `Notice`, `EventCard` and `EventPhoto` before making anything new.
- **Do** say state plainly in words: fallback, sold out, skipped email, demo-only, test mode.
- **Do** keep reduced motion honoured by the global override.
- **Do** draw sold over capacity with `SoldBar` and write the figures beside it.
- **Do** pair every field error with an entry in the error summary.
- **Do** set summary figures on a ruled board, each with a plain label and one sentence on what it means.
- **Do** say when there is too little data, and show a dash rather than a made-up figure.

### Don't:
- **Don't** add gradients, glows or glass to white surfaces, or shadows beyond the card's hover lift and photos on the field.
- **Don't** use a photo that is off-theme for Lagos, or from Unsplash+; add it to `event-photos.ts` so every surface shares it.
- **Don't** set type on white in a raw line ink; use its `-text` step.
- **Don't** add a second typeface or an off-palette colour.
- **Don't** turn a page into a rail-map dashboard; the route line is for understood filters.
- **Don't** invent social proof, ratings or attendee counts.
- **Don't** put text under 1.5rem bold on the scarlet verdict ground.
- **Don't** give a failed check a verdict colour.
- **Don't** show "Free" or a total before a ticket is chosen.
- **Don't** use a full-bleed amber or scarlet ground on the scanner for anything but a verdict.
- **Don't** build the back office as KPI tiles, sparklines or an icon sidebar.
- **Don't** show query text from the search logs on any surface.
