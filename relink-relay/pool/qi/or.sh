#!/usr/bin/env bash
# OpenReview round (qi, 11-23): final PDFs (emails); MODES="pdf profiles" adds author profiles (11-24 split: profiles are the previous owner's). One mode at a time, one
# browser profile. A stop on a challenge / throttling cools down 1 h → 2 h → 4 h (then 4 h) and retries; never solves one.
# After every PDF batch: text out, match, build. Usage: bash qi/or.sh   (log: openreview/or_round.log)
set -u
cd "$(dirname "$0")/.."
PY=qi/.venv/bin/python
cool=3600
for mode in ${MODES:-pdf}; do
  while true; do
    [ "$mode" = pdf ] && $PY qi_enrich.py pdftodo
    LIMIT=${LIMIT:-200} node qi/or.mjs "$mode"; code=$?
    [ "$mode" = pdf ] && $PY qi_enrich.py pdftext,match
    $PY qi_enrich.py build > /dev/null
    if [ $code -eq 3 ]; then echo "{\"cooldown_s\": $cool, \"mode\": \"$mode\"}"; sleep $cool; cool=$(( cool < 14400 ? cool * 2 : 14400 )); continue; fi
    [ $code -ne 0 ] && { echo "{\"error\": \"or.mjs exit $code\", \"mode\": \"$mode\"}"; exit $code; }
    cool=3600
    # a run that finished under LIMIT means nothing is left for this mode
    left=$($PY -c "import json,sys;m=sys.argv[1];t=json.load(open('qi/pdf_todo.json' if m=='pdf' else 'openreview/todo.json'));d=json.load(open('openreview/pdf_done.json' if m=='pdf' else 'openreview/papers_done.json'));print(sum(1 for x in t if x['pid'] not in d))" "$mode" 2>/dev/null || echo 1)
    [ "$left" = 0 ] && break
  done
done
echo '{"or_round": "all done"}'
