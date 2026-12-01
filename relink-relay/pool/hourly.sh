#!/bin/bash
# The one hourly refresh for NeurIPS author contacts (11-24: replaces progress_table.py --d1 + export_qi.py --d1, which
# overwrote qi's table layout every hour). Order: new homepages → match all PDF text → mailing list merge → per-person
# progress (my CSVs, as qi_enrich's base) → qi_enrich build (author-id keyed contacts, GitHub/X by address, institution
# cleaned, verified/likely accounts) → only the changed rows to D1 → local files for qi.  No step sends an e-mail address
# to D1 (qi_enrich d1 refuses any row that has one).
set -u
cd "$(dirname "$0")"
export SSL_CERT_FILE=/etc/ssl/cert.pem
S=/private/tmp/claude-502/-Users-YI-Desktop-claude-public-Intercontext/69e5aa80-5748-4bb3-8456-e33db3511d39/scratchpad
python3 openreview/hp_read.py 2>&1 | tail -1
python3 emails.py match 2>&1 | tail -1
if [ -f emails_merge.py ]; then python3 emails_merge.py 2>&1 | tail -1; else python3 "$S/count3.py" 2>&1 | tail -1; fi
python3 progress_table.py 2>&1 | tail -1
cp ~/Desktop/"NeurIPS 2026"/处理进度-作者-1123.csv progress/progress_author.csv
cp ~/Desktop/"NeurIPS 2026"/处理进度-CV-1123.csv progress/progress_cv.csv
python3 qi_enrich.py build 2>&1 | tail -1
python3 qi_enrich.py d1 2>&1 | tail -1
python3 export_qi.py 2>&1 | tail -1          # local files only (no --d1)
python3 -c "import json;r=json.load(open('progress/report.json'));print('with_email',r['with_email'],'| verified social',r['authors_with_verified_social'],'| or_profiles',r['or_profiles'],'| next',r['next_step'])"
