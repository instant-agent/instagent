# Join

Join prepares a personal Agent draft from text, uploads, and links submitted by its owner. Link jobs run through the reading queue. The Standalone launcher runs `scripts/standalone/reader.mjs` to drive that queue. Public links use the local guarded fetch service; access to nonpublic material requires the owner's explicit authorization. Review the draft before confirming materials or publishing a page.

See the [Standalone guide](../scripts/standalone/README.md) for setup. Run `npm --prefix andbot-join run test:workerd` from the repository root for the local Worker tests.
