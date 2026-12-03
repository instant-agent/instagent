# Personal scenes

The personal scene engine renders a page, a card and a thumbnail from one person’s scene.
When changing templates or props in `manifest.json`, keep the Relay’s model-facing subset in
`relink-relay/live/context/scene-manifest.js` in sync. The scene deployment tests check both manifests.

- `visit.html`: a visitor's page on `<handle>.<root>/` (worker.js `scenePage`), the scene, name and role, and the
  dialog about this one person (`/api/visit`).
- `intro.js`: the owner's act 1 on their own address (worker.js `ownerIntro`): their scene draws in, then their home.

`build.mjs` copies this folder as it is (it only minifies the top-level pages).
