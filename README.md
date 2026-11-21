# Afterword

Find where you keep correcting your AI, and get the instructions that stop it. Runs entirely in your browser.

Work in progress. See [docs/PLAN.md](docs/PLAN.md) for milestones and status.

## Develop

```bash
corepack enable
pnpm install
pnpm test           # unit tests, network blocked
pnpm test:browser   # browser tests (Chromium), including the 300 MB worker parse
```

Real exports go in `private/`, which git ignores. Fixtures in `fixtures/` are synthetic.

MIT licensed.
