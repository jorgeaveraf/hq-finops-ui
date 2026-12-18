# Decisions

## Checkout review (2026-12-18)

The API deployment selects sandbox or production. Authorized reads can execute in the explorer while writes follow the documented separate boundary. Gateway owns permissions and executed-call activity.

This review uses the checked-out source and its cited contracts. A live deployment or enrolled runtime requires its own target readback. Existing dated entries retain their original status and provenance.

## Source evidence

- [README.md](../../README.md)
- [AGENTS.md](../../AGENTS.md)
- [package.json](../../package.json)
- [Dockerfile](../../Dockerfile)
- [src/tests/client-display-labels.test.ts](../../src/tests/client-display-labels.test.ts)
- [src/tests/connection-status.test.ts](../../src/tests/connection-status.test.ts)
- [.github/workflows/ci.yml](../../.github/workflows/ci.yml)
