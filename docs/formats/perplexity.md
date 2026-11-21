# Perplexity and Markdown threads (beta)

**Status:** no self-serve official bulk export was confirmed on 2026-11-21. Reports mention an "Export my data" option for some Pro accounts and GDPR requests by email, format unknown. Per-thread Markdown is read for now.

One Markdown file is one conversation. Two layouts:

1. **Role labels.** Lines such as `**User:**`, `## Assistant`, `You:` start a new message. This also covers Markdown transcripts from other tools.
2. **Query headings.** Each level-1 heading (`# …`) is your question. The text under it is the answer.

Markdown links and `[n]: https://…` footnotes in answers become `citation` blocks. The provider is `perplexity` when the text mentions Perplexity, otherwise `generic`. Markdown has no dates, so these conversations are left out of the timeline.
