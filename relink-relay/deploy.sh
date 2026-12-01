#!/usr/bin/env bash
# Deploy the current production bundle using the repository's locked Wrangler.
# No OAuth-file parsing, resource creation, or implicit secret updates.
set -euo pipefail
DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd "$DIR/.." && pwd)
WRANGLER="$ROOT/bio/worker/node_modules/.bin/wrangler"
if [[ ! -x "$WRANGLER" ]]; then
  echo "Install the pinned tool first: npm ci --prefix bio/worker --ignore-scripts" >&2
  exit 1
fi
export CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-9703892dd87aa43afd6c5ee96cf21c44}"
if [[ "$CLOUDFLARE_ACCOUNT_ID" != "9703892dd87aa43afd6c5ee96cf21c44" ]]; then
  echo "Refusing to deploy relink-relay into an unexpected Cloudflare account." >&2
  exit 1
fi
exec "$WRANGLER" deploy --config "$DIR/live/wrangler.toml" "$@"
