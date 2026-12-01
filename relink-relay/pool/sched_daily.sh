#!/bin/bash
# Daily check of the official NeurIPS 2026 schedule (launchd: com.instagent.neurips-sched, 09:00 local).
# Installed copy runs from ~/Library/Application Support/instagent/neurips-sched (macOS blocks a launchd job from
# Desktop); pool/sched and ~/Desktop/NeurIPS 2026/NeurIPS日程更新 are links into it.
# 1) neurips_sched.py: every venue's calendar + each session page -> sched/sched-*.json and a diff against the last one
# 2) the official orals/posters JSON: kept as np26/np26-MMDD.json only when it changed (copy into pool/atl to rebuild)
# 3) 社交影响力节点: QRS 聚合页刷新(urllib,非 curl)-> 重建 xlsx/HTML -> 部署 instagent.network/nodes (11-24 起)
#    -> search.neu.rip 粉丝表 social 重建 (11-26 起)。
#    整条流水线在 ~/Desktop 上,launchd 默认被 macOS TCC 挡住(Operation not permitted);给本任务的运行程序授予
#    「完全磁盘访问」后该段才生效,否则自动干净跳过。Luma 新活动 / X / 小红书 校验需手动补扫(登录+验证码)。
# The day's report goes to reports/<date>.md; a change also raises a notification.
export SSL_CERT_FILE=/etc/ssl/cert.pem
export PATH=/Library/Frameworks/Python.framework/Versions/3.8/bin:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin
D="$HOME/Library/Application Support/instagent/neurips-sched"
export SCHED_OUT="$D/sched"
POOL="$HOME/Desktop/claude/public/Intercontext/relink-relay/pool"
SHARE="$HOME/Desktop/claude/public/neurips-share"
cd "$D" || exit 1
DAY=$(date +%Y-%m-%d)
REP="$D/reports/$DAY.md"
{
  echo "# NeurIPS 2026 官方日程检查 $DAY $(date +%H:%M)"
  echo
  echo "## 日历和各场次页面（Sydney / Atlanta / Paris）"
  S_OUT=$(python3 neurips_sched.py 2>&1 | grep -v '^wrote ')
  echo "$S_OUT"
  echo
  echo "## Orals / posters JSON"
  TMP=$(mktemp)
  if curl -sf -m 120 -A 'Mozilla/5.0 (instagent public context; schedule check)' -o "$TMP" https://neurips.cc/static/virtual/data/neurips-2026-orals-posters.json; then
    LAST=$(ls -t np26/np26-*.json 2>/dev/null | head -1)
    if [ -n "$LAST" ] && cmp -s "$TMP" "$LAST"; then
      N_SAME=1
      echo "no change since $(basename "$LAST")"
      rm -f "$TMP"
    else
      NEW="np26/np26-$(date +%m%d).json"
      mv "$TMP" "$NEW"
      python3 neurips_sched.py --np26-diff "$LAST" "$NEW"
    fi
  else
    echo "download failed"
    rm -f "$TMP"
  fi
  echo
  # 11-29 (walk 6.10: the site said "updated 9d ago" while every daily check found nothing new): a check that finds no
  # change stamps the site's schedule as current (public context D1, source.fetched_at, which the Agenda/Papers header
  # shows); a change is still loaded by hand after review, so its time moves only then
  STAMP=""
  echo "$S_OUT" | grep -q "^no change since" && STAMP="'sched'"
  [ -n "$N_SAME" ] && STAMP="${STAMP:+$STAMP,}'np26'"
  if [ -n "$STAMP" ]; then
    NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    if ( cd /tmp && arch -arm64 npx wrangler@4 d1 execute instagent-neurips-public-context --remote --yes --command "update source set fetched_at = '$NOW' where id in ($STAMP)" 2>&1 | grep -q '"success": true' ); then
      echo "网站日程标记为最新：$STAMP @ $NOW"
    else
      echo "网站日程时间未能更新（wrangler）"
    fi
  fi
  echo
  echo "## 社交影响力节点（活动刷新 + 重建 + 部署）"
  if head -c1 "$POOL/infl_book.py" >/dev/null 2>&1; then
    ( cd "$POOL" \
      && python3 social_refresh.py 2>&1 \
      && echo "— 重建 —" \
      && SSL_CERT_FILE=/etc/ssl/cert.pem python3 infl_book.py infl/events 2>&1 | tail -1 \
      && SSL_CERT_FILE=/etc/ssl/cert.pem python3 infl_html.py 2>&1 | tail -1 )
    echo "— 部署 —"
    # 11-27: judged by its output, not the pipeline's exit (that is tail's): no "Version ID" = not deployed
    DEP=$( cd "$SHARE" && bash deploy.sh 2>&1 | tail -40 )
    echo "$DEP" | grep -E "Success|Version ID|Deployed|rror|instagent.network/nodes" | tail -4
    echo "$DEP" | grep -q "Version ID" || echo "部署失败（见上），表已本地重建，待手动部署（cd ~/Desktop/claude/public/neurips-share && bash deploy.sh）"
    # 11-26 (user: "这张表可以做下更新吧"): search.neu.rip's follower table (RD social) from the workbook just rebuilt
    echo "— 检索库粉丝表 social —"
    ( cd "$HOME/Desktop/NeurIPS 2026/search-service" && python3 build_social.py 2>&1 | tail -1 \
      && arch -arm64 npx wrangler@4 d1 execute neurip-search-rd --remote --yes --file social.sql 2>&1 | grep -E "rows written|rror" | tail -2 ) \
      || echo "粉丝表更新失败（见上），检索仍用上一版"
    echo "注：Luma 新活动 / X / 小红书 匹配校验需手动补扫（登录+验证码，无法无人值守）。"
  else
    echo "⛔ launchd 无权访问 ~/Desktop（macOS TCC，Operation not permitted），社交段跳过。"
    echo "   给本任务运行程序授予「完全磁盘访问」后本段自动生效（见 NeurIPS 社交节点每日更新说明）。"
  fi
} > "$REP" 2>&1
if grep -qE "ADDED|REMOVED|CHANGED|download failed|Traceback|实际写入 [1-9]|部署失败|粉丝表更新失败" "$REP"; then
  osascript -e "display notification \"NeurIPS 日程/社交节点有更新，见 NeurIPS 2026/NeurIPS日程更新/$DAY.md\" with title \"NeurIPS 每日检查\"" >/dev/null 2>&1
fi
