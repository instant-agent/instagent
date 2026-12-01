#!/bin/bash
# Daily: update the live PRD + technical design from what changed on main, the product
# owner's new messages in Claude sessions and changed memory notes; then sync to the hub.
set -u
H="$HOME/Library/Application Support/instagent/project-hub"
export PATH="$HOME/.local/bin:$HOME/.local/npm/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$H" || exit 1
LOG="$H/state/refresh.log"
echo "=== $(date '+%F %T')" >> "$LOG"

R=$(python3 "$H/collect.py" 2>>"$LOG")
echo "collect: $R" >> "$LOG"
if [ "$R" = "nothing" ]; then exit 0; fi
NEW=$(git -C "$H/repo" rev-parse --short origin/main)

cp "$H/docs/产品PRD（线上）.md" "$H/state/prev-prd.md" 2>/dev/null
cp "$H/docs/技术方案（线上）.md" "$H/state/prev-tech.md" 2>/dev/null

PROMPT="你在维护 a network（and.bot / instagent / neu.rip）项目的两份核心文档，它们描述线上真实状态，是项目中枢回答问题的主要依据：
- PRD：$H/docs/产品PRD（线上）.md
- 技术方案：$H/docs/技术方案（线上）.md

这次的新材料在 $H/changes/：
- range.txt：这次覆盖的 main 范围和时间
- gitlog.txt：main 上新增的提交（说明很详细，含改动文件）
- user.txt：产品负责人这段时间在 Claude 会话里说的话（决定和意图都在这里）
- memory.md：有变化的记忆笔记
- queue.txt：发布队列里的 q/* 分支

任务：按新材料更新两份文档。
1. 已合入 main 的功能：【排队 …】改成【线上】，补上 commit；新功能写进对应章节；被替换、撤掉的功能改写或删去。
2. 产品负责人的新决定写进去；代码里还没有的标【计划】。说法互相矛盾时，以 main 上的代码为准（仓库在当前目录，已切到 origin/main，可以 grep / git show 核对）。
3. 保持现有的章节结构和标题；写具体、可核对的事实，不写宣传语。
4. 不写任何密钥、token、手机号、邮箱、真实用户的名字（团队成员和公开讲者可以）；不写可被利用的安全细节。
5. 在每份文档最后的「变更记录」里加一行：$(date +%F) · main $NEW · 一句话说这次改了什么。
6. 只编辑这两个文件，不改别的，不提交、不部署。
没有需要改的就只在变更记录里写「无产品变化」。"

cd "$H/repo" && claude -p "$PROMPT" \
  --add-dir "$H/docs" --add-dir "$H/changes" \
  --allowedTools "Read,Edit,Glob,Grep,Bash(git log:*),Bash(git show:*),Bash(git diff:*),Bash(grep:*),Bash(ls:*)" \
  --permission-mode acceptEdits >> "$LOG" 2>&1
RC=$?
cd "$H"
if [ $RC -ne 0 ]; then echo "claude failed rc=$RC" >> "$LOG"; exit 1; fi

# a doc that lost most of its text is a bad run: put the previous one back and stop
for p in "产品PRD（线上）:prev-prd" "技术方案（线上）:prev-tech"; do
  n="${p%%:*}"; prev="$H/state/${p##*:}.md"
  if [ -f "$prev" ]; then
    a=$(wc -c < "$prev"); b=$(wc -c < "$H/docs/$n.md")
    if [ "$b" -lt $((a / 2)) ]; then cp "$prev" "$H/docs/$n.md"; echo "restored $n (shrank $a -> $b)" >> "$LOG"; exit 1; fi
  fi
done

node "$H/sync.mjs" >> "$LOG" 2>&1 || { echo "sync failed" >> "$LOG"; exit 1; }
echo "$NEW" > "$H/state/sha"
date +%s > "$H/state/ts"
echo "done $NEW" >> "$LOG"
