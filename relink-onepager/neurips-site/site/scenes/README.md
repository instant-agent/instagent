# Personal scenes

`engine.js`, `props.js` and `manifest.json` are distributed together as the scene system.
Keep them in sync when changing the scene design. The scene-page tests check that the relay's template and prop ids
(`relink-relay/live/context/scene-page.js`) match `manifest.json`.

- `visit.html`: a visitor's page on `<handle>.<root>/` (worker.js `scenePage`), the scene, name and role, and the
  dialog about this one person (`/api/visit`).
- `intro.js`: the owner's act 1 on their own address (worker.js `ownerIntro`): their scene draws in, then their home.

`build.mjs` copies this folder as it is (it only minifies the top-level pages).
