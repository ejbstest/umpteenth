# Umpteenth build plan

Written 2026-11-21. The build prompt wins over the specs where they conflict. Decisions and their reasons are in [DECISIONS.md](DECISIONS.md).

## Milestones

Each milestone ends with its acceptance tests green, a commit, and (from M4) reviewed screenshots.

| Milestone | Scope | Acceptance |
|---|---|---|
| **M1. Parsers** (`packages/parsers`) | ChatGPT, Claude, generic JSONL and `messages[]`. Beta: Claude Code, Codex CLI, Gemini Takeout, per-thread Markdown (Perplexity). Content-based detection, typed blocks, streaming worker with progress, redaction pass with report. | Fixtures match snapshots (branched ChatGPT, Claude with non-text blocks). A 300 MB synthetic export parses in a worker with progress events and no main-thread long task over 200 ms. A test fails on any network call from parser code. Unknown input returns `unknown` with a warning. |
| **M2. Detection and stats** (`packages/detect`, `packages/analyze`) | Versioned JSON rule packs for ten friction types. Per-type counts, monthly and per-conversation series, follow-up share, top n-grams, 3–10 user-only snippets, extra-turn estimate. Usage profile. Opt-in semantic layer: Transformers.js embeddings, IndexedDB cache, density clustering, n-gram labels, promote a cluster to a custom rule. | ≥90% recall and ≥85% precision per type on a seeded export (table printed in CI). The semantic pass finds a seeded hidden cluster the rules miss. A test proves assistant text is never shown as the user's words. |
| **M3. Fixes** (`packages/fixes`, `packages/llm`) | Deterministic templates: ChatGPT and Claude instructions with live limits, CLAUDE.md, AGENTS.md, memory candidates, SKILL.md folders, voice guide, Baton handoff. Optional LLM polish (WebLLM local, or your own Anthropic, OpenAI or Gemini key) with a send preview. | Instructions stay within limits. Every line links to its evidence. Skill folders validate. LLM off by default, and the send preview appears before any request (Playwright, mocked provider). |
| **M4. Web app** (`apps/web`) | All screens and states. The report and the portrait share card must match `docs/design/*.dc.html`. | Side-by-side screenshots at 1440 px against the references, with deviations listed in DESIGN.md. Zero axe violations on every screen. Baselines at 390, 768, 1024 and 1440 px. |
| **M5. Share, history, comparison** | SVG to PNG export with embedded fonts, copy image, Markdown and single-file HTML report, fixes zip, saved audits, compare, delete all. | PNGs exactly 1080×1350 and 1200×630. PNG text matches the screen within a pixel-diff tolerance. Comparison math unit-tested. |
| **M6. P2 client features** | Replay check (labeled heuristic), before and after with your own key, team aggregate export and merge. | The aggregate JSON contains no message text. A merge of three synthetic aggregates renders. |
| **M7. Privacy, performance, release** | CSP that widens only on opt-in, service worker with offline mode, air-gapped Playwright run, performance budgets, README with demo GIF, social preview, DESIGN.md, Netlify config (no deploy). | Air-gapped audit passes end to end. FCP < 1.5 s, 50 MB rules-only analysis < 30 s, no main-thread task > 200 ms. |
| **M8. Optional** (only if asked) | Umpteenth index backend and Tauri desktop: designs and flagged stubs only, no cloud resources. | — |

## Status

| Milestone | State | Notes |
|---|---|---|
| M1 | Done 2026-11-21 | 68 Node tests and 2 browser tests. 300 MB parsed in a worker in 2.5 s, longest main-thread task 0 ms. Spec 01's `cep` CLI is not in this prompt's M1 and is deferred to when the package is published |
| M2 | Done 2026-11-21 | Seeded accuracy 100% recall and precision on all ten types over 3 seeds; held-out phrasings 8/40 with rules alone (see DECISIONS). Semantic pass finds the seeded hidden cluster with MiniLM. Claude Code and Codex out of beta after a schema check on real logs |
| M3 | Done 2026-11-21 | Instructions fit each limit, every line links to its evidence, skills validate against the Agent Skills spec, and the send preview comes before any request (4 Playwright tests, mocked provider). 14 fixes and 14 LLM unit tests |
| M4 | Done 2026-11-21 | Report and portrait card compared side by side with the reference (4.74% and 1.60% of pixels differ, deviations in DESIGN.md); axe clean on 14 screens and states at 1440 and 390 px; 56 baselines at 390, 768, 1024 and 1440 px; flows, send preview and share card tested end to end |
| M5 | Done 2026-11-21 | Share card PNG exactly 1080×1350 and 1200×630 in both themes, 0.000% of pixels different from the card on screen (whole card, headline and footer checked); Copy image tested, plus its download fallback; report as Markdown and as one HTML page that loads nothing; fixes zip with skill folders; two saved audits compared and removed by delete-all; comparison and export unit-tested |
| M6 | Done 2026-11-21 | Three team summaries made by the app from synthetic exports contain no message text (no title, no message, no run of four words from any message) and merge into a team report with the Signature, a pattern table and team instructions; tampered or foreign files are refused; replay check unit-tested and labeled as a heuristic in the app and the exports; before and after sends exactly the two previewed requests, only after Send |
| M7 | Done 2026-11-21 | Header CSP plus a per-load `<meta>` policy from your settings, tested: nothing beyond the site by default, a provider only after its key is saved (with a reload), nothing in offline mode. Service worker for offline use, enforcing the same allowlist. Air-gapped test: a full audit with the network cut, no request out, no policy violation. Budgets on the production build: first paint 304 ms median (2× CPU slowdown, 10 Mbps, 40 ms), no layout shift, a 50 MB export (6,277 conversations) in 8.5 s with the longest main-thread task 70 ms. README in the required order, 15 s demo GIF from `e2e/record-demo.ts`, 1280×640 social preview, `netlify.toml` with security headers. Not deployed |
| M8 | Not started (only if asked) | |

## Packages (versions checked on npm, 2026-11-21)

Exact versions get pinned in the lockfile. `pnpm-workspace.yaml` sets `minimumReleaseAge` to 7 days, so a release published this week can't be installed. Supply-chain attacks are usually caught within that window.

| Package | Latest checked | Use | Notes |
|---|---|---|---|
| pnpm | 12.22.0 (pinned 12.20.0) | Workspaces | Pinned through corepack in `packageManager` |
| typescript | 7.0.2 latest, **6.0.3 used** | Strict typecheck | `typescript-eslint` 8.73 supports only `<6.1.0`. Move to 7 when it does |
| vite | 8.3.8 | App build, worker bundling | Node `^20.19 \|\| >=22.12` |
| react, react-dom | 19.3.1 | UI | |
| react-router | 8.5.2 | Routes | Library mode, no framework/SSR |
| zustand | 5.1.0 | App state | |
| tailwindcss, @tailwindcss/vite | 4.3.5 | Styling, tokens in `@theme` | |
| idb | 8.0.4 | IndexedDB wrapper | |
| comlink | 4.4.2 | Worker RPC | Last release 2024-11, but stable, small and widely used. A risk noted below |
| fflate | 0.8.3 | Streaming unzip, zip export | MIT, no dependencies. Chosen over JSZip (dual MIT/GPL, no streaming inflate) |
| yaml | 2.9.1 | SKILL.md front matter validation (M3) | |
| vitest, @vitest/browser-playwright | 5.1.1 | Unit tests, browser tests for the worker | |
| @playwright/test | 1.65.x | E2E, screenshots | |
| @axe-core/playwright | 4.14.0 | Accessibility | MPL-2.0, dev only |
| @huggingface/transformers | 4.3.2 | Embeddings (M2, opt-in) | |
| @mlc-ai/web-llm | 0.2.89 | Local polish (M3, opt-in) | Lazy-loaded chunk |
| @resvg/resvg-wasm | 2.6.2 | Considered for SVG to PNG (M5) | Not used: canvas with inlined fonts was chosen (DECISIONS.md, M5) |
| @fontsource/hedvig-letters-serif | 5.3.1 | Display type | OFL-1.1 |
| @fontsource/atkinson-hyperlegible-next | 5.3.0 | Interface type | OFL-1.1 |
| vite-plugin-pwa | 2.0.0 | Service worker (M7) | Or a hand-written worker if the plugin fights the offline-block rule |
| hdbscan-ts | 1.0.17 | Clustering candidate (M2) | To be evaluated against a small in-worker implementation |

## Environment

- **Node:** CI and `.nvmrc` use Node 24 LTS. This machine has Node 26.13, which satisfies every engine range above.
- **Disk:** this Mac had about **2 GB free** at the start of M1. The workspace's dependencies plus Playwright's Chromium need roughly 1 GB. Transformers.js and WebLLM in M2 and M3 add a few hundred MB more. The 300 MB parse test generates its data in memory and never writes it to disk.

## Risks

1. **Unverified export formats.** Claude Code, Codex, Gemini and Perplexity have no official schema. Those adapters stay behind the beta flag until checked against a real file.
2. **Memory on huge exports.** A 300 MB `conversations.json` can't go through one `JSON.parse` call on every device. The parser streams the top-level array element by element.
3. **The design canvas runtime.** The reference HTML can't run without `support.js`, so the comparison renders a static copy of it with the `sc-for` loops expanded. See DECISIONS.md.
4. **Comlink maintenance.** If it breaks with a new browser or bundler, the worker API is small enough to replace with plain `postMessage`.
5. **Model downloads.** EmbeddingGemma and WebLLM models are hundreds of MB. Download sizes show before you opt in, and failures have a designed error state.
6. **Disk space** on this machine (see above).

## Open questions and TODO(VERIFY)

| Item | Status | Safe default until resolved |
|---|---|---|
| ChatGPT export field shapes (`mapping`, `current_node`, `content_type` values, `metadata.model_slug`) | Built from known public structure. Needs your real file | Unknown content types become counted warnings, never dropped silently |
| Claude export: how conversations join `projects.json` | **Unresolved.** No documented key on conversations | Join only if a conversation carries `project_uuid` or `project.uuid`. Otherwise warn that projects couldn't be attached |
| Claude Code session JSONL schema | **Resolved 2026-11-21** against real files (keys only). See docs/formats/claude-code.md | Out of beta |
| Codex rollout JSONL schema | **Resolved 2026-11-21** against real files (keys only). Subagent sessions are left out | Out of beta. The old flat `.json` layout isn't read |
| Gemini Takeout | Official: My Activity → Gemini Apps, HTML by default, JSON optional. Documented fields are `header`, `title`, `time`, `products`. Where the prompt and response text live isn't documented | Beta adapter reads JSON `title` as the prompt, strips a leading "Prompted ", and leaves responses empty with a warning |
| Perplexity bulk export | No self-serve official bulk export confirmed (Pro "Export my data" and GDPR requests are reported, format unknown) | Beta per-thread Markdown adapter |
| Custom-instruction limits (ChatGPT, Claude) | **Resolved 2026-11-21.** ChatGPT 1,500 (Free/Go) or 5,000 (paid), from OpenAI's release note. Claude publishes no limit; 1,500 and 8,000 guidelines | — |
| Agent Skills `SKILL.md` format | **Resolved 2026-11-21** from agentskills.io/specification | — |
| EmbeddingGemma ONNX repo ID and license | **Resolved 2026-11-21:** `onnx-community/embeddinggemma-300m-ONNX`, not gated, Gemma Terms of Use (shown before download). `Xenova/all-MiniLM-L6-v2` is Apache-2.0. Sizes from the Hub listing | — |
| EmbeddingGemma on WebGPU (`q4f16`) | **Open.** Headless Chromium here has no WebGPU, so only the WASM path was measured | Gemma is the default only where WebGPU works; otherwise MiniLM |
| Hugging Face hosts Transformers.js fetches from (for CSP) | **Resolved 2026-11-21** by recording a real MiniLM download in the app: `huggingface.co`, then the regional CDN `us.aws.cdn.hf.co`. The policy allows `huggingface.co`, `*.huggingface.co` and `*.hf.co`, only with semantic analysis or a local model on | — |
| Netlify builds with pnpm 12 through corepack | **Open.** `netlify.toml` runs `corepack enable` first; not tried, since nothing is deployed | Change the build command if Netlify's image disagrees |
| A Content-Security-Policy `<meta>` added by script applies in Safari and Firefox | **Open.** Verified in Chromium only (the CSP test) | The header policy and the service worker still apply |
| Anthropic browser CORS header | **Resolved 2026-11-21** from the installed SDK source (`dangerouslyAllowBrowser` sends `anthropic-dangerous-direct-browser-access: true`) | — |
| Gemini API key header | Open: `x-goog-api-key` is from Google's examples, not the reference pages read | Request fails with an auth error if wrong; nothing leaks |
| WebLLM models that run well on WebGPU | **Partly resolved:** IDs, memory needs and download sizes come from WebLLM's list and the model manifests. Speed and quality on real hardware are not measured yet (no WebGPU here) | Size shown before download |
| Atkinson Hyperlegible Next non-slashed zero | **Resolved 2026-11-21: none exists** (checked in the font file). Big numbers use the serif | — |
| Redaction typeface license | Not swapping. Hedvig Letters Serif stays | — |

### Known limits after M2

- **Rules miss new phrasing.** 20% recall on held-out phrasings. Real exports in `private/` are the real test: run `pnpm exec tsx scripts/verify-local.ts private/` for parser coverage, then look at the report.
- **Matching by meaning is off by default.** With MiniLM it raised held-out recall only from 20% to 23%. EmbeddingGemma matched 24/40 held-out phrasings at a loose threshold (74% right) and 9/40 at 0.75 (91% right). Calibrate on real exports before turning it on.
- **Cluster ranking.** "New" clusters are ordered by size, so frequent neutral requests can outrank real friction. Revisit with real data.

### Known limits after M4 (for M7's budgets)

- **Main bundle 963 kB (269 kB gzipped).** Wording polish (with the Anthropic SDK) and the Settings, Share and Compare screens load up front; lazy-load them before measuring first contentful paint.
- **The ONNX runtime WASM (26 MB) is emitted twice** in `dist/`: by Transformers.js and by the app's `/ort/` copy. Only `/ort/` is used, and only after semantic analysis is turned on; drop the duplicate.
- **Offline mode** stops the app's own requests (model downloads, provider calls). The service worker that blocks every request arrives in M7.

### Known limits after M5

- **The PNG is tested in Chromium only.** WebKit applies fonts embedded in an SVG image late, so the card is drawn twice a frame apart; check it in Safari before release.
- **The HTML report's Signature** fits all conversations into 1,200 units, so past about 600 conversations the bars overlap. It still reads as density over time; the table under it has the numbers.
- **M7's CSP** must allow `img-src data:` (the PNG is drawn from a data URL) and `connect-src 'self'` (the fonts are read back from the app's own files).

### Known limits after M7

- **CI runners are slower than this machine.** The budgets have room (first paint 304 ms of 1,500; the 50 MB audit 8.5 s of 30), but a loaded runner could still fail them. If it does, look at the numbers the test prints before loosening anything.
- **Semantic analysis downloads run in the worker,** which a page's `<meta>` policy doesn't cover. There, the header policy is the limit and the service worker applies your settings. On the very first visit, before the service worker is active, only the header policy and the app's own off-by-default switch stand in the way.
- **No README badge yet** for the air-gapped test: it needs the repository's URL. Add it once the repository is public.
- **The social preview** must be uploaded by hand in the repository's settings (GitHub has no file for it). It is `docs/social-preview.png`.

### Known limits after M6

- **The replay check can't be shown working on the synthetic data.** The fixture's assistant replies are short and plain, so its checkable rules come out as "already followed". The logic is unit-tested on hand-built conversations; real exports are the real test.
- **Team phrases need at least three messages each** to be shared, so small exports share few or none. That is the privacy trade-off, on purpose.
- **Before and after asks Claude without extended thinking** and with a 4,096-token cap, like a quick chat. Long answers may be cut.
- **The page bundle is now 1,023 kB (288 kB gzipped).** M7 lazy-loads the screens that aren't needed on first load.

### Questions only you can answer

- None open. The domain is umpteenth.app (2026-11-21).

## Launch prep (2026-12-04)

- **Deployed** to umpteenth.app (Netlify site `umpteenth`) as a prebuilt folder: `apps/web/dist` plus `netlify.toml` with the build step removed. Netlify's own build of the repo failed (exit 2, log in the Netlify dashboard); fix it before relying on Git deploys.
- **Perplexity data export** (`conversations-….json`) is supported, checked against a real export (keys only): 2,359 of 2,361 threads, 0.01% of messages skipped. Markdown threads are read by default.
- **2026 AI Wrapped** card is the default share card; the Signature card remains.
- **Umpteenth Notes** sign-up: Netlify Forms, form `notes`, fields `email` and `source`. Shown while an export is read, under the import summary, after the report's patterns and on the landing page. A finished audit waits instead of navigating away while someone is typing their email.
- **Checked in WebKit** (Safari's engine): import, audit, report, sign-up, history and both Wrapped PNGs.
