#!/bin/bash
# and.bot relay signatures: verify RFC 9421 signatures on /ask, report them in x-andbot-relay (code only; bindings and secrets untouched).
set -e
D="$(cd "$(dirname "$0")" && pwd)"
T=$(grep -E '^oauth_token' ~/Library/Preferences/.wrangler/config/default.toml | sed 's/.*= *"\(.*\)"/\1/')
A=$(cd /Users/YI/Desktop/claude/public/relink-onepager/.eval/relay && npx wrangler whoami 2>/dev/null | grep -oE '[0-9a-f]{32}' | head -1)
curl -s -X PUT -H "Authorization: Bearer $T" "https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/bio-proxy/content" \
  -F 'metadata={"main_module":"index.js"};type=application/json' \
  -F "index.js=@$D/index.after.js;filename=index.js;type=application/javascript+module" | python3 -c "import json,sys;d=json.load(sys.stdin);print('bio-proxy updated' if d.get('success') else d.get('errors'))"
