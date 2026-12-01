#!/bin/bash
# card-render 10-16: cards(id, scale) — 2x for the web chat, 3x for iMessage (code only; bindings untouched).
set -e
D="$(cd "$(dirname "$0")" && pwd)"
A=$(cd /Users/YI/Desktop/claude/public/relink-onepager/.eval/relay && npx wrangler whoami 2>/dev/null | grep -oE '[0-9a-f]{32}' | head -1)
T=$(grep -E '^oauth_token' ~/Library/Preferences/.wrangler/config/default.toml | sed 's/.*= *"\(.*\)"/\1/')
curl -s -X PUT -H "Authorization: Bearer $T" "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/card-render/content" \
  -F 'metadata={"main_module":"index.js"};type=application/json' \
  -F "index.js=@$D/index.after.js;filename=index.js;type=application/javascript+module" | python3 -c "import json,sys;d=json.load(sys.stdin);print('card-render updated' if d.get('success') else d.get('errors'))"
