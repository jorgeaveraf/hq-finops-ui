# Conventions

## Checkout review (2026-12-18)

Keep managed API keys in the in-memory request-header flow. Preserve company/environment selection and permission-filtered explorer operations. Use the package lint and test conventions.

Portable CES content is limited to the root routing instructions, `.ces/repository.json` and the six knowledge domains. `.ces/private/` is locally excluded by CES. Global model configuration and machine registry remain in the user CES home.

## Source evidence

- [README.md](../../README.md)
- [AGENTS.md](../../AGENTS.md)
- [package.json](../../package.json)
- [Dockerfile](../../Dockerfile)
- [src/tests/client-display-labels.test.ts](../../src/tests/client-display-labels.test.ts)
- [src/tests/connection-status.test.ts](../../src/tests/connection-status.test.ts)
- [.github/workflows/ci.yml](../../.github/workflows/ci.yml)
