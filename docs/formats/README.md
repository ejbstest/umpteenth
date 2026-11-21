# Export formats

One page per provider: the fields the parser reads, known quirks, and when each was last checked. "Verified" means checked against a real export file. Until then a format is "community-documented" or "assumed", and its adapter says so.

| Provider | Page | Status | Beta |
|---|---|---|---|
| ChatGPT | [chatgpt.md](chatgpt.md) | Assumed from the known public structure. Needs a real file | No |
| Claude | [claude.md](claude.md) | Assumed. The project join key is unverified | No |
| Generic JSONL and `messages[]` | [generic.md](generic.md) | Defined by this project | No |
| Claude Code | [claude-code.md](claude-code.md) | Verified against real session files, 2026-11-21 | No |
| Codex | [codex.md](codex.md) | Verified against real rollouts, 2026-11-21 | No |
| Gemini (Takeout) | [gemini.md](gemini.md) | Partly official (field names only) | Yes |
| Perplexity and Markdown threads | [perplexity.md](perplexity.md) | Assumed | Yes |
