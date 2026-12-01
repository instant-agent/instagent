#!/bin/bash
# The local reader on a schedule (11-05): a copy of the scripts in ~/.local/share/andbot-reader (so a checkout in the
# middle of other work never changes what runs), and two LaunchAgents:
#   bot.and.reader-backfill  every minute (11-06): backfill.mjs (the queue's LinkedIn and what the cloud handed over,
#                            then the misses log; MAX 5 pages a run, LinkedIn 3), when Tabbit is open
#   bot.and.reader-health    every 30 min: reader-health.mjs --notify (a notification only when something is wrong)
# Logs: ~/Library/Logs/andbot-reader-*.log. Again after a change to the scripts: ./install-schedule.sh
# Off: launchctl unload ~/Library/LaunchAgents/bot.and.reader-{backfill,health}.plist
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DEST="$HOME/.local/share/andbot-reader"
NODE="$(command -v node)"
mkdir -p "$DEST/reader-local" "$HOME/Library/Logs"
cp "$HERE/../extract.js" "$HERE/../sites.js" "$DEST/"
cp "$HERE/backfill.mjs" "$HERE/reader-health.mjs" "$DEST/reader-local/"
echo '{"type":"module"}' > "$DEST/package.json"

agent() { # label, interval, script, args, env
  local plist="$HOME/Library/LaunchAgents/$1.plist"
  cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$1</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$DEST/reader-local/$3</string>$4</array>
  <key>WorkingDirectory</key><string>$DEST/reader-local</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin</string>$5</dict>
  <key>StartInterval</key><integer>$2</integer>
  <key>RunAtLoad</key><false/>
  <key>StandardOutPath</key><string>$HOME/Library/Logs/$1.log</string>
  <key>StandardErrorPath</key><string>$HOME/Library/Logs/$1.log</string>
</dict></plist>
EOF
  launchctl unload "$plist" 2>/dev/null || true
  launchctl load "$plist"
  echo "loaded $1 (every $2 s)"
}
agent bot.and.reader-backfill 60 backfill.mjs "" "<key>MAX</key><string>5</string>"
agent bot.and.reader-health 1800 reader-health.mjs "<string>--notify</string>" ""
