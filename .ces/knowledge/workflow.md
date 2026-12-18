# Workflow

## Checkout review (2026-12-18)

Use npm run dev, build, lint and test. For integration changes use the documented local QBO sandbox stack and relevant Docker smoke target. Validate selected and unselected company states and permission denial.

Declared validation entry points are listed below. Run the subset required by the change and its dependencies.

- `package.json` provides `build` via `tsc -b && vite build`.
- `package.json` provides `lint` via `eslint .`.
- `package.json` provides `test` via `vitest run`.
- `package.json` provides `test:docker` via `node local/run-docker-smoke.mjs`.
- `package.json` provides `test:watch` via `vitest`.

Focused regression entry points include `src/tests/client-display-labels.test.ts`, `src/tests/connection-status.test.ts`.

For CES maintenance, inspect `ces activation . --json`, read the relevant domain, update verified durable facts, run `git diff --check` and confirm scoped Git publication. Machine activation is registered independently for each checkout.

## Source evidence

- [README.md](../../README.md)
- [AGENTS.md](../../AGENTS.md)
- [package.json](../../package.json)
- [Dockerfile](../../Dockerfile)
- [src/tests/client-display-labels.test.ts](../../src/tests/client-display-labels.test.ts)
- [src/tests/connection-status.test.ts](../../src/tests/connection-status.test.ts)
- [.github/workflows/ci.yml](../../.github/workflows/ci.yml)
