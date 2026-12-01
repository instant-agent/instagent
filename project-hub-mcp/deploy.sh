#!/bin/bash
# Hand deploy (this worker is not in CI's targets.json).
set -e
cd "$(dirname "$0")"
npx wrangler deploy "$@"
