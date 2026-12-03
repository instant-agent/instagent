# Standalone upstream sync

Standalone shares personal-agent code with `instant-agent/Intercontext`. The last recorded upstream checkpoint is `522808a8e774ede4a73fba2e283932c0cb20e8ac`.

Review changes by responsibility before importing them. Keep personal features, their tests, and required build inputs together. Do not import hosted Network services, event operations, private materials, or deployment credentials. Use fictional fixtures and operator-supplied configuration.

Run the affected local checks before recording a new upstream checkpoint. Export only the reviewed, tracked tree from a clean `main` checkout.
