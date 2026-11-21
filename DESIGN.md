# Umpteenth design

## Direction

Umpteenth is named for the request you make for the umpteenth time: the voice you re-explain, the answer you ask to be shorter. The material is a year of conversations with AI, read for what keeps repeating. The page is calm and editorial: Mist paper, Ink type, hairlines instead of cards, and one raised white panel per screen. The memorable element is the **Signature**: one thin line per conversation, in time order, colored where friction happened. It is the hero of the report and the share card. Evidence sits next to every answer, and your own words are always set apart: Atkinson italic, with a rule in the pattern's color.

The reference is `docs/design/Main.dc.html` and `docs/design/ShareCard.dc.html`. The app recreates them; deviations are listed at the end.

## Tokens

All tokens live in `apps/web/src/styles/tokens.css` under `@theme`. Components use them through Tailwind utilities (`bg-mist`, `text-slate`, `text-display`) or `var(--color-…)`; they never hard-code values.

| Token | Value | Role |
|---|---|---|
| `mist` | `#EEF1F5` | Page background |
| `ink` | `#16203A` | Text, primary buttons, dark surfaces |
| `slate` | `#4A5571` | Secondary text |
| `line` | `#A9B2C4` | Rules, control borders |
| `line-light` | `#DCE1EA` | Rules inside the white panel |
| `white` | `#FFFFFF` | The one raised panel per screen |
| `tick` | `#B7BECC` | Signature lines without friction |
| `voice` · `length` · `handoff` · `tells` · `format` | `#2F5BD3` `#0B6F69` `#9A5208` `#8A4FC7` `#5C6B2E` | The five headline friction types (circle, square, diamond, triangle, cross) |
| `correction` · `regeneration` · `invented` · `over-asking` · `abandonment` | `#C2364B` `#4A5571` `#7A4A2E` `#2E6B7A` `#5B5E66` | The other types (bar, ring, hexagon, pentagon, slash) |
| `*-dark` | `#8FA8F5` `#4FC2B8` `#E0A35A` `#C39BEF` `#B5C27A` … | The same types on Ink (share card) |
| `card-secondary` · `card-label` · `card-rule` | `#B9C2D6` `#DCE2EE` `#3A4766` | Share card text and rules; `#3A4766` is also its plain tick |

Type tokens: `display` 76 px / 1.02 / −0.025 em (44 px under 640 px wide), `section` 36 px serif, `subsection` 28 px, `count` 30 px serif with tabular numerals, `lead` 20 px, `title` 18 px, `body` 17 px, `base` 16 px, `ui` 15 px, `small` 14 px. Radii: panel 6 px, code 4 px, pill 22 px. Controls are at least 44 px tall.

## Contrast (measured, WCAG 2.2)

| Foreground | Background | Use | Ratio | Result |
|---|---|---|---|---|
| Ink | Mist | Text | 14.24 | AA, AAA |
| Slate | Mist | Secondary text | 6.55 | AA |
| Ink | White | Text in the panel | 16.13 | AA, AAA |
| Slate | White | Secondary text in the panel | 7.42 | AA, AAA |
| Mist | Ink | Primary buttons, code blocks | 14.24 | AA, AAA |
| White | Voice | "Copy all rules" button | 5.90 | AA |
| Voice | Mist | Links, focus ring | 5.21 | AA (text), passes 3:1 for the ring |
| Voice | White | Focus ring in the panel | 5.90 | Passes 3:1 |
| Every type color | Mist | Glyphs, bars, the rule beside your words | 4.61–6.55 | All at least 4.5 |
| Every type color | White | Glyphs in the panel | 5.22–7.42 | All at least 4.5 |
| Every dark type color | Ink | Share card | 6.77–9.03 | All at least 4.5 |
| Card secondary, card label, Mist | Ink | Share card text | 9.03, 12.41, 14.24 | AA, AAA |
| Line | Mist / White | Control borders | 1.88 / 2.13 | Below 3:1, see note |
| Plain tick | Mist | Signature mark | 1.65 | Decorative, see note |
| Card tick | Ink | Share card mark | 1.75 | Decorative, see note |

**Note on the three low values.** They are the reference design's choices and are kept on purpose. Control borders (`line`) are not what identifies a control: every button and tab has a text label in Ink or Slate (6.55:1 or better), and the focus ring is 3 px Voice (5.21:1). Plain Signature ticks are the quiet background against which friction stands out; the chart's meaning is carried by the colored ticks (all at least 4.5:1), the glyph legend, the focus tooltip, the text summary and the table view, so nothing depends on seeing a plain tick.

## Type

- **Hedvig Letters Serif** (OFL, `@fontsource/hedvig-letters-serif`) for the wordmark, headlines, section titles and big numbers. A stand-in for Redaction, whose license has not been checked; no swap until it is.
- **Atkinson Hyperlegible Next** (OFL, `@fontsource/atkinson-hyperlegible-next`) for everything else. Quotes of your own words are set in its italic.
- **Zero.** Checked in the shipped font file (2026-11-21): Atkinson Hyperlegible Next has no plain-zero alternate. Its only features are `ccmp`, `frac`, `locl`, `pnum` and `tnum`, and its `0` (three contours) is deliberately marked so it can't be read as an O. So prominent numbers (counts, the headline, the share card) are set in the serif, whose zero is plain, and body text keeps the marked zero, which is part of what makes the face legible.
- Counts use tabular numerals (`tabular-nums`). Body lines stay under 80 characters (`max-w-[58ch]` style limits come from tokens: 58 ch for the lead, 15 ch for the display headline).

## The Signature

- One SVG rectangle per conversation, in time order, bottom-aligned, full width. 168 px tall in the report, 236 px on the portrait card.
- Height reflects thread length (messages, on a log scale).
- A conversation with friction is drawn in its strongest type's color; others in `tick`.
- Width: each conversation gets an equal slot with a 1 px gap. When slots are narrower than 3 px, plain lines are 1 px and friction lines 2 px. When even that does not fit (more than half as many conversations as pixels), the strip scrolls horizontally. Gaps are never wider than 1 px.
- Month labels sit at the first conversation of each month, so uneven months look uneven.
- On narrow screens the strip scrolls horizontally, with an edge fade and the hint "Scroll to see all months".
- Keyboard and pointer: a range control over the strip moves between conversations; the tooltip names the thread and its friction events. The chart's accessible name is a text summary, and "View as table" shows conversations and friction by month.

## Components

- **Buttons and pills.** Pill shape, 44 px minimum. Primary: Ink fill, Mist text. In the panel, the main action is Voice fill, white text. Secondary: white or Mist fill with a `line` border. Labels say what happens; the toast repeats it ("Copy all five rules" → "Five rules copied").
- **Tabs** are pill buttons with `aria-pressed` (as in the reference). On narrow screens they scroll horizontally with an edge fade.
- **Rows** are divided by hairlines, not cards. A pattern row is a real button with `aria-expanded`, and expands in place to show your words.
- **Drawer.** Pattern detail opens in a drawer on desktop and a full sheet under 768 px. It is a modal dialog: focus moves in, Escape closes, focus returns to the button that opened it.
- **Focus.** A visible 3 px Voice ring with a 2 px offset on every control.
- **Reload notice.** When a setting needs a site the page's security policy still blocks (a key you just saved), a bordered note under the header says which site and offers "Reload now". It mentions that an open audit would be cleared.

## Motion

One moment: after an audit runs, the Signature draws left to right in 1.2 s (`--animate-signature`, a clip-path wipe). It plays once per audit. With `prefers-reduced-motion`, it appears at once. There is no other decorative motion: no fade-up sections, no hover lifts.

## Copy

Sentence case and plain verbs. Buttons say what happens, and the toast repeats it. Errors say what happened and how to fix it, without apologizing. The reference copy is used word for word where it exists. Avoided: gradients, glass, drop shadows, all-caps labels, `A · B · C` meta strings, emoji, `→` on buttons, decorative numbered markers, and fade-up animation.

## Review notes

From the screenshot reviews in M4 (each screen at 390, 768, 1024 and 1440 px; baselines in `e2e/__baselines__`):

- Removed an `A · B` meta string from the "Groups the rules missed" list ("label, 120 messages" now).
- The "View as table" link kept its 44 px target but stopped adding height to the Signature heading row (`-my-3.5`), which had pushed everything below it 10 px lower than the reference.
- The Compare screen's half-width Signatures were scrolling on desktop; they now allow 1 px slots.
- "Save names" sat beside its textarea; it now sits below it.
- axe flagged links inside running text as told apart by color only; inline links are now underlined.
- Dialog states are captured at viewport size, because a full-page capture draws the top-layer dialog in the middle of the page.
- M5: the exported HTML report first drew its legend with plain dots, so patterns there were told apart by color only. It now uses the same glyphs as the app, and its month labels were enlarged from about 10 px to about 14 px as displayed.
- M6: the merged team report's format rule had no text (the format builder needed matched wording); it now falls back to editing in place, and the rule list skips any empty rule. "Paste into A project, then Set project instructions" now reads "the project’s instructions (open the project, then Set project instructions)". On phones the team table uses the short pattern names, which wrapped mid-word before. A sample-data rounding slip ("8 to 31 of 30 follow-ups") was fixed.
- M7: the sans fallback font was scaled the wrong way (104% of Arial, when Atkinson is 98.6%); both fallbacks are now measured, with ascent and descent overrides, and the load has no layout shift. The social preview (`/social`, captured to `docs/social-preview.png`) uses the sample Signature, the display serif and the five headline glyphs, in the product's own palette.
- The reference renderer itself had a bug (the privacy pill's check icon was created in the HTML namespace and did not draw); fixed, so the comparison now shows the icon in both.

## Deviations from the reference

Compared side by side at the reference's own size (`docs/design/comparison/`, produced by `e2e/reference.spec.ts`). Pixels that differ: **1.60%** for the portrait share card and **4.73%** for the report, almost all from the additions below shifting content down.

**Report**

1. **Seven tabs, not five.** AGENTS.md and Handoff are required outputs, so the tab row wraps to two lines (four and three) where the reference wrapped four and one.
2. **"View as table"** beside the Signature heading: the text alternative the chart needs.
3. **"See all 195 with details"** under the quotes in an open row: opens the pattern drawer (counts, months, phrasings, every quote, the fix).
4. **"Your year in numbers"** between the two columns and "Share your signature": the usage profile from the spec, kept secondary.
5. **Month labels are placed by date**, at each month's first conversation, instead of spread evenly. "Nov" now sits at its first conversation, not pinned to the right edge.
6. **The character count is measured.** The reference says "About 600 of 1,500 characters"; its five rules measure 549, so the app says "About 500".
7. **The CLAUDE.md tab** keeps the reference's single basis line (the first line's) and adds a "What each line is based on" disclosure, plus Copy and Download buttons.
8. **The sample report** shows a notice that it is synthetic. It is hidden only for the comparison (`?demo=reference`).
9. **Phones (under 640 px):** the display headline is 44 px; the month bars in pattern rows are hidden, so the name and count have room; the Signature scrolls with an edge fade and "Scroll to see all months"; tabs scroll sideways with an edge fade; the header's controls wrap under the wordmark.
10. **The Signature at 300 conversations** fills each slot with a 1 px gap, as the reference does (3 px bars at 1,200 px). The "plain 1 px, friction 2 px" rule applies when there are more conversations than that.

11. **"Keep a copy"** between "Your year in numbers" and "Share your signature": three secondary buttons, for the report as Markdown, the report as a web page, and all fixes as a zip.

12. **A footer** on every screen, with Compare audits, Team audit, Settings and Privacy, divided from the page by a hairline.
13. **The Instructions tab** adds "Try before and after" next to "Polish wording" (both only when sending to a provider is on) and a collapsed "Replay check" disclosure under the buttons.

**Share card (portrait)**

14. **Month labels by date**, as above.
15. The layout reproduces the reference's flex behavior exactly, including how it handles overflow: with three rows of counts, the Signature box shrinks from 238 to 232 px and the footer follows the list (ending at 1,290.7 px, inside the card). With fewer rows, the footer sits at the bottom padding.
