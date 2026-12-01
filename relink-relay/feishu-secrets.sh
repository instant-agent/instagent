#!/bin/bash
# Put a Feishu app's credentials into the relay without printing them.
# Fill ~/.config/relink/feishu-new.env (FEISHU_APP_SECRET= / FEISHU_ENCRYPT_KEY= / FEISHU_VERIFY_TOKEN=),
# then run this. Each value is stored with `wrangler secret put` and the file is deleted afterwards.
# usage: feishu-secrets.sh [app_id] [app_name]   (leave both out when they are already set)
set -euo pipefail
APP_ID=${1:-}
APP_NAME=${2:-}
FILE=${FILE:-$HOME/.config/relink/feishu-new.env}
DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$DIR/.." && pwd)
RELAY=${RELAY:-$DIR/live}
WRANGLER=${WRANGLER:-$ROOT/bio/worker/node_modules/.bin/wrangler}
[ -x "$WRANGLER" ] || { echo "Run npm ci --prefix bio/worker --ignore-scripts first" >&2; exit 1; }
[ -f "$RELAY/wrangler.toml" ] || { echo "Relay config not found" >&2; exit 1; }
export CLOUDFLARE_ACCOUNT_ID=${CLOUDFLARE_ACCOUNT_ID:-9703892dd87aa43afd6c5ee96cf21c44}
[ "$CLOUDFLARE_ACCOUNT_ID" = "9703892dd87aa43afd6c5ee96cf21c44" ] || { echo "Unexpected Cloudflare account" >&2; exit 1; }
cd "$RELAY"

put() { "$WRANGLER" secret put "$1" 2>/dev/null >/dev/null && echo "  $1 set"; }

if [ -n "$APP_ID" ]; then printf %s "$APP_ID" | put FEISHU_APP_ID; fi
if [ -n "$APP_NAME" ]; then printf %s "$APP_NAME" | put FEISHU_APP_NAME; fi

[ -f "$FILE" ] || { echo "no $FILE"; exit 1; }
ok=1
for name in FEISHU_APP_SECRET FEISHU_ENCRYPT_KEY FEISHU_VERIFY_TOKEN; do
  v=$(grep -E "^$name=" "$FILE" | head -1 | cut -d= -f2- | tr -d '[:space:]')
  if [[ ${#v} -lt 16 || ${#v} -gt 64 || "$v" == cli_* ]]; then
    echo "  $name: ${#v} chars, doesn't look right; not set"; ok=0; continue
  fi
  printf %s "$v" | put "$name"
  v=""
done
[ $ok = 1 ] || { echo "fix the lines above in $FILE and rerun"; exit 1; }
rm -f "$FILE" && echo "  $FILE deleted"

# the cached tenant token belongs to the previous app
"$WRANGLER" kv key delete feishu:tat --binding RL --remote >/dev/null 2>&1 && echo "  cached feishu:tat cleared" || true
echo "done"
