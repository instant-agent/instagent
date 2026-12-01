#!/usr/bin/env bash
# OpenReview final PDFs through the API route (11-27), the outer loop of qi/api_pdf.mjs; replaces qi/or.sh for PDFs.
# Each run reads up to the number in qi/api_pdf.limit (default 100, ≈ 50 min at 120 / hour), then the PDFs' text is taken
# out (qi_enrich.py pdftext; the PDF is deleted). A stop on 429 / 403 / a challenge cools down 1 h → 2 h → 4 h and
# retries; nothing is worked around. Any other failure of the browser script is retried after 5 min, 5 times at most.
# Matching and build need the handoff files (emails/, api/d1_core.sqlite, progress/); when they are here, run
#   qi/.venv/bin/python qi_enrich.py match,build
# Usage: nohup caffeinate -i bash qi/api.sh >> openreview/api_round.log 2>&1 &
set -u
cd "$(dirname "$0")/.."
PY=qi/.venv/bin/python
cool=3600
fails=0
while true; do
  ego-browser nodejs < qi/api_pdf.mjs; code=$?
  $PY qi_enrich.py pdftext
  left=$($PY -c "import json,os;t=json.load(open('qi/pdf_todo.json'));d=json.load(open('openreview/pdf_done.json')) if os.path.exists('openreview/pdf_done.json') else {};print(sum(1 for x in t if x['pid'] not in d))")
  echo "{\"t\": \"$(date '+%F %T')\", \"batch_exit\": $code, \"todo_left\": $left}"
  if [ $code -eq 3 ]; then echo "{\"cooldown_s\": $cool}"; sleep $cool; cool=$(( cool < 14400 ? cool * 2 : 14400 )); continue; fi
  if [ $code -ne 0 ]; then
    fails=$(( fails + 1 ))
    [ $fails -ge 5 ] && { echo "{\"error\": \"api_pdf.mjs failed 5 times in a row (exit $code)\"}"; exit $code; }
    sleep 300; continue
  fi
  cool=3600; fails=0
  [ "$left" = 0 ] && break
done
echo '{"api_round": "all done"}'
