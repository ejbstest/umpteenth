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
| `chat_messages[].text` | Used only when `content[]` is absent or empty. Structured tool or hidden blocks never fall back to this field. |
| `chat_messages[].content[]` | `text`, `tool_use`, `tool_result`, `thinking`, `image` blocks |
| `chat_messages[].attachments[].file_name`, `.file_type`; `files[].file_name` | File references. Attachment contents are not read |
| `chat_messages[].parent_message_uuid` | Branches, **only when present** (TODO(VERIFY)) |

## Branches and ZIP limits

The parser traces the active branch through empty and hidden turns before dropping them. Each retained
message points to its nearest retained parent. Tool and file blocks keep their types. Thinking is opt-in
and never contributes to the joined message text.

The shared ZIP reader accepts up to 192 MiB of decompressed entries per parse, across all selected ZIPs
in a worker call. It counts actual output as it streams. Skipped entries such as account files do not
count. Going over the limit returns a warning and no partial conversations. For a larger history, use
the unzipped `conversations.json` file. This limit applies to ZIPs from every provider.

## Projects (unresolved)

No documented key links a conversation to `projects.json`. The parser joins only when a conversation carries `project_uuid` or `project.uuid`. Otherwise it warns that project names could not be attached, rather than guessing.
