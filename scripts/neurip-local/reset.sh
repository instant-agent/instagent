#!/bin/sh
# LOCAL ONLY. Wipes the local stack's state (.state/: relay objects, KV, D1). Stop the stack first; start.sh seeds again.
# The same as: scripts/neurip-local/start.sh --reset
set -e
here=$(cd "$(dirname "$0")" && pwd)
port=${PORT:-8797}
if curl -s -o /dev/null "http://127.0.0.1:$port/favicon.ico"; then echo "reset.sh: the stack still answers on $port; stop it first" >&2; exit 1; fi
rm -rf "$here/.state"
echo "reset.sh: local state wiped; run scripts/neurip-local/start.sh to start and seed again"
