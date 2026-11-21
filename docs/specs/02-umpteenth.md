# SPEC: Umpteenth

**One line:** Drop in your AI chat history and Umpteenth finds where you keep correcting the AI, then writes the instructions, memory, skills and handoff files that stop it, entirely in your browser.

**Product Hunt launch:** first two weeks of December 2026, while people are sharing their year-in-review cards.

**Built on:** `chat-export-parsers`.

## Who it's for

- Heavy AI users who re-explain themselves.
- People switching assistants.
- AI leads rolling out assistants to a team.

The founder story: Elijah's own audit found 195 voice re-specifications, 95 handoff requests and 101 "make it shorter" follow-ups.

## Full feature set

### 1. Import

- **[P0]** Drag and drop a ChatGPT or Claude export zip, parsed in a Web Worker with a progress bar.
- **[P1]** Add Claude Code and Codex session logs, Gemini Takeout and Perplexity threads (from the parsers' P1 adapters).
- **[P1]** Several exports at once, merged across providers into one timeline.
- **[P1]** A date-range filter, and a per-project filter where the export has projects.
- **[P2]** A "Watch folder" desktop mode (Tauri) that re-audits when a new export lands.

### 2. Friction detection

Each friction type gets a count, a trend by month, its top phrasings, three to ten example snippets, and the cost in extra turns.

| Type | Signal (P0 = rules, P1 = plus embeddings, P2 = plus a local LLM classifier) |
|---|---|
| Voice re-specification | "in my voice / tone / style", "sound like me", persona names |
| Length tuning | "shorter", "too long", "cut to N words", "more concise", "tl;dr" |
| AI-tell removal | "sounds like AI", "remove em dashes", "less robotic", "no fluff" |
| Format mismatch | "as a table", "bullets", "edit in place", "keep the same format", "not a doc" |
| Handoff and context rebuild | "summary for a new chat", "prompt for another tool", "here's the context again", pasted briefs |
| Correction | "no,", "that's wrong", "I said", "you forgot", "again", repeated instructions |
| Regeneration | regenerate and edit counts from branches |
| Invented-fact catch | "that's not true", "where did you get", "source?", "made up" |
| Over-asking (agents) | assistant questions answered with "you decide" or "whatever you think" |
| Abandonment | a thread ends right after a correction, with no thanks or acknowledgement |

- **[P1]** Embedding clustering of user turns finds friction the rules miss. It uses Transformers.js v4 on WebGPU with EmbeddingGemma-300m (or all-MiniLM-L6-v2 on devices without WebGPU), with HDBSCAN-style clustering. Clusters are labeled with their top n-grams, and you can promote a cluster to a named friction type.
- **[P2]** A local LLM pass (Gemma 4 E2B or Qwen through WebLLM or Transformers.js; `VERIFY` which runs well on WebGPU) classifies ambiguous turns and drafts better rule text.
- **[P2]** Bring your own API key (Anthropic, OpenAI or Gemini) for higher-quality rule writing. Only the selected snippets are sent, after a preview and redaction.

### 3. Usage profile (the "Wrapped" layer, kept secondary)

- **[P0]** Totals: conversations, messages, busiest month, longest thread, and your top recurring task categories.
- **[P1]** Task taxonomy (writing, coding, research, meeting prep, career, data) from clustering. Time of day and day of week. Provider mix over time.
- **[P1]** "Your most re-asked request", with its count and the first and last date.

### 4. Fixes generated

Every fix shows the evidence behind it (counts and examples) and a confidence level.

- **[P0]** A custom-instructions block for ChatGPT and Claude. It respects each product's length limits (`VERIFY` the current limits), with a character counter.
- **[P0]** `CLAUDE.md` and `AGENTS.md` blocks for coding agents, built from the coding threads.
- **[P1]** Memory candidates: "Remember that…" lines, each with a source date and a review checkbox.
- **[P1]** Skill stubs (`SKILL.md` with front matter) for workflows repeated more than N times, e.g. a meeting-prep pack or an application pack. Each is downloadable as a folder zip.
- **[P1]** A Baton handoff template (see `baton`) pre-filled with recurring projects and people.
- **[P1]** A voice profile: a short style guide drawn from your own messages (sentence length, banned words, formatting habits), for pasting into any assistant.
- **[P2]** A "Replay check": for each proposed rule, re-scan past threads and estimate how many friction events it would have prevented. It's a heuristic, labeled as such.
- **[P2]** Before and after: run the same prompt with and without the new instructions through your own key, side by side.

### 5. Share and export

- **[P0]** A share card (PNG) with counts only and no message text. It comes in three designs and two sizes (1080×1350 and 1200×630).
- **[P0]** Export the full report as Markdown. Export the fixes as a zip of `.md` files.
- **[P1]** Export the report as a single self-contained HTML file.
- **[P1]** A public, anonymized "Umpteenth index": you can opt in to submit aggregate counts only, to compare yourself with others ("you re-explain your voice more than 80% of users").
  - This needs a tiny backend (a Cloudflare Worker and D1, or Supabase).
  - It's off by default.

### 6. Re-audit and history

- **[P1]** Save audits locally (IndexedDB) and compare two audits: "voice re-specs down 64% since you added the rule".
- **[P2]** Monthly reminder and a "drop in your new export" flow. An email reminder is opt-in and needs the backend.

### 7. Teams (paid)

- **[P2]** Team audit: each member runs Umpteenth locally and exports an anonymized aggregate JSON. A lead merges the aggregates into a team report showing:
  - where the assistant is misused
  - which shared instructions to add
  - which skills to build
- **[P3]** An admin pack for an AI-adoption consulting engagement: a template slide deck, a findings doc, and before and after measurement.

### 8. Privacy and trust

- **[P0]** No backend for the core.
  - A Content Security Policy blocks all network access except the model CDN, and only after you enable semantic analysis.
  - An offline toggle.
  - A "Verify it yourself" panel with steps (DevTools network tab, airplane mode).
- **[P0]** Clear data with one click: wipe IndexedDB and caches.
- **[P1]** A privacy audit badge in the README: CI runs Playwright with the network blocked and confirms the app still works end to end.

## Monetization

| Tier | Price | What |
|---|---|---|
| Free web app | $0 | Everything P0 and P1 that runs in the browser |
| Umpteenth Desktop | $29 one-time | A Tauri app with a local LLM, watch folder, saved audits, before-and-after, and unlimited history size |
| Team audit | $199 per team, or consulting | Aggregate merge, team report and admin pack |
| Workshop | Consulting | "Fix how your team uses AI" engagements using the team report |

## Architecture

- **Web:** Vite, React and TypeScript, with Zustand for state, `chat-export-parsers` in a Web Worker, and Transformers.js v4 in a second worker. IndexedDB for saved audits (`idb`). `html-to-image` for the share cards. Charts in plain SVG or visx.
- **Detectors:** a pure TypeScript module, `packages/detect`. Each detector has `{id, label, match(msg, ctx) → hit[]}` and is unit-tested with synthetic phrases. Rule packs are versioned JSON so the community can contribute.
- **Generators:** templates in `packages/fixes`, filled from detector output. The LLM is optional and only polishes the wording.
- **Desktop:** Tauri v2, reusing the web build plus a local model runtime (`VERIFY` the best option: llama.cpp sidecar or WebGPU in the webview).
- **Deploy:** a static site on Netlify or Cloudflare Pages.

## Screens

1. **Landing:** the promise, a privacy proof, a sample report from synthetic data, and "Drop your export".
2. **Import:** drop zone, provider detection, progress, warnings.
3. **Report:**
    - the friction overview: bar chart by type, with a month trend
    - a friction detail drawer with examples and turn cost
    - the usage profile
4. **Fixes:** tabs for Instructions, CLAUDE.md and AGENTS.md, Memory, Skills, Voice and Handoff. Each tab has copy and download buttons, and shows its evidence.
5. **Share:** the card designer.
6. **Compare** (P1): audit A against audit B.
7. **Settings:** semantic analysis on or off, model choice, redaction names list, clear data.

Accessibility: full keyboard support, reduced motion, a non-color cue on every chart, and AA contrast.

## Acceptance criteria

**P0 (tonight)**

- A synthetic export with seeded friction is detected with at least 90% recall per type.
- The report renders, and the instructions and CLAUDE.md blocks generate with an evidence count on each line.
- The share card has no message text (a test asserts this).
- The app works with the network blocked after load.

**P1**

- Semantic clustering finds at least one seeded friction cluster that the rules missed.
- Skills download as valid `SKILL.md` folders.
- The audit compare view works.

**P2**

- Desktop build for macOS and Windows.
- Team aggregate merge.
- Replay check.

## README and demo

- **GIF (15 seconds):** drop the zip, the friction bars animate, open "Voice re-specification", then "Copy rule", and paste into Claude.
- **Sections:** Why · Privacy proof · Friction types · What it generates · Supported exports · Case study (the founder's anonymized numbers) · Roadmap · Contributing rule packs.

## Design (first-class, mandatory)

Identity: "your year, as a signal". The memorable element is the Signature strip, which is also the share card. Typefaces: Redaction (`VERIFY` license) and Atkinson Hyperlegible Next. Each friction type has its own color and glyph, so color is never the only cue. The one motion moment is the Signature drawing in. Full tokens, layout and rules are in `08-design-direction.md`.

The quality floor, the screenshot critique loop and the "generic look to avoid" list in `08-design-direction.md` apply here. A screen isn't done until its states (empty, loading, error, partial) are designed and its Playwright screenshots at 390, 768, 1024 and 1440 px have been reviewed.

## First prompt for Claude Code

> Read `08-design-direction.md` first, and create `DESIGN.md` plus the tokens before writing any UI. Read SPEC.md. Create a Vite, React and TypeScript app in a pnpm workspace with `packages/detect` and `packages/fixes`. Use `chat-export-parsers` (a workspace link or the npm package).
>
> Build P0 only:
>
> 1. Make a synthetic export fixture with seeded friction, at least five examples per type.
> 2. Write the detectors test-first.
> 3. Build the import screen, with a worker for parsing.
> 4. Build the report and Fixes screens (instructions, CLAUDE.md, AGENTS.md).
> 5. Build the share card, with a test that it contains no message text.
> 6. Add a CSP and a Playwright test that runs with the network blocked.
>
> Keep everything client-side. Commit after each green step. Then produce a P1 task list.
