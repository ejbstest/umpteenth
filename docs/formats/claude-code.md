# Claude Code (beta)

**Source:** `~/.claude/projects/<encoded-path>/<session-id>.jsonl`, one JSON object per line.
**Status:** community-documented, not official. Checked against community write-ups on 2026-11-21. TODO(VERIFY) against a real session file.

| Field | Use |
|---|---|
| `type` | `user` and `assistant` lines become messages. `summary` supplies the title. Other types are ignored |
| `sessionId` | Groups lines into conversations |
| `uuid`, `parentUuid` | Message ID and parent. Dropped or merged lines are skipped over |
| `timestamp`, `cwd` | Dates. The project is the last folder of `cwd` |
| `isSidechain` | Subagent lines, left out and counted |
| `isMeta` | Injected notes, left out |
| `message.content` | A string or blocks: `text`, `tool_use`, `tool_result`, `thinking`, `image` |
| `message.id` | Consecutive assistant lines with the same ID are one reply, merged |
| `message.model` | Model name |

A user line holding only `tool_result` blocks becomes a `tool` message. User text that is only CLI-injected tags (`<command-name>`, `<local-command-stdout>`, `<system-reminder>`…) becomes `system`.
