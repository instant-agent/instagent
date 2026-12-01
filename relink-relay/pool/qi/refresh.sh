#!/usr/bin/env bash
# Hourly: rebuild the progress tables from the local files and replace them in D1 (no email addresses go up).
# Usage: bash qi/refresh.sh   (log: progress/refresh.log)
cd "$(dirname "$0")/.."
while true; do
  qi/.venv/bin/python qi_enrich.py build,d1 2>&1 | grep -E '"with_email"|authors_with_verified|^d1:' | tr '\n' ' '; echo " $(date '+%F %T')"
  sleep 3600
done
