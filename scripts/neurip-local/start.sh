#!/bin/sh
# LOCAL ONLY. Starts the local neu.rip stack in one process: the site (site.local.toml, on PORT) and the relay
# (relay.local.toml, reached through the site's RELAY/STAGING bindings), with all state under .state/, then seeds the
# fictional fixture once the site answers (a seeded state is left as it is). --reset wipes .state/ first.
# Usage: scripts/neurip-local/start.sh [--reset]      PORT (8797) and INSPECTOR_PORT (9297) may be set.
set -e
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
port=${PORT:-8797}
case "$port" in 8791|8793) echo "start.sh: port $port is taken by the other neu.rip previews" >&2; exit 1;; esac
wrangler=${WRANGLER:-"$root/bio/worker/node_modules/.bin/wrangler"}
if [ "$1" = "--reset" ]; then rm -rf "$here/.state"; echo "start.sh: local state wiped"; fi
(node "$here/seed.mjs" "http://127.0.0.1:$port" || echo "start.sh: seed failed" >&2) &
cd "$root"
exec "$wrangler" dev -c "$here/site.local.toml" -c "$here/relay.local.toml" --local --ip 127.0.0.1 --port "$port" \
  --inspector-port "${INSPECTOR_PORT:-9297}" --persist-to "$here/.state" --show-interactive-dev-session=false
