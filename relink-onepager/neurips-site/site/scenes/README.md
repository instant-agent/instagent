# Personal scenes

`engine.js`, `props.js` and `manifest.json` are copied byte for byte from the design folder
`~/Desktop/NeurIPS 2026/个人首页/` (scene system v4, 11-30). Change them there and copy them again; never edit
them here. `tests/deployment/scene-page.test.mjs` checks that the relay's template and prop ids
(`relink-relay/live/context/scene-page.js`) match `manifest.json`.

- `visit.html`: a visitor's page on `<handle>.<root>/` (worker.js `scenePage`), the scene, name and role, and the
  dialog about this one person (`/api/visit`).
- `intro.js`: the owner's act 1 on their own address (worker.js `ownerIntro`): their scene draws in, then their home.

`build.mjs` copies this folder as it is (it only minifies the top-level pages).
