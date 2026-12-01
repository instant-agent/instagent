# NeurIPS 作者数据交接：另一台 Mac 的打包说明

给另一台 Mac（qi 停止采集的那台）上的 agent。那台机器上的采集已经停止，这次只需**原样打包**文件，交给接手采集的 Mac 做最后的合并（`qi_enrich.py match,build`）。

本说明位于分支 `q/neurips-enrich-qi` 的 `relink-relay/pool/qi/neurips-handoff-pack.md`（2026-11-28）。在那台机器上拉取这个分支只会更新代码和说明；数据文件都被 git 忽略，不会被改动。

本轮状态：另一台 Mac 之前读了 1,197 篇最终版 PDF；剩下的 2,453 篇已在接手的 Mac 上用两个账号下载，正文已全部提取（11-28 03:27）。资料页已全部完成，主页读取预计在 11-28 中午前后完成。

## 规则

- **只读打包**：不要运行 `qi_enrich.py`、`match`、`build`、`d1`，不要重新开始采集，也不要修改、删除或改名原文件。
- 压缩包含有作者邮箱、PDF 正文和个人资料，**只能用 AirDrop 或当面拷贝传输**。不要上传到网盘、聊天工具、git、D1、R2 或任何网站。
- 回报时只给下面清单脚本输出的数量，不要贴文件内容、邮箱或个人资料。

## 1. 找到 pool 目录

数据在仓库的 `relink-relay/pool/` 目录下。判断依据是其中同时有 `qi_enrich.py` 和 `emails/`；如果有多个检出目录，选择有 `emails/txt_more/` 和 `api/d1_core.sqlite` 的那个。找到后设为变量：

```bash
POOL=/path/to/Intercontext/relink-relay/pool
```

## 2. 需要打包的文件（路径相对 `$POOL`）

**必须**（缺少就无法合并，或会丢失之前的结果）：

| 路径 | 用途 |
|---|---|
| `api/d1_core.sqlite` | 论文、作者和署名关系，`match`、`build` 都依赖它 |
| `progress/progress_author.csv`、`progress/progress_cv.csv` | 上次导出的作者进度表，`build` 的基础 |
| `progress/d1_last_qi/`（整个目录） | 上次上传的 D1 快照；缺少它，下次上传会重建 `qi_*` 表 |
| `emails/by_author.json`、`emails/per_paper.json`、`emails/unsure.json` | arXiv 那一轮的邮箱匹配结果 |
| `emails/by_author_more.json`、`emails/per_paper_more.json`、`emails/unsure_more.json`、`emails/latex_done.json` | 之前 OpenReview PDF 和 LaTeX 的匹配结果 |
| `emails/txt_more/`（整个目录，`.txt` 和 `.src`） | **最关键**。`match` 根据这里的全部正文重建结果，缺少旧正文会丢掉之前从 PDF 和 LaTeX 找到的邮箱 |
| `openreview/pdf_done.json`、`openreview/pdf_errors.json` | 之前已读的 1,197 篇 PDF 记录 |
| `openreview/papers_done.json`、`openreview/todo.json` | 旧的论文页和资料页进度 |
| `openreview/hp_emails.jsonl`、`openreview/hp_social.jsonl` | 之前读取的主页邮箱和社交账号 |
| `openreview/profiles.jsonl` | 旧的资料页结果，用来核对映射 |

**有就一起带上**：

- `api/` 下的其他文件：`s2.json`、`openalex.json`、`orcid.json`、`github.json`、`hp_more.jsonl`
- `emails/txt/`（arXiv 正文。之前未交接过，可能不存在）
- `openreview/pdf/` 中还没提取正文的 `*.pdf`（交给接手采集的 Mac 提取，打包这台不要自行运行）
- `progress/` 下的其他文件，如 `report.json`、`author_contacts.csv`，用于在接手采集的 Mac 上核对合并后数量没有减少
- `qi/pdf_todo.json`，用于核对待办清单

**不要打包**：`qi/.venv/`、`node_modules/`、`.git/`、`*.log`、浏览器配置和登录信息。

## 3. 打包

```bash
cd "$POOL" && COPYFILE_DISABLE=1 tar -czf ~/Desktop/neurips-pool-handoff.tgz \
  --exclude '.DS_Store' \
  $(for p in api emails progress \
      openreview/pdf_done.json openreview/pdf_errors.json openreview/papers_done.json openreview/todo.json \
      openreview/hp_emails.jsonl openreview/hp_social.jsonl openreview/profiles.jsonl openreview/pdf \
      qi/pdf_todo.json; do [ -e "$p" ] && echo "$p"; done)
```

`api/`、`emails/`、`progress/` 按整个目录打包，其中包括上面列出的必须文件和可选文件。

## 4. 生成清单并回报

运行下面的脚本，把输出连同压缩包大小一起回报：

```bash
cd "$POOL" && python3 -I - <<'PY'
import json, os, glob
def n(path):
    try:
        if path.endswith('.jsonl'): return sum(1 for _ in open(path))
        return len(json.load(open(path)))
    except FileNotFoundError: return 'MISSING'
    except Exception as e: return f'unreadable: {type(e).__name__}'
for f in ['api/d1_core.sqlite','progress/progress_author.csv','progress/progress_cv.csv']:
    print(f, os.path.getsize(f) if os.path.exists(f) else 'MISSING')
print('progress/d1_last_qi', sorted(os.listdir('progress/d1_last_qi')) if os.path.isdir('progress/d1_last_qi') else 'MISSING')
for f in ['emails/by_author.json','emails/per_paper.json','emails/by_author_more.json','emails/per_paper_more.json',
          'emails/latex_done.json','openreview/pdf_done.json','openreview/papers_done.json',
          'openreview/hp_emails.jsonl','openreview/hp_social.jsonl','openreview/profiles.jsonl']:
    print(f, n(f))
print('emails/txt_more .txt', len(glob.glob('emails/txt_more/*.txt')), '.src', len(glob.glob('emails/txt_more/*.src')))
print('emails/txt', len(glob.glob('emails/txt/*')) if os.path.isdir('emails/txt') else 'MISSING')
print('openreview/pdf *.pdf', len(glob.glob('openreview/pdf/*.pdf')))
PY
ls -lh ~/Desktop/neurips-pool-handoff.tgz
```

**参考值**：`openreview/pdf_done.json` 中 `ok` 状态的条目应约为 **1,197**；停止时有邮箱的 Qi 作者约 **9,638** 人。数量相差较大时，在回报中说明，不要自行修复。

## 5. 交接

用 AirDrop 把 `neurips-pool-handoff.tgz` 传到接手采集的 Mac。那台机器会先解压到单独的目录，不会直接覆盖 `pool/`：那台新抓取的 `emails/txt_more/`（2,453 篇）、`openreview/pdf_done*.json`、`hp_emails.jsonl` 和 `profiles.jsonl` 会与旧文件合并，不会被替换。
