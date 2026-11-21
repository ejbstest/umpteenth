# Gemini (beta)

**Source:** Google Takeout → My Activity → Gemini Apps. Set the activity format to **JSON** ("Multiple formats" on the My Activity row). HTML is the default and is not read yet.
**Status:** field names are official ([My Activity schema](https://developers.google.com/data-portability/schema-reference/my_activity): `header`, `title`, `time`, `products`). What each field holds for Gemini is unverified.

- Records whose `products` or `header` mention Gemini are read. Other Google products in the same file are left out, with a note.
- TODO(VERIFY): the prompt is read from `title` after removing a leading "Prompted ".
- TODO(VERIFY): where responses live. They are not read yet, so Gemini conversations show your prompts only.
- Takeout does not group activity into conversations. Prompts less than 30 minutes apart are grouped.
