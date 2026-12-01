# Social mode: parties

`parties.sample.json` is a placeholder so the pipeline runs. Put the real list in
`parties.json` (same shape, not committed) and the experiment picks it up.

Each entry:

```json
{ "id": "p42", "name": "…", "city": "atlanta|sydney|paris", "night": "2026-12-08", "host": "…", "vibe": "one line", "tags": ["drinks", "music"] }
```

Run:

```
ADMIN_KEY=… node scripts/experiment.mjs <poolDir> --base http://127.0.0.1:8800 --mode social --seed 23 --reset --assume-control
```

`--city atlanta|sydney|paris` fixes everyone in one city; otherwise cities are drawn
with the weights in `scripts/social.mjs`.
