# Design direction: first-class design for every repo

Written 2026-11-21. The bar is that each project looks like a studio designed it for its own subject, and that nobody could mistake it for an AI template.

Each product gets its own identity, drawn from its subject matter. What they share is the quality floor, the process and the presentation standard below.

## The process (mandatory for every UI)

1. **Design before code.** Mock the 3–5 key screens first, in Claude's Design canvas or Figma, using real content: synthetic but realistic data, and the actual copy. Review them, revise them, and only then build. Screens from a component kit with lorem ipsum don't count.
2. **Plan, then challenge the plan.** Write a one-page plan for each product:
    - four to six named colors
    - typefaces and their roles
    - an ASCII wireframe of the hero and the main screen
    - the single memorable element

   Then ask: "Would I land here for any similar product?" If yes, change that part and write down why.
3. **One source of truth.** Every repo has a `DESIGN.md`, modeled on Commonplace's: direction in one paragraph, the tokens table, a measured contrast table, components, motion, copy rules and review notes. Tokens live in one CSS file (`@theme` for Tailwind v4). Components never hard-code values.
4. **Screenshot critique loop.** Playwright captures each key screen at 390, 768, 1024 and 1440 px, in light mode and dark mode where supported, on every pull request.
    - Visual regression with `toHaveScreenshot`.
    - axe-core accessibility tests in CI.
    - Before calling a screen done, look at the screenshots and remove one thing.
5. **Real states.** Design empty, loading, partial, error, offline and first-run states before calling a screen finished. An empty screen tells the person what to do next.

## Quality floor (every product, never announced)

- **Responsive** from 390 px up. Nothing overflows horizontally, and touch targets are at least 44 px.
- **Visible keyboard focus** on every control, a logical tab order, and focus returned after closing dialogs. The existing `returnFocus` helper in Commonplace is the pattern.
- **`prefers-reduced-motion`** respected: motion becomes instant state changes.
- **WCAG AA contrast**, measured and recorded in `DESIGN.md`: 4.5:1 for text, 3:1 for UI boundaries. Meaning never depends on color alone; every color code also gets a pattern, an icon or a label.
- **Typography:** line length under 80 characters, a modular type scale, and serif body text with slightly more line-height than sans.
- **Self-hosted fonts** through `@fontsource`. No layout shift on load (use `size-adjust` fallbacks).
- **Performance:** first contentful paint under 1.5 s on a mid-range laptop. Heavy model work runs in Web Workers so the UI never freezes, and progress is shown honestly.

## The generic look to avoid (unless a brief deliberately calls for it)

- cream background with a high-contrast serif and a terracotta accent
- near-black with one acid-green or vermilion accent (Prep Pack's glasses preview is the one justified exception, because it reproduces the device)
- broadsheet hairlines and dense newspaper columns as decoration
- the SaaS card kit: identical rounded cards, one radius and one soft shadow on everything, gradient washes
- template chrome:
  - tracked ALL-CAPS eyebrows above every heading
  - `A · B · C` meta strings
  - `WORD — fragment` labels
  - #111 standing in for black
  - monospace for small labels
  - `→` appended to buttons
  - numbered `01 / 02 / 03` markers on things that aren't sequences
  - a single italicized or colored word in a headline
- fade-and-slide-up on every section, and hover lifts on every card

## Copy rules (part of the design)

- Name things by what people do: "Copy rule", not "Export artifact".
- A button says exactly what happens, and the toast repeats it: "Save brief" leads to "Brief saved".
- Errors say what happened and how to fix it. They don't apologize and aren't vague.
- Sentence case, plain verbs, no filler, and no "Unlock the power of…".

## Presentation standard (README and launch)

- **Hero GIF:** 1280×800 at 2× capture, 12–20 seconds, real interaction, no zoom-pan effects. Record with Screen Studio or a Playwright script so it can be re-recorded after UI changes.
- **GitHub social preview:** 1280×640 in each product's own identity.
- **Screenshots** taken from the Playwright suite, so they're always current.
- The README follows the shape in `00-README.md`. The first screen shows the product, not a logo wall.

---

## Product identities

### Umpteenth: "your year, as a signal"

**Subject:** the request you make for the umpteenth time. The material is a year of conversations with AI, read for what keeps repeating.

**The memorable element:** the **Signature**, the hero of the report and of the share card.

- It's a horizontal strip of every conversation in the year, one thin vertical tick per thread, in time order.
- A tick's height is the thread's length. Friction events glow in their type's color at the point in the thread where they happened.
- At a glance you see "I fought about tone all spring". Hovering or focusing a tick shows the thread title and its friction events.
- It's also the share card, with counts only and no text.

**Palette (contrast measured against `#EEF1F5`):**

| Name | Hex | Role | Ratio |
|---|---|---|---|
| Mist | `#EEF1F5` | Page background | — |
| Ink | `#16203A` | Text, ticks without friction | 14.2 |
| Slate | `#4A5571` | Secondary text | 6.6 |
| Voice | `#2F5BD3` | Voice re-specification | 5.2 |
| Length | `#0B6F69` | Length tuning | 5.3 |
| Tells | `#8A4FC7` | AI-tell removal | 4.6 |
| Correction | `#C2364B` | Corrections | 4.7 |
| Handoff | `#9A5208` | Handoff and context rebuild | 5.2 |
| Format | `#5C6B2E` | Format mismatch | 5.2 |

Each friction type also gets a glyph (circle, square, triangle, diamond, bar, cross) so color is never the only cue.

- Dark mode uses Ink as the background, with the hues lightened to keep 4.5:1. `VERIFY` by measuring each one.
- Run a color-vision-deficiency simulation (Chrome DevTools) on the Signature before shipping.

**Type:**

- **Display numbers and headlines: Redaction**, a free typeface made for a project about redacted legal documents. Its degraded weights fit Umpteenth's privacy and redaction story: the "Redact" step can visibly shift its sample from Redaction 10 to Redaction 100. `VERIFY` the license and the web-font files from the official source before use.
- **Interface and body: Atkinson Hyperlegible Next** (Google Fonts), chosen for clarity in dense reports.

**Layout:**

```
┌──────────────────────────────────────────────────────────────┐
│ Umpteenth        [Your files stay in this browser ✓]          │
│                                                              │
│ 2,418 conversations. You re-explained your voice 195 times.   │  ← one sentence, set large in Redaction
│ ▌▌▏▌▌█▌▏▌▌▌▌█▌▌▏▌▌▌▌▌█▌▌▌▏▌▌▌▌▌▌▌▌█▌▌▌▌▏▌▌▌▌▌▌█▌▌▌▌▌▌▌▌▌▌▌▌▌  │  ← the Signature, full width
│ Jan        Mar        May        Jul        Sep        Nov   │
├───────────────────────────────┬──────────────────────────────┤
│ What keeps happening          │ What to change               │
│ ● Voice   195  ▁▂▅▇▅▃         │ Paste into Claude:           │
│ ■ Length  101  ▃▃▄▅▆▆         │ "Write in my voice: …"       │
│ ▲ Tells    62  ▂▃▃▅▇▇         │ Based on 195 requests        │
│ …                             │ [Copy rule]                  │
└───────────────────────────────┴──────────────────────────────┘
```

- Everything is left-aligned. The two columns read as the problem on the left and the fix on the right.
- Friction rows expand in place to show the evidence snippets. Your words are set in Atkinson italic, with a tick in the type's color.

**Motion: one moment.** After parsing, the Signature draws left to right in time order, in about 1.2 s. With reduced motion, it appears at once.

---

### Baton: "the exchange zone"

**Subject:** a relay handoff. In track relays, the baton must pass inside a marked exchange zone, and a pass outside it is a disqualification. That maps exactly onto `baton check`.

**The memorable element:** the **Exchange zone** visual on the spec site and in the web editor.

- The handoff is drawn as two lanes: the outgoing tool and the incoming tool.
- Each field of the baton crosses the zone as a labeled tick.
- Fields failing a check stop short in the zone, marked with a flag and the rule ID.

**Palette:**

| Name | Hex | Role |
|---|---|---|
| Track blue | `#1F4E8C` | Hero band and lane surface (white text on it: 8.3:1) |
| Lane white | `#FFFFFF` | Lane lines, text on blue |
| Zone yellow | `#F4C542` | Exchange-zone marking and focus rings on blue (5.1:1 on blue; never used for text on white) |
| Paper | `#F3F5F8` | Docs background |
| Ink | `#14213D` | Docs text (14.6:1) |
| Fault | `#B3261E` | Failed checks, always with a flag icon and the rule ID |

**Type:**

- **Barlow Condensed** (Google Fonts) for lane labels, field names and timing-style numbers. It echoes track scoreboards.
- **Public Sans** for docs body text.
- Code samples use the reader's system monospace. Don't ship a mono webfont just for decoration.

**The CLI is a design surface too:**

- Aligned columns and a consistent symbol set: `✓` pass, `✗` fail, `!` warning, all with words.
- Colors are always paired with symbols. `NO_COLOR` and `--json` are respected.
- Output is 80 columns wide.
- `check` output reads like a race result: each rule on a line, then a one-line verdict, e.g. "2 faults, 1 warning. Fix B010 before handing off."

**Motion:** on the spec site's hero, one baton pass. The fields slide from lane A to lane B through the zone, and one deliberately stale field stops at the zone line. Reduced motion shows the final state.

---

### Avails Kit: "the windows chart"

**Subject:** film distribution. The industry's own planning artifact is the windows chart, a horizontal timeline of release windows (theatrical, PVOD, SVOD, AVOD, FAST, TV) per territory. The interface should feel like a distribution executive's best planning deck, made live.

**The memorable element:** the **Windows chart**.

- One row per territory, with time running left to right.
- Grants are colored bars by media type, labeled with the licensee.
- Holdbacks are dotted outlines. Exclusive grants have a solid left edge.
- Conflicts are red diagonal hatching over the overlap, with a numbered pin that opens the explanation.
- The query box sits above the chart. Its answer highlights the exact cells and rows involved.

**Palette (light, for long desk sessions; contrast against `#F4F5F3`):**

| Name | Hex | Role | Ratio |
|---|---|---|---|
| Screening room | `#F4F5F3` | Background | — |
| Ink | `#1B1F23` | Text | 15.2 |
| Theatrical | `#7A2E8E` | Media color | 7.4 |
| SVOD | `#1D6FA3` | Media color | 5.0 |
| AVOD/FAST | `#2E7D4F` | Media color | 4.6 |
| TV | `#9A5B00` | Media color | 5.0 |
| Conflict | `#B3261E` | Hatching and pins, always with the word "Conflict" | 6.0 |

Media colors also carry a short text code on each bar (THR, SVOD, AVOD, TV). The legend sits by the chart, not in a hidden key.

**Type:**

- **Archivo** (Google Fonts, variable width axis) throughout.
  - The Expanded width for title names: an evocative nod to one-sheet billing blocks.
  - The Normal width for the interface.
  - The Narrow width for dense grid cells and dates.
- Tabular numerals everywhere dates appear.

**Layout:**

```
┌──────────────────────────────────────────────────────────────┐
│ THE QUIET SHORE        [Ask: "SVOD in France from March 2027?"]│  ← title in Archivo Expanded
│ Answer: Not available. Exclusive SVOD to Northlight until    │
│ 30 Jun 2027. ①                                               │
├───────┬──────────────────────────────────────────────────────┤
│ FR    │ ███THR███ ░░PVOD░░ ▓▓▓▓▓▓SVOD Northlight▓▓▓▓▓① ···AVOD │
│ DE    │ ███THR███          ▓▓▓▓SVOD Kinoline▓▓▓▓              │
│ UK    │        open                         ▓▓TV▓▓            │
│       │ 2026 Q3   Q4   2027 Q1   Q2   Q3   Q4   2028 Q1       │
└───────┴──────────────────────────────────────────────────────┘
```

Title names are the one place set in caps, because film billing blocks are. Territory codes are set in caps because ISO codes are.

**Motion:** when you ask a question, the chart scrolls and dims everything except the rows and cells involved. That's the one moment.

---

### Commonplace: keep and extend the existing system

Commonplace already has the strongest design system of the set, in `DESIGN.md`:

- **"The page speaks in two voices":** what you collected and your own commentary (Newsreader serif and italic) against the tool and the model (Hanken Grotesk).
- A green margin rule for your own words.
- A dashed surface for model output.
- A single deep-green accent.

Don't restyle it. Extend it for the Brief release:

- **"Relying on":** a solid accent margin rule on the passage, the same mark as your own words, because you're taking ownership of it.
- **"To verify":** an amber dashed edge with the word "Verify". It reuses the existing amber token and the dashed-means-provisional rule.
- **Citation markers `[n]`:** Hanken Grotesk, accent color, with 44 px hit areas.
- **The one motion moment, click-back.** Activating `[n]` opens the source and scrolls to the passage. The quoted span gets a wash highlight that fades over 1.5 s, leaving a persistent subtle underline. Reduced motion shows the underline only.
- **Retrieval mode switch (keyword, meaning, both):** a segmented control, with one line explaining why each result matched. Show matched terms, or "similar meaning to …".
- **Eval page:** a plain table of hit@5 and MRR per mode. No dashboard chrome.

---

### Prior Art Lens: "the patent drawing"

**Subject:** patents. They have a distinctive visual vernacular:

- black line drawings with reference numerals and lead lines
- two-column specification text with column and line numbers
- claim language divided into lettered elements

Column and line numbers are real locators used in citations, so in this product they're information, not decoration.

**The memorable element:** the **Claim chart as evidence matrix**.

- Rows are claim elements (1a, 1b, …). Columns are references.
- Each cell shows support as a hatching density, borrowed from patent drawing conventions:
  - solid ink for a strong verbatim match
  - diagonal hatching for partial support
  - an empty outlined cell for none
- Opening a cell shows the quote with its locator ("col. 4, ll. 12–30" or "¶[0042]") on a highlighter-yellow span inside the source text.
- Empty states and the landing page use original patent-style line drawings of an abstract mechanism, with reference numerals pointing at UI concepts (e.g. "12 — claim element"). Drawn in SVG, not stock art.

**Palette:**

| Name | Hex | Role |
|---|---|---|
| Specification paper | `#FBFBF8` | Background |
| Ink | `#17191C` | Text and line art (17.0:1) |
| Graphite | `#555B63` | Secondary text, locators (6.6:1) |
| Highlighter | `#FFE38A` | Quoted spans only (ink on it: 13.9:1) |
| Rule | `#C9CCD1` | Table rules |

That's all of it. The restraint is the point: support strength is carried by pattern, not color, which also makes it robust for color-blind readers.

**Type:**

- **Source Serif 4** for patent and paper text: the readable document voice. Line numbers sit in the margin every 5 lines, as on a patent page.
- **Source Sans 3** for the interface.
- Numerals in locators are tabular.

**Layout:** a three-pane workspace.

- Left: the claim elements, editable.
- Center: the evidence matrix.
- Right: the source reader, with margin line numbers and the highlighted quote.

On mobile, the panes become a stack with a sticky element switcher.

**Motion:** none decorative. The only movement is the source reader scrolling to the quote when you open a cell.

---

### Prep Pack: "what you'll see in the lens"

**Subject:** briefing before a meeting, delivered to Even G2 glasses, which show monochrome green text.

**The memorable element:** the **Lens preview**.

- A pixel-accurate render of each card at the G2's 576×288 display, in the device's green on black, at the verified character limits.
- Shown beside the full brief, so you see exactly what will float in front of you.
- Over-long lines are flagged inline: "this line will wrap".

**Palette:**

| Name | Hex | Role |
|---|---|---|
| Lens green | `#6FE08A` | Lens preview text only (on Lens black: 11.7:1). `VERIFY` against the device's actual color |
| Lens black | `#0A0F0B` | Lens preview background only |
| Brief paper | `#F6F7F5` | App background |
| Ink | `#1E2320` | Text (14.8:1) |
| Accent | `#2E6B4A` | Actions (5.9:1) |
| Stale | `#9A5208` | "Verify before using" flags, with icon and words |

**Type:** **Atkinson Hyperlegible Next** throughout. The product is about reading at a glance, and this typeface was designed for exactly that.

**Layout:** a two-column brief.

- Left, people: each person shows their dated facts, with the fact's date always visible next to it.
- Right, the plan: goal, opening, points, questions.
- The Lens preview carousel sits pinned at the top right on desktop and at the top on mobile.

**Motion:** tapping through the preview cards uses a hard cut, as on the device. No slide.

---

### chat-export-parsers: "the format atlas" (docs site)

**Subject:** file formats.

**The memorable element:** one page per provider with an **annotated structure diagram** of the export:

- the tree of the JSON, drawn as a clean SVG outline
- the fields the parser uses, highlighted, each with a one-line note
- a "last verified" date

**Type:** Public Sans, with code in system monospace.

**Palette:** neutral paper and ink, with one provider color per page, used only on that page's diagram.

---

## How the portfolio hangs together

The products deliberately don't share a palette. What they share:

- **The same principle:** evidence sits next to the answer, and what you wrote is visually distinct from what a machine wrote.
- **The same quality floor and presentation standard.**
- **The same README rhythm,** so your GitHub profile feels authored rather than templated.

## First prompt addition (all UI repos)

> Before writing UI code, read `08-design-direction.md` (the shared rules and this product's identity) and create `DESIGN.md` plus the token CSS file. Mock the key screens with real synthetic content, critique them against the "generic look to avoid" list, and revise. Then build.
>
> Add the Playwright screenshot suite (390, 768, 1024 and 1440 px), visual regression, and axe tests in CI. Review the screenshots after each screen and remove one unnecessary element before moving on.
