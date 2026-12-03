# Contributing

Contributions are accepted under the MIT license. Sign off each commit with
`git commit -s` to certify the Developer Certificate of Origin (DCO). No
separate contributor license agreement (CLA) is required.

Use synthetic identities and material in examples and tests. Keep credentials,
private data, and local state out of Git and logs. Treat failed permission
lookups as unknown, not as approval. Reconcile uncertain outcomes before
retrying and test existing data when changing stored state.

Run focused tests for changed behavior and `npm run test:deployment` before
handoff. Use `npm run cloudflare:check` for a local build check. For channel or
storage changes, exercise a real local entry point with synthetic data and
substitutes for external models and message delivery.

First-party code, documentation, and scene templates are MIT licensed except
where a separate notice applies. Third-party dependencies and assets retain
their own licenses; see [Dependency licenses](DEPENDENCY-LICENSES.md).
The license does not grant permission to use the Intercontext, and.bot, or
neu.rip names or logos as your own project's branding.
