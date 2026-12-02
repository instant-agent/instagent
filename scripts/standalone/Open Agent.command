#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
profile="$root/.artifacts/standalone/owner-browser"
mkdir -p "$profile"
chmod 700 "$profile"
exec open -na "Google Chrome" --args "--user-data-dir=$profile" "http://localhost:${PORT:-8884}/"
