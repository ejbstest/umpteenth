# Claude Code

**Source:** `~/.claude/projects/<encoded-path>/<session-id>.jsonl`, one JSON object per line.
**Status:** not officially documented. **Checked on 2026-11-21 against real session files** (field names, types and line-type labels only, using `scripts/schema-dump.mjs`). Parsed with 0% of messages skipped. Not beta.

## Line types

`user` and `assistant` lines are turns. `custom-title` supplies the title. Everything else is housekeeping, and the parser recognizes and ignores it: `api-request`, `api-request-blob`, `last-prompt`, `relocated`, `atis-latch`, `agent-name`, `attachment`, `file-history-delta`, `file-history-snapshot`, `queue-operation`, `pr-link`, `tools-used`, `system`, `cost-state` and others. Older versions wrote `summary` lines, which are still read.

## Fields used

| Field | Use |
|---|---|
| `type` | See above |
| `sessionId` | Groups lines into conversations |
| `uuid`, `parentUuid` | Message ID and parent. Dropped or merged lines are skipped over |
| `timestamp`, `cwd` | Dates. The project is the last folder of `cwd` |
| `isSidechain` | Subagent lines, left out and counted |
| `isMeta` | Injected notes (such as `<local-command-caveat>`), left out |
| `isCompactSummary` | The summary Claude Code writes after compacting. Becomes `system` |
| `message.content` | A string or blocks: `text`, `tool_use`, `tool_result`, `thinking`, `image` |
| `message.id` | Consecutive assistant lines with the same ID are one reply, merged |
| `message.model` | Model name |
| `customTitle` (on `custom-title` lines) | Title |

A user line holding only `tool_result` blocks becomes a `tool` message. User text that is only CLI-injected tags (`<command-name>`, `<local-command-stdout>`, `<system-reminder>`, `<bash-input>`…) becomes `system`.
