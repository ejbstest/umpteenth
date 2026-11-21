# Codex (CLI and desktop)

**Source:** `~/.codex/sessions/YYYY/MM/DD/rollout-<timestamp>-<uuid>.jsonl`.
**Status:** not officially documented. **Checked on 2026-11-21 against real rollouts** (field names, types and labels only). Parsed with 0% of messages skipped. Not beta. The older flat `.json` layout (before v0.8) is not read.

Each line is `{timestamp, type, payload}` (newer lines also carry `ordinal` and `metadata`).

| `type` | Use |
|---|---|
| `session_meta` | Starts a conversation: `payload.id`, `payload.cwd`, `payload.timestamp`, `payload.source` |
| `response_item` | Turns. See below |
| `event_msg`, `turn_context`, `token_usage_record`, `world_state`, `compacted` | Ignored |

**Subagent sessions are left out.** When `payload.source` is an object with a `subagent` key (for example the `guardian` reviewer), Codex wrote the "user" prompts, not you. On the machine this was checked on, 21 of 26 sessions were subagents.

| `payload.type` | Becomes |
|---|---|
| `message` (`role` user, assistant, developer) | `content[]`: `input_text`/`output_text` become text, `input_image` becomes `image_ref`. Injected items in a user message (`<environment_context>`, other snake_case tags, `# AGENTS.md instructions…`) are split off into a `system` message |
| `function_call`, `custom_tool_call`, `local_shell_call` | `tool_call` (`arguments` or `input`) |
| `function_call_output`, `custom_tool_call_output` | `tool_result`. `output` is a string or an array of `{type, text}` |
| `reasoning` | `thinking` from `summary[].text`, only with `includeThinking` |
| `compaction`, `additional_tools`, `configuration_update` | Ignored |
