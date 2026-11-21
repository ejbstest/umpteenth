# Codex CLI (beta)

**Source:** `~/.codex/sessions/YYYY/MM/DD/rollout-<timestamp>-<uuid>.jsonl`.
**Status:** community-documented, not official. Checked 2026-11-21. TODO(VERIFY) against a real rollout. The older flat `.json` layout (before v0.8) is not read.

Each line is `{timestamp, type, payload}`.

| `type` | Use |
|---|---|
| `session_meta` | Starts a conversation. `payload.id`, `payload.cwd`, `payload.timestamp` |
| `response_item` | Turns. See below |
| `event_msg`, `turn_context` | Ignored. They repeat turns for the UI |

| `payload.type` | Becomes |
|---|---|
| `message` (`role` user, assistant, developer) | `text` blocks from `content[].text`. `<environment_context>` and `<user_instructions>` user turns become `system` |
| `function_call`, `custom_tool_call`, `local_shell_call` | `tool_call` |
| `function_call_output`, `custom_tool_call_output` | `tool_result` |
| `reasoning` | `thinking` from `summary[].text`, only with `includeThinking` |
