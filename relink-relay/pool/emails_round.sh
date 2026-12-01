#!/bin/bash
# one enrichment round: new arXiv versions -> PDFs -> LaTeX sources -> match. Resumable; stops itself at first throttle.
cd "$(dirname "$0")"
export SSL_CERT_FILE=/etc/ssl/cert.pem
RETRY=1 python3 emails.py arxiv,pdf,src,match,stats > emails/round.log 2>&1
