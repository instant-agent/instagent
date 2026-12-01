# Relay 工程

适用于 `relink-relay/`。这个目录包含两套可运行的 Relay，以及离线材料工具。

- 改线上行为先找 [live/](live/AGENTS.md)。生产和预发从这里的配置加载 `live/index.js`。本目录的 [wrangler.toml](wrangler.toml) 指向 [src/index.ts](src/index.ts)，两者不会互相生成。只有任务涉及独立 TypeScript 入口时才改 `src/`。
- [pool/](pool/) 是导入、补全和回填材料的离线工具。改导入格式时同时检查线上接收端和已有记录，用虚构人员验证一次导入和一次重放。
- 要确认改动进了正确的发布入口，运行 `node scripts/cloudflare/release.mjs check --targets relink-relay`。该命令走目标清单中的生产配置，执行本地试构建。
