#!/usr/bin/env python3
"""Text of the first two pages of an OpenReview PDF the browser saved (emails/orpdf/<pid>.pdf) → emails/txt/<pid>.txt
(the same place the arXiv round keeps its text, so `python3 emails.py match` matches these papers too); the PDF is deleted afterwards."""
import io, os, sys
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pid = sys.argv[1]
src = os.path.join(H, "emails/orpdf", pid + ".pdf")
t = ""
try:
    import pypdf
except ImportError:
    sys.exit("pypdf is not installed for " + sys.executable)   # no txt is written, the paper is tried again next run
try:
    R = pypdf.PdfReader(src)
    t = "\n".join((R.pages[k].extract_text() or "") for k in range(min(2, len(R.pages))))
except Exception as e:
    t = f"__error__ {e}"
open(os.path.join(H, "emails/txt", pid + ".txt"), "w", encoding="utf-8", errors="replace").write(t)
if os.path.exists(src): os.remove(src)
print(len(t))
