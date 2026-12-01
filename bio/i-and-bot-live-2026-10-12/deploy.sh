#!/bin/bash
# i.and.bot (Cloudflare Pages project yi-peng-bio, direct upload, production branch main): upload site/index.html.
# The live site is this one file (no Functions); site/ replaces the deployment as a whole.
set -e
D="$(cd "$(dirname "$0")" && pwd)"
cd /Users/YI/Desktop/claude/public/relink-onepager/.eval/relay
npx wrangler pages deploy "$D/site" --project-name yi-peng-bio --branch main --commit-dirty=true
