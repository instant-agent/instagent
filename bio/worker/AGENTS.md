# Bio Worker

适用于 `bio/worker/`。[src/index.ts](src/index.ts) 提供公开 HTTP 入口，也导出 Relay 与 Join 通过服务绑定调用的 `LLM`。改接口时分别核对这两类调用方。

- 模型选择、普通回答、流式回答和模型判断从 [model-gateway.ts](src/model-gateway.ts) 跟踪。资料检索在 [retrieval.ts](src/retrieval.ts)。调整模型返回格式或流结束信号时，检查 Relay 的流读取与中断恢复。
- `src/file-texts.ts` 是构建生成的语料。改材料回到 [bio/sources](../sources/)，改生成逻辑用 [scripts/file-texts.mjs](scripts/file-texts.mjs)。生成和校验的命令保持使用同一次检出的源文件。
- 运行 `node --test bio/worker/scripts/*.test.mjs` 验证语料完整性、HTTP 和服务绑定。干净检出先用 `node scripts/cloudflare/release.mjs check --targets bio-proxy` 生成语料并试构建，再运行 `npm run typecheck:bio`。
