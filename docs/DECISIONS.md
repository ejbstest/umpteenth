# Decisions

Technical choices made during the build, newest last. Each says what was chosen and why.

## 2026-11-21: Repo location

The kickoff pack sat inside a home-directory git repository. Umpteenth gets its own repository at `~/Downloads/Umpteenth/umpteenth`, following step 1 of the pack. `docs/` was copied in unchanged.

## 2026-11-21: TypeScript 6.0, not 7.0

TypeScript 7.0.2 is the npm `latest`, but `typescript-eslint` 8.73 declares `typescript <6.1.0`. 6.0.3 keeps linting possible. Vite transpiles with its own toolchain, so the choice only affects `tsc --noEmit`.

## 2026-11-21: Workspace packages ship TypeScript source

Internal packages point `exports` at `src/*.ts`. Vite and Vitest compile them directly, so there's no build step between packages. When `packages/parsers` is published, it gets a build (tsdown or tsup) and `dist` exports.

## 2026-11-21: Supply-chain age gate

`pnpm-workspace.yaml` sets `minimumReleaseAge: 10080` (7 days). pnpm then resolves the newest version that has been public for a week. Most malicious releases are caught and pulled within that window.

## 2026-11-21: Streaming JSON by top-level array element

ChatGPT and Claude both export one large JSON array. Instead of one `JSON.parse` call on the whole file, the parser scans bytes once, tracking string and escape state and nesting depth, and cuts out each top-level element. Each element then goes through `JSON.parse` on its own. Peak memory becomes about one conversation plus the normalized output, and progress can be reported in bytes. A full streaming tokenizer (such as `@streamparser/json`) would be slower and is unnecessary, because no single conversation is large.

## 2026-11-21: fflate for zips

fflate streams zip entries (`Unzip` with `UnzipInflate`), has no dependencies, is MIT, and is also used later to write the fixes zip. JSZip loads the whole archive and is dual-licensed MIT/GPL.

## 2026-11-21: Beta adapters are opt-in

Claude Code, Codex, Gemini and Markdown threads (Perplexity) are only parsed when `enableBeta` is true. With it off, detection still names the provider, and the result explains how to turn beta formats on. A wrong guess about an unverified format then can't quietly produce a wrong report.

## 2026-11-21: Parser worker test in a real browser

The 300 MB acceptance test runs in Vitest browser mode with Playwright's Chromium. It generates the export in memory, parses it in a module worker over Comlink, and watches the main thread with a `longtask` PerformanceObserver. Node tests cover the same code paths without a worker.

## 2026-11-21: No-network enforcement, two layers

1. A runtime guard replaces `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` and `navigator.sendBeacon` with throwing stubs, then parses every fixture.
2. A source scan fails if parser source mentions any of those APIs, `importScripts`, or a dynamic `import()` of a URL.

The second layer catches code paths that the fixtures don't exercise.

## 2026-11-21: Parsed conversations stay in the worker

`createParserApi().parse()` returns a summary: stats, warnings, and one small row per conversation. Full conversations stay in worker memory and are fetched in pages (`getConversations`) or by ID. Structured-cloning hundreds of MB of message objects back to the page would block the main thread while it deserializes, which defeats the worker. M2's detectors will run in the same worker.

## 2026-11-21: Hidden and injected text is never the user's words

ChatGPT's hidden messages (custom instructions), Codex's `<environment_context>`, and Claude Code's injected command output all become `system` messages, even when the export labels them `user`. Detectors only quote `user` messages, so this keeps tool-injected text from being shown as something the person wrote.

## 2026-11-21: users.json is never read

Claude and ChatGPT zips carry account files (`users.json`, `user.json`) with email and phone. The zip reader skips them by name before decompressing, and a test asserts their contents never reach the parse result.

## 2026-11-21: Claude Code and Codex leave beta

With your approval, `scripts/schema-dump.mjs` read the session logs on this machine and printed only field names, value types and short labels. Two findings changed the adapters:

- Claude Code: there's no `summary` line in current versions (titles come from `custom-title`), there are about 15 housekeeping line types, and `isCompactSummary` marks text that Claude Code wrote.
- Codex: most sessions were `guardian` subagents (`session_meta.payload.source.subagent`) whose user turns Codex wrote. These are now left out. Tool output can be an array, and user messages can mix injected context with typed text, so they're split.

`scripts/verify-local.ts` then parsed the real logs and printed counts only, with 0% of messages skipped. Both formats are undocumented and can change, so the format pages note the date they were checked.

## 2026-11-21: Rule packs and what the rules read

Friction types are versioned JSON rule packs (`packages/detect/rules/core.v1.json`, schema in `rule-pack.schema.json`), so the community can contribute without touching code. Rules read only the user's own text blocks: never code blocks, quoted lines (`> …`), assistant or system messages. For messages over about 1,400 characters, only the first 700 and last 500 characters are read, because the middle of a long message is usually pasted material. Context conditions (follow-up only, after an assistant question, word limits) keep near misses such as a first-turn "as a table" from counting.

## 2026-11-21: Honest accuracy reporting

The seeded export is labeled by the same person who wrote the rules, so 100% recall and precision on it is partly circular. The accuracy table therefore also reports held-out phrasings that were never used for tuning:

- First held-out set: 4/40 with the first rule pack. It was then used to broaden the rules and is now the "development set".
- Second held-out set, written before that change: 8/40 (20%).

Regex rules are precise but miss new phrasing. The gate stays on seeded data (the prompt's acceptance test); the held-out number is printed in CI so it can't be forgotten. Real exports will be the true test.

## 2026-11-21: HDBSCAN implemented in the worker

`hdbscan-ts` builds a full n×n distance matrix from nested JS arrays, supports only Euclidean distance, sorts every row, and rescans remaining edges on each split. That's hundreds of MB and worse than quadratic time at a few thousand messages. `packages/analyze/src/semantic/hdbscan.ts` follows the reference algorithm (core distances, Prim's MST over mutual reachability, condensed tree, excess-of-mass selection) with cosine distance and linear memory. 2,000 × 384 vectors cluster in about 2 s in Node. No reference implementation was available locally to compare labels against (scikit-learn 1.0.2 predates HDBSCAN), so the tests check known structure: separated blobs, cosine groups, noise, and membership probabilities.

## 2026-11-21: Thank-yous are not clustered

Short acknowledgements ("Perfect, thanks", "Yes, continue") formed the largest clusters and pushed real patterns down. Messages of six words or fewer that are only acknowledgements are left out of the semantic pass.

## 2026-11-21: Transformers.js without its Node runtime, and with local WASM

- `pnpm-workspace.yaml` removes `onnxruntime-node` (about 300 MB) and `sharp`, which the browser build never uses.
- By default Transformers.js loads the ONNX runtime WASM from `cdn.jsdelivr.net`. Umpteenth passes `wasmPaths` so the runtime is served from its own origin, and the model download from the Hugging Face Hub is the only network request. Tests serve it from `node_modules`; the app will copy it into its build (M4/M7).

## 2026-11-21: EmbeddingGemma on WASM

Measured in headless Chromium (no WebGPU) on this Mac:

- The standard `q4` file fails on WASM ("Could not find an implementation for GatherBlockQuantized"). The repo's `model_no_gather_q4.onnx` runs, so it's used for WASM.
- The model card's clustering prompt (`task: clustering | query: `) collapses short messages: unrelated one-line follow-ups scored 0.84–0.89 cosine similarity with it, and 0.23–0.56 without. Umpteenth embeds short follow-ups, so it uses no prompt.
- Speed on WASM, without the prompt: 649 messages in 333 s (about 0.5 s each). A real export with thousands of follow-ups would take most of an hour, so the app recommends EmbeddingGemma only where WebGPU works, and MiniLM otherwise.
- Quality, without the prompt: all five semantic tests pass. It finds the hidden cluster (7 messages, 100% pure, no rule coverage).
- Matching by meaning generalizes much better than MiniLM. At a 0.55 similarity threshold, Gemma matched 24 of 40 held-out phrasings (MiniLM: 6), but only 74% of its matches on seeded data were right. At 0.75: 9 of 40, 91% right. Matching stays off by default until it is calibrated on real exports; 0.75 is the starting point.

## 2026-11-21: Instruction limits

- **ChatGPT:** 1,500 characters on Free and Go; 5,000 on Plus, Pro, Business, Enterprise and Education. Source: OpenAI's release note "Increased custom instructions limit" (July 15, 2026). Umpteenth fits the 1,500 limit by default, so the text works on every plan, and shows a 5,000 option.
- **Claude:** Anthropic's help center publishes no limit for profile preferences or project instructions (checked 2026-11-21; third-party figures disagree). Umpteenth uses guidelines of 1,500 characters for preferences and 8,000 for project instructions, and labels them as guidelines, not limits.
- When rules don't fit, the weakest are dropped and listed, never cut mid-sentence.

## 2026-11-21: Fixes are templates filled with evidence

Every generated line (instructions, CLAUDE.md, AGENTS.md, memory, voice) carries a basis ("Based on 101 follow-ups in 73 conversations") and links to up to ten of the user's own messages. Generation is deterministic. Rule wording follows the reference design's copy and is parameterized by what the user actually asked for: the word counts they requested, the AI tells they removed, the formats they wanted. CLAUDE.md and AGENTS.md come only from coding conversations (Claude Code, Codex, and chats whose first request is coding). Memory candidates come from statements the user repeats about themselves, standing rules ("Never send drafts until I say so") and corrected facts ("the client is Northwind, not Northstar"). Questions are not treated as repeatable workflows, so they don't become skills.

## 2026-11-21: Skill format

From the Agent Skills specification (agentskills.io, read 2026-11-21): a folder named like the skill, containing `SKILL.md` with YAML front matter. `name` is 1–64 characters of a–z, 0–9 and single hyphens, with no leading or trailing hyphen, and must equal the folder name. `description` is 1–1,024 characters. Optional fields: `license`, `compatibility`, `metadata` (string to string), `allowed-tools`. `validateSkill` checks all of this.

## 2026-11-21: LLM polish

- **Off by default.** `sendPreview` throws before any network activity unless polish is on, the provider matches the preview, and the confirmation came from `confirmSend` for that exact preview. Each confirmation works once. The only way to create one is the preview's Send button.
- **What is sent:** rule wording and at most three short examples of the user's words (240 characters or fewer), all redacted, plus Umpteenth's fixed instruction. The preview shows the exact message.
- **Only wording changes.** `applyPolish` copies the evidence, and rejects rewrites that drop a number or quoted word, run over 300 characters, or add rules.
- **Anthropic:** the official SDK (1.8.0, 7-day age gate) with `dangerouslyAllowBrowser: true`. Its source confirms this sends `anthropic-dangerous-direct-browser-access: true`, and that SDK 1.x sends API keys as `Authorization: Bearer`. The default model is `claude-opus-5-5`, with structured output via `betaZodOutputFormat`, effort `low` (a short rewording task), and server-side refusal fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). The model list comes from the key's account.
- **OpenAI and Gemini:** plain `fetch`, which keeps two more SDKs out of the bundle. Request shapes were checked against each API reference. No default model ID is guessed; the user picks from their account's model list. TODO(VERIFY): Gemini's `x-goog-api-key` header, which comes from Google's examples; the reference pages read didn't state it.
- **WebLLM:** four models from WebLLM's own prebuilt list (Qwen 2.5 3B as the default, Llama 3.2 3B, Gemma 4 E2B, and Qwen 2.5 1.5B for less memory). Download sizes were measured from each model's file manifest: 0.9–2.8 GB. Model files come from `huggingface.co` and the model library from `raw.githubusercontent.com`, which the CSP needs only after the user picks a local model.
- **Keys:** PBKDF2-SHA-256 with 600,000 iterations and a random 16-byte salt derives an AES-GCM-256 key; each save gets a fresh 12-byte IV. Keys are stored in IndexedDB with the last four characters as a hint. The passphrase (8 characters minimum) is never stored.

## 2026-11-21: A harness page for the M3 end-to-end test

The app UI is M4, but M3's acceptance needs a Playwright test of the send preview. `e2e/harness` is a minimal, accessible page that drives the real `@umpteenth/llm` flow. M4's Settings and What to change screens replace it, and its test moves with them.

## 2026-11-21: Matching the reference design

The reference artboards need a design-canvas runtime that isn't available. `e2e/harness/reference.ts` is a minimal stand-in: it runs each artboard's own `renderVals()` and expands its `sc-for`, `sc-if` and `{{…}}` template into static HTML, with the same self-hosted fonts the app uses. `e2e/reference.spec.ts` screenshots the reference and the app at the reference's size, writes side-by-side and diff images to `docs/design/comparison/`, and prints the share of pixels that differ. Differences were reviewed by eye; intentional ones are listed in DESIGN.md. The sample report reproduces the reference's data, including its tick generator (same seed, same arithmetic).

## 2026-11-21: The share card is one SVG

The card on screen and the PNG (M5) must match, so the card is an SVG at its exact pixel size rather than HTML. SVG has no text wrapping, so `textlayout.ts` breaks lines with canvas measurement of the loaded fonts and places baselines the way CSS line boxes do. Its layout reproduces the reference's flex column, including the overflow case. The card never receives message text or titles: only counts, type names, months, the range and the URL.

## 2026-11-21: Visual baselines are per platform

Text rasterizes differently on macOS and Linux. Baselines are recorded on macOS (`*-darwin.png`); CI on Linux runs the same specs with `--ignore-snapshots`, so layout checks (no horizontal scroll, axe, flows) still run there. Record Linux baselines in a Linux container if pixel checks are wanted in CI.

## 2026-11-21: Atkinson Hyperlegible Next has no plain zero

Checked in the shipped font file. Its GSUB features are `ccmp`, `frac`, `locl`, `pnum` and `tnum`; the default `0` has three contours (a marked zero) and `zero.tf` is a component of it. Counts and headlines use the serif, whose zero is plain; body text keeps the marked zero.

## 2026-11-21: Share card PNG through canvas, not resvg

Two ways to turn the card's SVG into a PNG were on the table. `@resvg/resvg-wasm` needs TTF or OTF fonts (Fontsource ships WOFF2), adds about 2.5 MB of WASM, and shapes text its own way, so its line breaks and kerning could drift from the screen. Canvas uses the browser's own engine: `cardImage.ts` copies the card's SVG, replaces its CSS variables with their computed values, inlines the fonts it uses as data URLs (only the faces whose `unicode-range` covers the card's characters, read from the page's own `@font-face` rules), draws it onto a canvas of exactly 1080×1350 or 1200×630, and saves a PNG. The test compares the PNG with the card on screen at 1:1: 0.000% of pixels differ in Chromium. The card is drawn twice a frame apart, because WebKit applies fonts embedded in an SVG image late.

**Copy image** uses `navigator.clipboard.write` with a `ClipboardItem` whose PNG is a promise, so Safari keeps the click's user activation while the image renders. Where images can't be copied, the card is downloaded instead and the toast says so.

## 2026-11-21: Report exports

- **Markdown** carries the headline, every pattern (counts, trend, phrasings, up to five quotes, the fix and what it rests on), the month table, every fix, the usage numbers and a note that the counts are estimates.
- **The HTML page** has the same content, the Signature as static SVG and the glyph legend. It has no scripts, inlines its fonts and colors, and sets `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:`, so opening it makes no request. A test opens it with every request blocked and checks that nothing was requested and the fonts loaded. All your words are HTML-escaped; color tokens are written only when the name is `--color-*` and the value is plain.
- **The fixes zip** is `fixesZip` from M3: the instruction files, CLAUDE.md, AGENTS.md, memory, voice guide and handoff, with one `skills/<name>/SKILL.md` folder per skill.
- Memory lines you untick on the Memory tab are left out of every export, so what you download matches what you reviewed.

## 2026-11-21: Open IndexedDB connections close when asked

The end-to-end test of "Delete all data" found the encrypted-key database still there afterwards: every `IdbKeyStorage.open()` left a connection open, and `deleteDatabase` waits behind open connections. The key store, the embedding cache and the saved-audit store now close their connection when a deletion or a newer version asks (`blocking`), which also stops another open tab from blocking the deletion.

## 2026-11-21: One source for glyph shapes

The HTML report needs the same glyphs as the app, so that color is never the only cue there either. The shapes moved to `glyphShapes.ts` as data, and both the React glyphs and the static SVG strings are drawn from it.

## 2026-11-21: The replay check

For each proposed rule, Umpteenth looks again at every follow-up of the rule's types (friction after the assistant had replied) and at the reply just before it. The rule's own wording says what can be checked: a word limit ("120 words or fewer"), em dashes, emoji, exclamation marks, closing summaries, hype words, Markdown, long answers without a list. A reply that breaks one of those means the follow-up was **likely** prevented. A follow-up the rule can't be checked against (voice, corrections, invented facts, handoffs), or whose reply passed the checks of a rule that has more to it (voice, filler), was **possibly** prevented. Only when the checks cover the whole rule (a word limit, a listed set of tells, plain text) does a reply that passes count as **unlikely**. The result is a range ("36 to 113 of 113 follow-ups"), labeled as a heuristic estimate wherever it appears: the Instructions tab, the pattern drawer and the report exports. It runs in the worker beside the conversations and adds nothing measurable to the audit time.

## 2026-11-21: Before and after

One of your opening requests, from a conversation where you had to follow up, sent twice with the same provider and model you set for wording polish: once alone, once with your instructions (the text you would paste, for the target you chose) as the system prompt. It goes through the same consent gate as polish: a preview shows both requests exactly, after redaction; `sendCompare` refuses without a confirmation from `confirmSend` for that preview, and a confirmation works once. The two requests run in parallel (one after the other on a local model). Claude is asked with `messages.create`, no extended thinking and `max_tokens` 4,096, to resemble a quick chat; a refusal is shown as such. The result says it is one run each and can vary.

## 2026-11-21: Team summaries hold counts only

A team summary (`umpteenth-team-aggregate`, version 1) carries counts by pattern and month, the day, length and pattern counts of each conversation (for the Signature), usage counts, and phrases. A phrase is one to three plain words (letters, digits, apostrophes, hyphens) that at least three of the person's messages shared, with names on their redaction list left out and no run of five digits. There are no message texts, titles, projects or conversation ids. `validateAggregate` rebuilds a received file from the fields it knows and refuses anything else (long or odd phrases, malformed dates, unknown glyphs), so a merged report can only contain what the format allows; the test checks that no run of four words from any message, user or assistant, appears in a summary. The merge sums counts, merges phrases, concatenates timelines, and produces a report in the same shape as one person's, so the same Signature draws it. Team instructions reuse the rule builders; voice is left out because it is personal. The team code has its own entry (`@umpteenth/analyze/team`) so the page never pulls in the semantic runtime.

## 2026-11-21: A footer with the secondary screens

Settings was reachable only from the Import screen, and Compare only from Settings. A hairline footer on every screen now links Compare audits, Team audit, Settings and Privacy. All visual baselines were re-recorded for it.

## 2026-11-21: The security policy in three layers

The spec asks for a policy that changes with your settings: model hosts only after semantic analysis is on, a provider only once its key is saved. An HTTP header can't know your settings, so there are three layers, all generated from `apps/web/src/security/policy.ts`:

1. **The header** (`netlify.toml`, and `vite preview` for tests) is the outer limit: this site, plus every host any setting could allow. A unit test keeps `netlify.toml` and the code in step.
2. **A `<meta>` policy** written by `/boot.js` before the app loads, from the settings and the list of providers with saved keys (names only, mirrored to localStorage). Policies intersect, so this narrows the header. A page can only make its policy stricter, so turning on offline mode adds a stricter policy at once, while a newly saved key needs a reload; the app says so and offers it. Semantic analysis doesn't need the reload, because its downloads run in the worker.
3. **The service worker** applies the same allowlist to every request from the page and its workers, and refuses all other sites in offline mode. A page's `<meta>` policy doesn't reach dedicated workers, so this is what holds the worker to your settings.

`/boot.js` and `/sw.js` are written at build time from TypeScript functions through `Function.prototype.toString`, so there is one source of hosts, and the unit tests run the same text the browser does. The hosts were measured, not guessed: a real model download hit `huggingface.co` and `us.aws.cdn.hf.co`.

## 2026-11-21: A hand-written service worker

`vite-plugin-pwa` (Workbox) was the plan. A hand-written worker of about 80 lines was simpler once it had to block requests by your settings, which Workbox doesn't do. It precaches the app shell and every built file under 2 MB (38 files), keeps anything else the app loads from `/assets/` or `/ort/` for later, serves the cached page when the network is gone, and matches cached files ignoring `Vary` (a server's `Vary: Origin` hid fonts from `fetch()` offline; the air-gapped test caught it). The 6 MB local-model library and the 26 MB model runtime aren't precached; they're kept when first used.

## 2026-11-21: Performance

The budgets already passed before any tuning (first paint 432 ms, the 50 MB audit 7.5 s, longest task 137 ms). Lazy loading then cut the first-load bundle from 1,027 kB to 322 kB: the Settings, Share, Compare, Team and Privacy screens load when opened, and the polish and before-and-after dialogs (with the provider SDKs) when first used. The duplicate copy of the 26 MB ONNX runtime that Transformers.js emitted is dropped from the build. The mid laptop profile is this machine's CPU slowed 2× with Lighthouse's desktop network (10 Mbps, 40 ms), from an empty cache.

The font fallbacks were measured, not estimated: Atkinson Hyperlegible Next is 98.6% of Arial's width (the old fallback scaled Arial up to 104%), and Hedvig Letters Serif is 103.4% of Georgia's. Both fallbacks now carry measured ascent and descent overrides, and the test checks there is no layout shift on load.

## 2026-11-21: The demo GIF

`e2e/record-demo.ts` drives the production build at 1280×800 and 2×, screenshots continuously, and encodes the GIF in JavaScript: gifenc picks each frame's colors and omggif writes the frame at an offset, so each frame holds only the part of the screen that changed (155 screenshots become 33 frames, 3.3 MB for 15 s). Playwright's own video needs ffmpeg to become a GIF, and ImageMagick isn't something every contributor has. A drag can't be scripted (a synthetic drag event hung the page under Playwright), so the file is handed to the drop zone's input.

## 2026-11-21: Renamed from Afterword to Umpteenth

The product was called Afterword until this date. Several other AI products already use that name, so it is now **Umpteenth**, at umpteenth.app, everywhere a person or a package manager sees it: the wordmark, titles, share card, exports, copy, documents, the `@umpteenth/*` packages (both `@umpteenth/parsers` and `umpteenth` returned 404 on npm on 2026-11-21) and file names. The design, behavior and tests are unchanged apart from names and expected strings.

- **The share card footer** prints `umpteenth.app` by default, replacing the old `[afterword URL]` placeholder, and the page has a canonical link and `og:url`/`og:image` on https://umpteenth.app. The domain appears nowhere else.
- **Local data moves once.** `apps/web/src/storage/migrate.ts` copies settings and the saved-key list (localStorage), and saved audits, encrypted keys and cached embeddings (IndexedDB), from the old names to the new ones, then deletes the old ones; old service-worker caches are deleted. Data already under a new name is never overwritten. In production, `/boot.js` moves the localStorage keys before it builds the page's security policy, so a migrated key works without a reload. A saved share address equal to the old placeholder becomes `umpteenth.app`. Tested in Node (`apps/web/test/migrate.test.ts`) and end to end in both builds (`e2e/storage-migration.ts`), including that a migrated key still decrypts.
- **Not migrated:** team summaries made before the rename carry the old format name and are refused on import; none were shared before the rename. The Baton handoff format keeps its own name.
- **No web app manifest exists,** so there was no manifest name to change.

## 2026-11-21: Dependency build scripts

pnpm 12 refuses unapproved build scripts in CI, so `pnpm-workspace.yaml` records the decision in `allowBuilds`: esbuild's runs (its postinstall checks the platform binary that tsx relies on), and protobufjs's does not (a Node-only postinstall that the in-browser model runtime doesn't need).
