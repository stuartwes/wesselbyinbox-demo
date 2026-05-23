# AGENTS.md

## Cursor Cloud specific instructions

This is a single TypeScript/Node.js package (not a monorepo). All code lives on the `cursor/inbox-wesselby-agent-e89a` branch; the `main` branch has only a bare README.

### Key commands

| Task | Command |
|------|---------|
| Install deps | `npm install` |
| Build | `npm run build` |
| Test | `npm test` |
| Build + Test | `npm run check` |

### Gotchas

- The project uses ESM (`"type": "module"` in `package.json`) with TypeScript's `NodeNext` module resolution. Import paths in source code use `.js` extensions.
- `tsx` is used as the test runner (`tsx --test`). Do **not** use `npx tsx -e` with top-level `await` — it fails because `-e` transpiles to CJS. Write a `.ts` file and run it with `npx tsx <file>` instead.
- No linter is configured (no ESLint, Biome, etc.) — `npm run build` (`tsc`) is the closest thing to a lint step since `strict` mode is enabled.
- Tests are self-contained and require no network access or credentials. The `InMemoryInboxConnector` is the right connector for dev/test workflows.
- The Gmail connector (`GmailInboxConnector`) requires Google OAuth credentials via `.env`. These are **not** needed for development or testing — only for production use with a real Gmail mailbox.
- No database, Docker, or external services are required.
