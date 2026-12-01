#!/bin/bash
# Secrets for the harness version (relink-relay-harness, 11-03), beside the test environment. Nothing to fill in, and
# nothing is printed.
#   TESTENV_CODE   the test environment's entry code, reused (its web chat takes x-testenv like the test environment's)
#   OPS_KEY        the harness's own admin key, kept in ~/.config/relink/ops_key_harness
#   JOIN_CLAIM_KEY the key for andbot-join-staging. A secret can't be read back, so one new value is set on all three
#                  at once: relink-relay-staging, andbot-join-staging and relink-relay-harness. Join calls from the test
#                  environment may fail for the few seconds this takes.
set -euo pipefail
DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$DIR/../.." && pwd)
CONF=$HOME/.config/relink
WRANGLER=${WRANGLER:-/Users/YI/Desktop/claude/public/relink/node_modules/.bin/wrangler}
[ -x "$WRANGLER" ] || { echo "wrangler not found at $WRANGLER" >&2; exit 1; }
export CLOUDFLARE_ACCOUNT_ID=9703892dd87aa43afd6c5ee96cf21c44
put() { printf %s "$2" | arch -arm64 "$WRANGLER" secret put "$1" --name "$3" >/dev/null 2>&1 && echo "  $3: $1 set" || echo "  $3: $1 FAILED"; }

[ -s "$CONF/testenv_code" ] || { echo "no $CONF/testenv_code: run staging-secrets.sh first" >&2; exit 1; }
put TESTENV_CODE "$(cat "$CONF/testenv_code")" relink-relay-harness

if [ ! -s "$CONF/ops_key_harness" ]; then (umask 077; openssl rand -hex 24 > "$CONF/ops_key_harness"); fi
put OPS_KEY "$(cat "$CONF/ops_key_harness")" relink-relay-harness

CLAIM=$(openssl rand -hex 24)
put JOIN_CLAIM_KEY "$CLAIM" relink-relay-harness
put JOIN_CLAIM_KEY "$CLAIM" relink-relay-staging
put CLAIM_KEY "$CLAIM" andbot-join-staging
CLAIM=""
echo "harness: https://relink-relay-harness.luckily-app.workers.dev (web chat with the header x-testenv: the test code)"
