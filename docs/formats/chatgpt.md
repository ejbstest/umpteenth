# ChatGPT

**Source:** Settings → Data controls → Export data. A zip by email.
**Status:** assumed from the known public structure, 2026-11-21. TODO(VERIFY) against a real export.

## Files read

- `conversations.json`, or any `conversations*.json` (newer zips may split it). An array of conversations.
- Skipped: `chat.html` (the same data as HTML), `user.json`, `message_feedback.json`, `shared_conversations.json`, `model_comparisons.json`, and all images and audio.

## Fields used

| Path | Use |
|---|---|
| `title`, `create_time`, `update_time` (epoch seconds) | Title and dates |
| `conversation_id`, else `id` | Conversation ID |
| `mapping{}` → `{id, message, parent, children[]}` | The message tree |
| `current_node` | Leaf of the active branch. The parser walks `parent` links from it, then reverses |
| `message.author.role` | `user`, `assistant`, `system`, `tool` |
| `message.content.content_type` | See below |
| `message.recipient` | Not `all` on an assistant message means a tool call to that tool |
| `message.metadata.model_slug` | Model name |
| `message.metadata.is_visually_hidden_from_conversation` | Hidden messages become `system` and are never read as your words |
| `message.metadata.attachments[].name`, `.mime_type` | File references |

## Content types

| `content_type` | Becomes |
|---|---|
| `text`, `multimodal_text` | `text` and `code` blocks (fenced code is split out); image parts become `image_ref` |
| `code` | `code`, or `tool_call` when sent to a tool |
| `execution_output`, `tether_browsing_display`, `system_error` | `tool_result` |
| `tether_quote` | `citation` |
| `thoughts`, `reasoning_recap` | `thinking` (dropped unless `includeThinking`) |
| `user_editable_context` | A `system` message holding your custom instructions at the time |
| anything else | Skipped and counted, with a warning |

## Branches

Sibling user messages under one parent count as **edits**. Sibling assistant messages count as **regenerations**. `branches` is the number of leaves. With `allBranches`, off-path messages follow the active branch, numbered by leaf in depth-first order.
