# 跨项目测试

适用于 `tests/`。给已有行为补用例时，先按用户实际进入系统的方式选择目录。

- 测共享能力时，从个人入口启动，用虚构资料和本地替身，不提供 Network 代码、绑定或团队线上地址。覆盖创建、本人和访客问答、授权与撤销；测试完整产品的活动能力时单独装配。同步到下游时复跑同一行为用例，并验证公开构建能解析全部依赖。
- [deployment/](deployment/) 验证业务规则、模块打包和发布控制，运行 `npm run test:deployment`。提取旧实现后，把对应的源码截取或正则断言换成直接导入模块并检查结果的测试。
- [identity/](identity/) 使用本地 Worker 运行时验证服务间调用和 SQLite 持久对象，运行 `npm run test:identity`。复用这里的测试入口和虚构账号，覆盖权限、并发或重启时需要维持的状态。测试专用路由只放在本地测试 Worker。
- [frontend/](frontend/) 验证网页入口与导航，运行 `npm run test:web`。Join 的本地存储与恢复测试另见 [Join 指南](../andbot-join/AGENTS.md)。
- [bench/](bench/) 用虚构数据和模型替身量本地计算随规模的增长，不属于回归测试，CI 不运行。目录与单人材料检索的基线用 `node --expose-gc --max-old-space-size=6144 tests/bench/context-scale.mjs`；结果只看增长趋势和相对 KV 25 MiB、Worker 128 MB 两个上限的占比，不代表线上延迟。
- [compat/](compat/) 验证 Relay 分享投票、断线回复、个人资料和 Connect 日历的版本兼容，在本次检出的仓库运行 `node tests/compat/worker-upgrade.mjs /path/to/old-checkout`。参数是旧版源码目录，依赖取自当前仓的 `bio/worker`。旧版、新版、旧版依次在本地启动，共用一份临时 SQLite。外部日历使用本地替身。PR 流水线使用本次 PR 的确切基线提交运行同一套检查。
