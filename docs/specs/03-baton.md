# SPEC: Baton

**One line:** An open handoff format, with a CLI, MCP server, editor and browser extension, that moves the working state of a task between Claude, ChatGPT, Cursor, Codex and people without losing what matters.

**Research basis:**

- "You don't need long context" (Nvidia, [arXiv 2611.05306](https://arxiv.org/pdf/2611.05306)): agents keep accuracy on a compact, structured task state. Its compaction fields are objective, established facts, relevant files and results, completed changes, failed approaches, remaining work and the next action.
- Slipstream ([arXiv 2605.08580](https://arxiv.org/pdf/2605.08580)): validate the handoff against the source.

**Founder pain:** 95 handoff requests in 66 threads, at least 13 rebuilds of the same project context, and stale people and "draft never sent" errors.

**Positioning against Mastra's Observational Memory and Claude Code's compaction:** those keep memory inside one tool. Baton is a file you own that works in every tool.

## Full feature set

### 1. The spec (`baton/v1`)

- **[P0]** Canonical JSON with a published JSON Schema. A Markdown rendering is the human view.
- **[P0]** Required fields:
  - `objective`
  - `next_action`
  - `updated_at`
  - `facts[]`, each `{text, source?, as_of}`
  - `remaining[]`
- **[P0]** Optional fields:
  - `artifacts[]` (files, URLs, docs, each with `role` and `status`)
  - `completed[]`
  - `failed_approaches[]`, each `{what, why_failed}`
  - `decisions[]`, each `{decision, by, date, rationale?}`
  - `open_questions[]`
  - `people[]`, each `{name, role, org?, facts[{text, as_of}], last_verified}`
  - `commitments[]`, each `{what, to, due?, status: drafted|sent|done|dropped, sent_at?}`
  - `constraints[]`, such as "approved tools: v0 only for internal data" or "don't decide numbers going to others"
  - `style`: voice and length rules
  - `sensitivity`: `public|internal|confidential`
  - `tool_hints`: per-target notes
  - `parent`: the previous baton's ID, for lineage
- **[P1]** Extensions namespace (`x-*`). Profiles for common jobs: `coding`, `research`, `writing`, `meeting`, `project`.
- **[P1]** Spec versioning, plus a migration command.
- **[P1]** A spec website: rendered docs, examples, a JSON Schema URL, and an "Implementations" list.

### 2. CLI (`baton`)

| Command | Phase | What |
|---|---|---|
| `baton new [--profile coding]` | P0 | Interactive scaffold, or from flags |
| `baton prompt [--target claude\|chatgpt\|cursor\|codex] [--profile]` | P0 | Prints an end-of-session prompt that makes any model emit a valid baton |
| `baton ingest <file\|->` | P0 | Pulls a baton out of a model's reply (JSON in a code fence, or Markdown), then validates and saves it |
| `baton check [file]` | P0 | Lints for: missing required fields; facts or people older than N days (default 30); commitments `drafted` but never `sent`; `next_action` empty or vague; files that don't exist on disk; sensitivity violations (a confidential baton rendered for a public target) |
| `baton render --to claude\|agents\|cursor\|codex\|chatgpt\|paste\|md` | P0 | Writes `CLAUDE.md` or `AGENTS.md` sections, `.cursor/rules/handoff.mdc`, or a paste block within a target's length limit |
| `baton diff a b` | P1 | Human-readable diff: facts added or removed, decisions changed, commitments moved |
| `baton log` | P1 | Lineage view through the `parent` chain |
| `baton merge a b` | P1 | Three-way merge with conflict markers for facts and decisions |
| `baton compact <transcript>` | P1 | Uses an LLM (your key) and the paper's compaction prompt to produce a baton from a raw transcript or export (via `chat-export-parsers`) |
| `baton eval <baton> --source <transcript>` | P2 | Replays questions against the source to score the baton's recall of key facts, decisions and next steps. Reports what's missing |
| `baton watch` | P2 | Re-checks staleness on a schedule and writes a status line |
| `baton redact` | P1 | Drops or masks confidential fields before sharing |

### 3. MCP server (`baton mcp`)

- **[P1]** Tools:
  - `baton_load(project)`: returns the rendered handoff for the current tool
  - `baton_write(partial)`: merges updates, validates, bumps `updated_at`
  - `baton_check()`
  - `baton_people(name)`
  - `baton_commitments(status)`
- **[P1]** Resources: `baton://<project>/current` and `baton://<project>/history`.
- **[P2]** Prompts: `end_of_session` and `start_of_session`.

### 4. Storage and sync

- **[P0]** Files in the repo or project folder (`.baton/<project>.json`, with history in `.baton/history/`).
- **[P1]** A global store (`~/.baton/`) for non-repo projects, with `baton use <project>`.
- **[P2]** Encrypted cloud sync (paid). End-to-end encrypted with libsodium. The server only stores ciphertext. Covers phone, laptop and teammates.

### 5. Editor and browser

- **[P1]** VS Code extension:
  - a status bar item showing staleness and the next action
  - "Update handoff" and "Render for…" commands
  - schema validation in the editor
- **[P2]** Chrome extension, "Hand off this chat": a button on claude.ai, chatgpt.com and gemini.google.com. It inserts the `baton prompt`, captures the reply, saves the baton, and opens the target tool with the rendered paste block. It needs selector maintenance, marked `VERIFY` per site.
- **[P2]** A web editor (`baton.dev`, `VERIFY` the domain): paste or open a baton, edit it in a form, see warnings live, and export.

### 6. Integrations

- **[P1]** A GitHub Action: run `baton check` on PRs, and comment when the handoff is stale or the next action wasn't updated.
- **[P2]** Mastra adapter: load and save a baton as agent working memory. Claude Code hook: write the baton on session end.
- **[P2]** Umpteenth exports a pre-filled baton. Prep Pack reads `people[]`.

### 7. Teams (paid)

- **[P2]** Shared project batons with per-person commitments, and a weekly digest: "3 commitments drafted, not sent; 2 people facts older than 60 days".
- **[P3]** Slack bot: `/baton status <project>`.

## Types (P0)

```ts
export interface Baton {
  spec: 'baton/v1'; id: string; project: string; updated_at: string; parent?: string;
  objective: string; next_action: string;
  facts: { text: string; source?: string; as_of: string }[];
  remaining: string[];
  completed?: string[];
  failed_approaches?: { what: string; why_failed: string }[];
  decisions?: { decision: string; by?: string; date: string; rationale?: string }[];
  open_questions?: string[];
  artifacts?: { ref: string; role?: string; status?: string }[];
  people?: { name: string; role?: string; org?: string; facts: { text: string; as_of: string }[]; last_verified?: string }[];
  commitments?: { what: string; to?: string; due?: string; status: 'drafted' | 'sent' | 'done' | 'dropped'; sent_at?: string }[];
  constraints?: string[]; style?: string[];
  sensitivity?: 'public' | 'internal' | 'confidential';
  tool_hints?: Record<string, string>;
  [k: `x-${string}`]: unknown;
}
```

Zod schema is the source of truth, and the JSON Schema is generated from it.

## Architecture

pnpm monorepo:

```
packages/spec     # Zod schema, JSON Schema, renderers, linter (pure)
packages/cli      # commander
packages/mcp      # @modelcontextprotocol/sdk
packages/vscode
packages/web      # editor
packages/extension
```

The linter rules are individual modules with IDs (`B001 missing-next-action`, `B010 stale-person`…) and support `--fix` where safe.

## Monetization

| Tier | Price | What |
|---|---|---|
| Open source | $0 | Spec, CLI, MCP, VS Code, web editor |
| Baton Sync | $5/month | Encrypted sync across devices and tools, plus history |
| Teams | $8/user/month | Shared batons, commitments digest, Slack |

Be honest about this: it's a reputation project first. Track installs and GitHub stars before building Sync.

## Acceptance criteria

**P0**

- The schema validates the examples and rejects broken ones.
- `prompt`, then `ingest`, then `check`, then `render` works end to end with a real Claude reply, saved as a fixture.
- `check` catches a stale person, an unsent commitment and a missing file in the test fixture.
- Renders stay within each target's length limit.

**P1**

- The MCP server works in Claude Code.
- `diff`, `merge` and `compact` work.
- The GitHub Action is published.
- The VS Code extension is installable from a `.vsix`.

**P2**

- `eval` reports recall on a seeded transcript.
- The Chrome extension handoff works on claude.ai and chatgpt.com.
- Sync has end-to-end encryption tests.

## README and demo

- **GIF:** `baton prompt` is pasted into Claude, the reply goes through `baton ingest`, then `baton check` flags "Michael (BIM): last verified 74 days ago" and "Tool Connect draft: drafted, never sent", then `baton render --to agents`.
- **Diagram:** Tool A → `baton.json` → Tool B.
- **Sections:** Why · The spec · Quickstart · Lint rules · Targets · MCP · Research basis · Roadmap.

## Design (first-class, mandatory)

Identity: "the exchange zone". Track blue, zone yellow, Barlow Condensed and Public Sans. The CLI's output is designed as carefully as the site (80 columns, symbols paired with words, results that read like a race result). See `08-design-direction.md`.

The quality floor, the screenshot critique loop and the "generic look to avoid" list in `08-design-direction.md` apply here. A screen isn't done until its states (empty, loading, error, partial) are designed and its Playwright screenshots at 390, 768, 1024 and 1440 px have been reviewed.

## First prompt for Claude Code

> Read `08-design-direction.md` first, and create `DESIGN.md` plus the tokens before writing any UI. Read SPEC.md. Create a pnpm monorepo with `packages/spec` and `packages/cli`, using TypeScript strict, tsup, Vitest, ESLint, Prettier and CI.
>
> Build P0:
>
> 1. Write the Zod schema and generate the JSON Schema from it.
> 2. Write three example batons: coding, project and meeting.
> 3. Write the lint rules as modules, with fixtures.
> 4. Write the renderers for claude, agents, cursor, codex, chatgpt and paste, with length limits marked VERIFY.
> 5. Add the CLI commands `new`, `prompt`, `ingest`, `check` and `render`.
>
> Write the end-of-session prompt so the model must output JSON in one fenced block, using the paper's field names. Test-first. Commit after each green step. Then list P1 tasks.
