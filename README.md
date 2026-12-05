# Umpteenth

**Drop in your AI chat history, see where you keep correcting the AI, and get the instructions that stop it. Nothing leaves your browser.**

![Dropping a ChatGPT export into Umpteenth: the Signature draws in, the voice pattern opens, and the rules are copied.](docs/demo.gif)

## Why it exists

People who use AI every day repeat themselves. They re-explain their voice, ask for something shorter, rebuild project context in a new chat, and strip out the same tells, week after week. The chat apps don't notice, and the fix (a few lines of custom instructions) is easy to write once you can see the pattern.

Umpteenth reads the export you can already download from ChatGPT, Claude and other tools, counts those corrections, and writes the fixes from your own evidence. The first audit it ran, of its author's year, found 195 voice re-explanations, 101 "make it shorter" follow-ups and 95 rebuilt contexts.

## Privacy proof

Umpteenth has no server and no account. Your export is read by code running in your tab.

- **The audit runs with the network off.** An end-to-end test (`e2e/prod/airgap.spec.ts`) loads the app, cuts the network, reloads from the service worker and runs a full audit, from file to report, fixes, downloads and share card, failing if a single request leaves the machine.
- **A Content-Security-Policy limits every request.** The site may contact only itself. Model hosts are allowed only after you turn on semantic analysis, and a provider's API only once you save your own key for it. Offline mode blocks every other site, at once. Details are in [`apps/web/src/security/policy.ts`](apps/web/src/security/policy.ts).
- **Anything sent to an AI provider is shown to you first.** Wording polish and the before-and-after check are off by default, use your own key (encrypted in this browser with a passphrase you choose), and show the exact request, after redaction, before anything is sent.
- **The newsletter sign-up is the one exception, and it's opt-in.** If you type your email into the Umpteenth Notes form, that address (and which page you signed up from) is posted to this site's own form handler. Nothing from your export or audit goes with it, and nothing is gated behind it. `e2e/notes.spec.ts` checks exactly what is sent.
- **Check it yourself:** open your browser's Network tab, run an audit, and look. The Privacy page in the app walks you through it.

## Friction types

Each type has a color and a glyph, so color is never the only cue.

| Type | What it counts | Example |
|---|---|---|
| ● Voice | Re-explaining how you write | "Rewrite this in my voice." |
| ■ Length | Asking for something shorter | "Shorter." |
| ◆ Handoff | Rebuilding project context for a new chat | "Write a prompt I can paste into a new chat with all the context." |
| ▲ AI tells | Removing what sounds like AI | "Remove anything that sounds like AI." |
| ✚ Format | Fixing the format | "That should have been a table." |
| Correction | Correcting a mistake | "No, that is wrong." |
| Regeneration | Regenerating or editing a turn | Counted from branches in the export |
| Invented fact | Catching an invented fact | "That is not true." |
| Over-asking | Answering an agent's questions for it | "You decide." |
| Abandonment | Leaving a thread right after correcting it | Counted from thread structure |

The first five are the headline patterns on the report and the share card. You can name your own: the optional semantic pass groups messages that mean the same thing, and any group can become a pattern.

## What it generates

Every line says what it is based on ("Based on 195 requests, 113 of them follow-ups").

- **Custom instructions** for ChatGPT (within its 1,500 or 5,000 character limit), Claude profile preferences and Claude projects.
- **CLAUDE.md and AGENTS.md** rules for coding agents, from your Claude Code and Codex sessions.
- **Memory lines** to review and keep.
- **Skills** in the Agent Skills format, for requests you build by hand again and again.
- **A voice guide**, measured from your own messages.
- **A handoff** (baton/v1) for moving a project to a new chat.
- **Your AI Wrapped**: your year with AI in numbers (conversations, messages, your top pattern, busiest month, peak hour, longest thread) with your Signature, as a PNG of 1080 × 1350 or 1200 × 630. No message text or titles, ever. The original Signature card is still there.
- **The report** as Markdown or one self-contained web page, and all fixes as a zip.
- **A replay check** that estimates, as a labeled heuristic, how many follow-ups each rule might have prevented, and an optional before-and-after run of one of your past requests with your own key.
- **Team audits:** each person shares a summary with counts only, and a lead merges them into a team report with team instructions.

## Supported exports

| Source | How to get it | Status |
|---|---|---|
| ChatGPT | Settings, Data controls, Export | Supported |
| Claude | Settings, Privacy, Export data | Supported |
| Claude Code | Session logs in `~/.claude/projects` | Supported, checked against real logs |
| Codex | Session logs in `~/.codex/sessions` | Supported, checked against real logs |
| JSONL or `messages[]` JSON | Any tool that writes role and content | Supported |
| Gemini (Google Takeout) | Takeout, My Activity, Gemini Apps | Beta, turn on in Settings |
| Perplexity | Your account data export from Perplexity (the `conversations-….json` file) | Supported, checked against a real export |
| Markdown threads | Perplexity per-thread export, browser extensions, any role-labeled transcript | Supported, read by a heuristic |

Several files at once are merged into one timeline. Field-level notes for each format are in [`docs/formats`](docs/formats).

## How it works

1. **Read.** Your files are parsed in a Web Worker, streaming, so a 300 MB export doesn't freeze the page. Names you list in Settings are removed as the files are read; emails, phone numbers, API keys and card numbers are also removed from anything you choose to send to an AI provider.
2. **Detect.** Versioned JSON rule packs match your own messages (never the assistant's), with conditions such as "only after the first turn" or "right after the assistant asked a question" and exclusions for look-alikes, plus structural checks for regenerations, repeats and abandoned threads.
3. **Measure.** Counts by month, trends, top phrasings, quotes of your words, and an estimate of extra turns. The optional semantic pass embeds messages with a small model (MiniLM or EmbeddingGemma, downloaded once, run in the worker) and clusters them to find what the rules miss.
4. **Fix.** Templates turn each pattern into instructions, rules, memory, skills and a handoff, each with its evidence. An optional LLM pass, with your key, only polishes the wording.

The stack: TypeScript, React 19, Vite, Tailwind CSS v4, Zustand, Comlink workers, idb, Transformers.js, fflate. Tests: Vitest (Node and browser mode) and Playwright with axe-core, including visual baselines at 390, 768, 1024 and 1440 px. Performance budgets are tests too: first paint under 1.5 s on a mid laptop profile, a 50 MB export in under 30 s, and no main-thread task over 200 ms.

```bash
corepack enable
pnpm install
pnpm --filter @umpteenth/web dev   # http://localhost:5180, ?demo loads a sample report
pnpm test                          # unit tests, network blocked
pnpm test:browser                  # worker and model tests in Chromium
pnpm test:e2e                      # Playwright: flows, accessibility, visuals, production build
```

Real exports go in `private/`, which git ignores. Every fixture is synthetic.

## Limits

- **Rules miss phrasings they don't know.** On synthetic phrasings held out from rule writing, the rules alone found 20%. Counts are estimates, and the report says so.
- **Meaning-based matching is off by default.** It helps only a little on held-out phrasings so far and needs calibrating on real exports.
- **The ChatGPT and Claude formats are assumed** from their public structure until checked against real files; Gemini is beta.
- **Tested in Chromium.** Safari and Firefox haven't been tested yet; WebGPU paths for local models are unmeasured.
- **The replay check is a heuristic.** It reads each rule's checkable parts (a word limit, em dashes, Markdown) against the reply before each follow-up.
- **Small exports say little.** Patterns get reliable from about 50 conversations.

## Roadmap

- An opt-in "Umpteenth index": compare your counts with other people's, from aggregate counts only.
- A desktop app (Tauri) that watches a folder and re-audits when a new export lands.
- A monthly "drop in your new export" check, comparing with your last audit.
- More rule packs, including other languages.

## Contributing rule packs

Friction types and their rules live in versioned JSON: [`packages/detect/rules/core.v1.json`](packages/detect/rules/core.v1.json), checked against [`rule-pack.schema.json`](packages/detect/rule-pack.schema.json) by `validateRulePack`.

Each type has an id, a label, a color and dark color, a glyph, and rules. A rule is a list of phrases or a regular expression, with optional conditions (only follow-ups, a word range, right after the assistant asked a question) and an exclusion pattern for look-alikes. Each type also lists example phrasings for the semantic pass. To add or change one:

1. Edit or add a pack in `packages/detect/rules/`, and bump its version.
2. Add synthetic phrasings that should and should not match to the tests in `packages/detect/test/`. Never paste real conversations.
3. Run `pnpm test`. The accuracy table on the seeded export prints recall and precision per type; keep both from falling.

Design notes are in [DESIGN.md](DESIGN.md), and decisions with their reasons in [docs/DECISIONS.md](docs/DECISIONS.md).

MIT licensed.
