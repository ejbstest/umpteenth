# Claude

**Source:** Settings → Privacy → Export data. A zip by email.
**Status:** assumed, 2026-11-21. TODO(VERIFY) against a real export.

## Files read

- `conversations.json`: an array of conversations.
- `projects.json`: an array of `{uuid, name, …}`.
- `users.json` is **never read**. It holds account details and adds nothing to the analysis.

## Fields used

| Path | Use |
|---|---|
| `uuid`, `name`, `created_at`, `updated_at` | Conversation ID, title, dates |
| `chat_messages[].sender` | `human` → user, `assistant` → assistant |
| `chat_messages[].text` | Used when `content[]` has no text |
| `chat_messages[].content[]` | `text`, `tool_use`, `tool_result`, `thinking`, `image` blocks |
| `chat_messages[].attachments[].file_name`, `.file_type`; `files[].file_name` | File references. Attachment contents are not read |
| `chat_messages[].parent_message_uuid` | Branches, **only when present** (TODO(VERIFY)) |

## Projects (unresolved)

No documented key links a conversation to `projects.json`. The parser joins only when a conversation carries `project_uuid` or `project.uuid`. Otherwise it warns that project names could not be attached, rather than guessing.
