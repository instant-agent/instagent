#!/bin/sh
# LOCAL ONLY. The neu.rip site on localhost against a REAL backend (live.toml, live-entry.mjs). Actions on the page are
# real. BACKEND=test (the default: what www.neu.rip uses, its data through the real site; no Cloudflare login, no
# secret) or BACKEND=prod (relink-relay, directly). prod, and test with TESTENV_CODE in scripts/neurip-local/.dev.vars,
# read the real public context library (live.remote.toml) and need a wrangler login with access to the project account.
# Usage: [BACKEND=test|prod] [HOST=yusen.neu.rip] scripts/neurip-local/start-live.sh      PORT (8799) and
# INSPECTOR_PORT (9299) may be set; HOST is the address this page stands in for (www.neu.rip by default).
set -e
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
port=${PORT:-8799}
backend=${BACKEND:-test}
case "$backend" in test|prod) ;; *) echo "start-live.sh: BACKEND is test or prod" >&2; exit 1;; esac
case "$port" in 8791|8793|8797) echo "start-live.sh: port $port is used by the other neu.rip previews" >&2; exit 1;; esac
wrangler=${WRANGLER:-"$root/bio/worker/node_modules/.bin/wrangler"}
[ -x "$wrangler" ] || { echo "start-live.sh: wrangler not found; run: npm ci --prefix bio/worker" >&2; exit 1; }
config="$here/live.toml"
if [ "$backend" = prod ] || grep -qs '^TESTENV_CODE=..*' "$here/.dev.vars"; then
  config="$here/live.remote.toml"
  export CLOUDFLARE_ACCOUNT_ID=${CLOUDFLARE_ACCOUNT_ID:-9703892dd87aa43afd6c5ee96cf21c44}
fi
echo "start-live.sh: http://127.0.0.1:$port -> the $backend backend, as ${HOST:-www.neu.rip} ($(basename "$config"))"
cd "$root"
exec "$wrangler" dev -c "$config" --ip 127.0.0.1 --port "$port" --inspector-port "${INSPECTOR_PORT:-9299}" \
  --persist-to "$here/.state-live" --var "LOCAL_HOST:${HOST:-www.neu.rip}" --var "BACKEND:$backend" --show-interactive-dev-session=false
