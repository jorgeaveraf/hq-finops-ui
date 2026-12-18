# Architecture

## Checkout review (2026-12-18)

HQ FinOps UI is a React/Vite/TypeScript frontend. A separate FinOps API owns its server boundary and calls QBO Gateway. The explorer uses company-scoped permitted OpenAPI operations.

- package.json declares hq-finops-ui, 0.0.0.

The inspected checkout separates `.github`, `local`, `public`, `src`.

## Source evidence

- [README.md](../../README.md)
- [AGENTS.md](../../AGENTS.md)
- [package.json](../../package.json)
- [Dockerfile](../../Dockerfile)
- [src/tests/client-display-labels.test.ts](../../src/tests/client-display-labels.test.ts)
- [src/tests/connection-status.test.ts](../../src/tests/connection-status.test.ts)
- [.github/workflows/ci.yml](../../.github/workflows/ci.yml)
