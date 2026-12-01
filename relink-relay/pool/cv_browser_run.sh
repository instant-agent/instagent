#!/bin/bash
# Loop cv_browser_read.mjs batches until nothing is left or a block was hit (prebuilt/browser/STOP).
cd "$(dirname "$0")"
while true; do
  [ -f prebuilt/browser/STOP ] && { echo "STOPPED: $(cat prebuilt/browser/STOP)"; break; }
  left=$(python3 cv_browser_todo.py | awk '{print $3}')
  [ "$left" = "0" ] && { echo "all read"; break; }
  ego-browser nodejs < cv_browser_read.mjs || { echo "batch failed"; sleep 120; }
done
