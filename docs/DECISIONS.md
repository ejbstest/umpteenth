# Decisions

Technical choices made during the build, newest last. Each says what was chosen and why.

## 2026-11-21: Repo location

The kickoff pack sat inside a home-directory git repository. Afterword gets its own repository at `~/Downloads/Afterword/afterword`, following step 1 of the pack. `docs/` was copied in unchanged.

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
