#!/bin/bash
# Secrets for the test environment (relink-relay-staging + andbot-join-staging). Nothing to fill in: the channel
# credentials (Feishu, Loop, WeChat, OpenRouter) are lent by production at run time (POST /testenv/keys), so this only
# makes the keys the two environments share and the test environment's own, and prints none of them.
#   TESTENV_CODE  the entry code people type (test:<code>, aie.and.bot/t/<code>); kept in ~/.config/relink/testenv_code
#   TESTENV_KEY   production <-> test environment only (lending credentials); never leaves Cloudflare
#   OPS_KEY, JOIN_CLAIM_KEY / CLAIM_KEY  the test environment's own
# Safe to run again: the code and the ops key are reused, the other keys are made anew.
set -euo pipefail
DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$DIR/.." && pwd)
CONF=$HOME/.config/relink
WRANGLER=${WRANGLER:-$ROOT/relink/node_modules/.bin/wrangler}
[ -x "$WRANGLER" ] || { echo "wrangler not found at $WRANGLER" >&2; exit 1; }
export CLOUDFLARE_ACCOUNT_ID=9703892dd87aa43afd6c5ee96cf21c44
put() { printf %s "$2" | arch -arm64 "$WRANGLER" secret put "$1" --name "$3" >/dev/null 2>&1 && echo "  $3: $1 set" || echo "  $3: $1 FAILED"; }
rnd() { openssl rand -hex "$1"; }

if [ ! -s "$CONF/testenv_code" ]; then (umask 077; printf 'T%s' "$(openssl rand -hex 4 | tr a-f A-F)" > "$CONF/testenv_code"); fi
CODE=$(cat "$CONF/testenv_code")
for w in relink-relay-staging relink-relay andbot-aie; do put TESTENV_CODE "$CODE" "$w"; done

KEY=$(rnd 32)
put TESTENV_KEY "$KEY" relink-relay; put TESTENV_KEY "$KEY" relink-relay-staging; KEY=""

if [ ! -s "$CONF/ops_key_staging" ]; then (umask 077; rnd 24 > "$CONF/ops_key_staging"); fi
OPS=$(cat "$CONF/ops_key_staging"); CLAIM=$(rnd 24)
put OPS_KEY "$OPS" relink-relay-staging; put OPS_KEY "$OPS" andbot-join-staging
put JOIN_CLAIM_KEY "$CLAIM" relink-relay-staging; put CLAIM_KEY "$CLAIM" andbot-join-staging
OPS=""; CLAIM=""
echo "test link: https://aie.and.bot/t/$CODE   (in any chat: test:$CODE, and 退出测试 to leave)"
