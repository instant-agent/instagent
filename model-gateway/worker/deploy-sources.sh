#!/usr/bin/env bash
# Push updated model-gateway/sources/*.md to production in one go:
#   1. ingest.mjs       — embed chunks, upsert to Vectorize (bio-chunks-qwen),
#                          regenerate src/file-texts.ts (keyword-RAG fallback)
#   2. wrangler deploy  — push bio-proxy worker so the keyword-RAG path
#                          serves the new file-texts.ts
#
# Usage (run from anywhere):
#   ./deploy-sources.sh             # full: ingest + deploy
#   ./deploy-sources.sh --dry-run   # preview chunks only, no upload, no deploy
#
# Reuses the OAuth token from `wrangler login` — no env var needed.
# Note: this only updates the English source pipeline. For Chinese translation
# data (translation-zh.md → D1), run `node ingest-zh.mjs` separately.

set -euo pipefail

cd "$(dirname "$0")"

WRANGLER_CONFIG_MAC="$HOME/Library/Preferences/.wrangler/config/default.toml"
WRANGLER_CONFIG_LIN="$HOME/.config/.wrangler/config/default.toml"
if [[ -f "$WRANGLER_CONFIG_MAC" ]]; then
  WRANGLER_CONFIG="$WRANGLER_CONFIG_MAC"
elif [[ -f "$WRANGLER_CONFIG_LIN" ]]; then
  WRANGLER_CONFIG="$WRANGLER_CONFIG_LIN"
else
  echo "wrangler config not found — run 'wrangler login' first" >&2
  exit 1
fi

TOKEN=$(grep '^oauth_token' "$WRANGLER_CONFIG" | sed 's/oauth_token = //; s/"//g')
if [[ -z "$TOKEN" ]]; then
  echo "could not extract oauth_token from $WRANGLER_CONFIG" >&2
  exit 1
fi

if [[ "${1:-}" == "--dry-run" ]]; then
  CLOUDFLARE_API_TOKEN="$TOKEN" node ingest.mjs --dry-run
  echo
  echo "[dry-run] skipping wrangler deploy"
  exit 0
fi

echo "=== 1/2: ingest sources → Vectorize + regenerate file-texts.ts ==="
CLOUDFLARE_API_TOKEN="$TOKEN" node ingest.mjs

echo
echo "=== 2/2: deploy bio-proxy worker ==="
wrangler deploy

echo
echo "✓ done. Sources are live on api.and.bot."
