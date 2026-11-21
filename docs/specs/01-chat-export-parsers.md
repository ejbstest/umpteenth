# SPEC: chat-export-parsers

**One line:** One typed, local-first toolkit that reads every major AI assistant's history export and turns it into clean conversations, searchable archives and redacted, shareable datasets.

**Why it exists:** Umpteenth and Commonplace Brief both sit on it. Developers building anything on top of personal AI history need it too, and today every project re-writes the same brittle parsers.

## Phases

| Tag | Meaning |
|---|---|
| P0 | Tonight: needed before Umpteenth ships |
| P1 | First weekend |
| P2 | Within a month |
| P3 | When there's pull for it |

## Full feature set

### Providers (adapters)

| Provider | Source | Phase | Notes |
|---|---|---|---|
| ChatGPT | Official data export zip (`conversations*.json`, `chat.html`) | P0 | Active branch by default, all branches optional |
| Claude | Official export zip (`conversations.json`, `projects.json`, `users.json`) | P0 | Project names attached to conversations |
| Claude Code | Local session logs (`~/.claude/projects/**/*.jsonl`) | P1 | `VERIFY` line schema. Includes tool calls and file edits |
| Codex CLI | Local session logs (`~/.codex/sessions/**`) | P1 | `VERIFY` path and schema |
| Gemini | Google Takeout (My Activity → Gemini Apps), JSON or HTML | P1 | `VERIFY` which Takeout format carries prompts and responses |
| Perplexity | Your exported threads (Markdown or JSON) | P1 | `VERIFY` whether a bulk account export exists. Otherwise per-thread Markdown files |
| Grok, Mistral Le Chat, DeepSeek, Microsoft Copilot | Their official exports | P2 | Add an adapter only after inspecting a real file |
| Cursor | Local chat database (`state.vscdb`, SQLite) | P2 | `VERIFY` keys. Read-only |
| Granola, Otter, Fireflies (meeting transcripts) | Exported transcripts | P3 | Treated as conversations with speakers |
| Generic | JSONL `{role, content, ts}` or OpenAI-style `messages[]` | P0 | Escape hatch for anything else |

### Parsing

- **[P0]** Auto-detect the provider from file contents, not the file name. Never throw on an unknown shape: return `unknown` with a warning.
- **[P0]** Handle the active branch, and optionally all branches with their parent and child links. Count edits and regenerations.
- **[P0]** Normalize message parts into typed blocks:
  - `text`
  - `code` (with language)
  - `tool_call` and `tool_result`
  - `image_ref`
  - `file_ref`
  - `citation` (URL and title)
  - `thinking`, kept separately and excluded by default
- **[P0]** Timestamps as ISO 8601, with a timezone option for display.
- **[P1]** Streaming parse for multi-GB exports: a Web Worker in the browser, streams in Node, with progress callbacks.
- **[P1]** Model names, where the export records them (e.g. ChatGPT `metadata.model_slug`, `VERIFY`), on each message.
- **[P1]** Extract URLs, file names, code languages, and products and tools mentioned, into `entities`.
- **[P1]** Merge and dedupe across several exports from the same account, plus incremental re-import keyed on conversation ID and last-updated date.
- **[P2]** Attachment metadata. Inline images only when the export includes them.

### Privacy and redaction

- **[P0]** Zero network. CI enforces it with a test that fails on any `fetch`, XHR or WebSocket.
- **[P1]** A redaction pass for emails, phone numbers, API keys and tokens (regexes for common key formats), card-like numbers, street addresses, and names from a user-supplied list.
  - It produces a redaction report: counts by type, plus a reversible local map file.
- **[P2]** Optional named-entity person detection in the browser (a Transformers.js NER model) to suggest names for redaction.
- **[P2]** A "share-safe" mode that outputs only aggregate stats and redacted snippets.

### Outputs

- **[P0]** In-memory `NormalizedConversation[]`, plus `toJSONL()`.
- **[P1]** One Markdown file per conversation, with YAML front matter (provider, id, title, dates, model, tags). This drops straight into Obsidian or Kuku.
- **[P1]** CSV of messages, and a stats JSON: counts by month, by provider, by model, average turns, and longest threads.
- **[P2]** A SQLite archive with FTS5 full-text search (better-sqlite3 in Node, sql.js or wa-sqlite in the browser).
- **[P2]** Parquet export for data folks (via DuckDB-WASM).

### CLI (`cep`)

| Command | What it does |
|---|---|
| `cep detect <file>` | Which provider, and what's inside (counts) |
| `cep convert <file> --to jsonl\|md\|csv\|sqlite --out <dir> [--all-branches] [--include-thinking]` | Convert an export |
| `cep stats <file...>` | Usage stats table, and `--json` |
| `cep redact <file> --names names.txt --out <dir>` | Redact, with a report |
| `cep merge <files...> --out archive.sqlite` | Dedupe and merge exports |
| `cep search archive.sqlite "query"` | FTS search with highlighted snippets (P2) |

### Integrations

- **[P2]** MCP server (`cep mcp --archive archive.sqlite`) with these tools:
  - `search_history`
  - `get_conversation`
  - `list_conversations(since, provider)`
  - `stats`

  It's read-only, so Claude or Cursor can query your own history.
- **[P3]** A VS Code or Obsidian plugin to import into a vault.

## Types (P0 core)

```ts
export type Provider = 'chatgpt' | 'claude' | 'claude-code' | 'codex' | 'gemini' | 'perplexity' | 'generic' | string;
export type Role = 'user' | 'assistant' | 'system' | 'tool';

export type Block =
  | { type: 'text'; text: string }
  | { type: 'code'; language?: string; code: string }
  | { type: 'tool_call'; name: string; input: unknown; id?: string }
  | { type: 'tool_result'; forId?: string; output: string }
  | { type: 'citation'; url: string; title?: string }
  | { type: 'image_ref'; name?: string; mime?: string }
  | { type: 'file_ref'; name: string; mime?: string }
  | { type: 'thinking'; text: string };

export interface NormalizedMessage {
  id: string; role: Role; blocks: Block[]; text: string; // text = joined text+code blocks
  createdAt?: string; model?: string; index: number; parentId?: string; branch?: number;
}

export interface NormalizedConversation {
  provider: Provider; id: string; title: string; project?: string;
  createdAt?: string; updatedAt?: string;
  messages: NormalizedMessage[]; branches?: number; edits?: number;
  entities?: { urls: string[]; files: string[]; languages: string[] };
  warnings: string[];
}

export interface ParseResult {
  provider: Provider | 'unknown';
  conversations: NormalizedConversation[];
  warnings: string[];
  stats: { conversations: number; messages: number; skipped: number; byMonth: Record<string, number> };
}

export function parseExport(input: Uint8Array | string | ReadableStream, opts?: ParseOptions): Promise<ParseResult>;
export function detectProvider(sample: unknown): Provider | 'unknown';
export function redact(conversations: NormalizedConversation[], opts: RedactOptions): { conversations: NormalizedConversation[]; report: RedactionReport };
```

## Format notes (P0)

These are the known shapes, each marked `VERIFY`. Confirm every one against your own export before relying on it.

**ChatGPT**

- `conversations.json` is an array of conversations. Each has `title`, `create_time` and `update_time` (epoch seconds), `mapping` and `current_node`.
- `mapping` is a tree of `{ id, message, parent, children }`.
- Build the active branch by walking `parent` links from `current_node`, then reversing.
- Text lives in `message.content.parts` when `content_type` is `text`. Other content types become blocks or counted warnings.
- Accept any `conversations*.json` in the zip.

**Claude**

- An array of `{ uuid, name, created_at, updated_at, chat_messages[] }`.
- Each message has `sender` (`human` or `assistant`), `text`, and sometimes `content[]` blocks (text, tool use, tool result, thinking).
- Join `projects.json` to attach project names (`VERIFY` the key).

## Layout

```
packages/core/            # types, detect, providers, redact, stats (no Node APIs)
packages/cli/             # cep (Node), sqlite, file IO
packages/mcp/             # MCP server (P2)
fixtures/                 # synthetic exports per provider + builder scripts
docs/formats/*.md         # one page per provider: fields used, known quirks, last verified date
```

## Acceptance criteria

**P0**

- The ChatGPT and Claude synthetic fixtures match their snapshots, covering branches, a non-text block and a tool call.
- Unknown input returns `unknown` with a warning and doesn't throw.
- The no-network test passes.
- It runs in a browser test and in Node.
- Your own real exports parse with fewer than 1% of messages skipped. Record that locally, never commit it.

**P1**

- Streaming parse of a synthetic 1 GB export in under 2 minutes in Node, with memory under 500 MB.
- Redaction catches 100% of the seeded emails, keys and phone numbers in its fixture.
- Markdown output opens cleanly in Obsidian.

**P2**

- SQLite FTS search returns results in under 100 ms on 50k messages.
- The MCP server works from Claude Code, shown in a recorded demo.

## Monetization

None directly. It's the free base layer that drives adoption of Umpteenth and Commonplace. Its docs site and per-format pages (`docs/formats`) can rank in search for "how to read ChatGPT export".

## Design (first-class, mandatory)

Docs site: "the format atlas". Each provider gets its own page with an annotated structure diagram of the export. CLI output follows the same rules as Baton: aligned columns, symbols paired with words, `NO_COLOR` and `--json` respected. See `08-design-direction.md`.

The quality floor, the screenshot critique loop and the "generic look to avoid" list in `08-design-direction.md` apply here. A screen isn't done until its states (empty, loading, error, partial) are designed and its Playwright screenshots at 390, 768, 1024 and 1440 px have been reviewed.

## First prompt for Claude Code

> Read `08-design-direction.md` first, and create `DESIGN.md` plus the tokens before writing any UI. Read SPEC.md. Set up a pnpm monorepo with `packages/core` and `packages/cli`, using TypeScript strict, tsup, Vitest, ESLint, Prettier and GitHub Actions CI.
>
> Build P0 only, test-first:
>
> 1. Create the synthetic ChatGPT and Claude fixtures, with branches, a non-text block and a tool call.
> 2. Write the types exactly as specified.
> 3. Write `detectProvider` and both adapters.
> 4. Add the no-network test.
> 5. Add `cep detect`, `cep convert --to jsonl` and `cep stats`.
>
> Anything marked VERIFY gets a TODO and a warning path, never a guessed field. Keep `packages/core` free of Node APIs so it runs in the browser. Commit after each green step. Then list what P1 needs next.
