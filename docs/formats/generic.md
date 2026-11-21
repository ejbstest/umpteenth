# Generic

The escape hatch for any tool that can write JSON. Defined by this project.

## JSONL, one message per line

```json
{"conversation": "c1", "title": "Optional", "role": "user", "content": "Hi", "ts": "2026-05-01T10:00:00Z"}
{"conversation": "c1", "role": "assistant", "content": "Hello"}
```

- `role`: `user`/`human`, `assistant`/`ai`/`model`/`bot`, `system`/`developer`, `tool`/`function`.
- `content`: a string, or OpenAI-style parts (`[{"type": "text", "text": "…"}, {"type": "image_url", …}]`).
- Time: the first of `ts`, `timestamp`, `created_at`, `createdAt`, `create_time`, `time`. ISO strings or epoch seconds or milliseconds.
- Grouping: the first of `conversation`, `conversation_id`, `conversationId`, `thread`, `thread_id`, `session`, `session_id`. Without one, the whole file is one conversation.

## JSON or JSONL, one conversation per record

```json
{"id": "c1", "title": "Release notes", "messages": [{"role": "user", "content": "…"}]}
```

An array of these, a single object, or one per JSONL line (the OpenAI fine-tuning layout). `tool_calls[].function.{name, arguments}` and `tool_call_id` become `tool_call` and `tool_result` blocks. A bare array of `{role, content}` is one conversation.
