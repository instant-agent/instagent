# Cloudflare 发布工具

适用于 `scripts/cloudflare/`。[targets.json](targets.json) 是按发布顺序排列的目标清单。[release.mjs](release.mjs) 根据清单试构建或发布。变更清单时核对每个目标的 Wrangler 配置、绑定和健康检查，特别注意 staging 与生产的名称和顺序。

- 保持 `check` 在本地完成构建，发布凭据只进入发布步骤。R2 语料按完整提交号生成和校验，下载或校验失败时让流程中止。
- 调整选发范围或发布前置条件时，同步核对 [GitHub 工作流](../../.github/workflows/cloudflare.yml)。测试中模拟远端和凭据，运行 `node --test tests/deployment/release.test.mjs` 检查失败路径，再运行 `npm run cloudflare:check` 检查实际目标的本地构建。
