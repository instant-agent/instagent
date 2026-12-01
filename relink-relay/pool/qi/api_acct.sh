#!/usr/bin/env bash
# The PDF round of a second account (11-27): qi/api_pdf.mjs with ACCT set, on its own list (qi/pdf_todo_<acct>.json) and
# its own done file. Text is taken out by the first account's loop (qi/api.sh runs pdftext over the shared PDF folder;
# two pdftext runs at once would race on the same files), or by `qi_enrich.py pdftext` once the rounds are over.
# Same stops as api.sh: 429 / 403 / challenge → cool down 1 h → 2 h → 4 h; other failures retried 5 times.
# Usage: nohup caffeinate -i bash qi/api_acct.sh b >> openreview/api_round_b.log 2>&1 &
set -u
cd "$(dirname "$0")/.."
A=${1:?account letter, e.g. b}
PY=qi/.venv/bin/python
cool=3600
fails=0
while true; do
  (echo "globalThis.ACCT = \"$A\";"; cat qi/api_pdf.mjs) | ego-browser nodejs; code=$?
  left=$($PY -c "import json,os,sys;a=sys.argv[1];t=json.load(open(f'qi/pdf_todo_{a}.json'));f=f'openreview/pdf_done_{a}.json';d=json.load(open(f)) if os.path.exists(f) else {};print(sum(1 for x in t if x['pid'] not in d))" "$A")
  echo "{\"t\": \"$(date '+%F %T')\", \"acct\": \"$A\", \"batch_exit\": $code, \"todo_left\": $left}"
  if [ $code -eq 3 ]; then echo "{\"cooldown_s\": $cool}"; sleep $cool; cool=$(( cool < 14400 ? cool * 2 : 14400 )); continue; fi
  if [ $code -ne 0 ]; then
    fails=$(( fails + 1 ))
    [ $fails -ge 5 ] && { echo "{\"error\": \"api_pdf.mjs ($A) failed 5 times in a row (exit $code)\"}"; exit $code; }
    sleep 300; continue
  fi
  cool=3600; fails=0
  [ "$left" = 0 ] && break
done
echo "{\"api_round\": \"account $A all done\"}"
