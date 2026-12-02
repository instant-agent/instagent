// People invited by their own address, <handle>.neu.rip and <handle>.insta.gent (11-19, the user: "你帮我生成个 yusen.neu.rip
// 和 yusen.insta.gent 然后用陈宇森的最近个人资料去更新他的个人信息，这个地址就是给他的邀请进入页面，进入后就是卡片和匹配的信息").
// Someone who is not a NeurIPS author has no row in the public library, so what the card says of them is kept here.
//
// Only words in their own voice, or what the person who invited them said of them (11-19, the user: "你要输入点他真正的兴趣"), describe them (the user: "很多是别人写他的信息，注意除了兴趣之外，不要过度使用，只有他自己口吻的
// 信息可以用"): each item quotes what they said and where; reported speech appears only under interest. What they look for
// here (intent) is what the network's operator stated for them.
//
// near, events and reach were chosen offline against the library of 11-19 (pool/pubctx): papers closest by meaning (bge-m3)
// to what they look for, read and judged one by one; each person comes with the line that links the two. reach counts the
// authors of papers within 0.58 of enterprise context / enterprise agents / office agents, plus agent papers that used
// Qwen, by city.
export const PROFILES = {
  yusen: {
    // by his given name only (11-19, the user: "就叫宇森，不要叫 陈宇森了")
    name: "宇森 Yusen",
    call: "Yusen",
    // his card in QwenWork's colours (11-19, the user: "陈宇森的卡片给他用qwenwork的颜色渐变"), kept dark: near-black with only
    // a trace of the logo's green (the user, after a bright green version: "绿色的卡还是太奇怪了")
    theme: ["#121413", "#161D19", "#1E2E25"],
    // its name is QwenWork (11-19, the user: "千问办公 QwenWork 不叫 office")
    institution: "千问办公 QwenWork · Alibaba Group",
    // his own LinkedIn photo, read locally (11-20, the user: "头像…应该是从个人照片里拿"; "yusen 的linkedin是不是应该在本地读了之后加进去的")
    photo: "/img/yusen.jpg",
    facets: {
      intent: [
        { en: "Context research", zh: "企业上下文研究者", g: "search", q: "Researchers with deep work on enterprise context for agents.", from: "whoever invited you", u: "" },
        { en: "FDEs, Americas", zh: "美洲 FDE", g: "briefcase", q: "Forward deployed engineers (FDE) who can serve customers in North America and Latin America.", from: "whoever invited you", u: "" },
        { en: "Used Qwen", zh: "用过千问的人", g: "agent", q: "Researchers who have used Qwen models in their work and might be interested in joining Qwen.", from: "whoever invited you", u: "" },
        // said outright (11-20, the user: "宇森的intent 明确加个，招顶尖毕业生")
        { en: "Top graduates", zh: "招顶尖毕业生", g: "cap", q: "Recruiting top graduates.", from: "whoever invited you", u: "" },
        { en: "Esports night", zh: "电竞之夜", g: "gamepad", q: "People who enjoy gaming (internet-cafe style) for an evening esports gathering.", from: "whoever invited you", u: "" },
      ],
      interest: [
        { en: "Latin America", zh: "在拉美待了很久", g: "globe", q: "在拉美待过很长时间", from: "whoever invited you", u: "" },
        { en: "Japanese culture", zh: "日本文化", g: "bowl", q: "喜欢日本的文化", from: "whoever invited you", u: "" },
        { en: "Context first", zh: "上下文优先", g: "layers", q: "Context is All You Need", from: "His talk at the Apsara (Yunqi) Conference, Sept 2026", u: "https://www.36kr.com/p/4065543071848069" },
        { en: "Agents for work", zh: "企业级 Agent", g: "agent", q: "千问办公是业内首个企业级Agent产品", from: "Apsara (Yunqi) Conference, Sept 2026", u: "https://wallstreetcn.com/articles/3782295" },
        { en: "Guardrails", zh: "内建护栏", g: "shield", q: "Enterprise agents need guardrails against overreach, data leaks and misoperation designed in from the architecture, not only defences outside (reported speech).", from: "Apsara (Yunqi) Conference, Sept 2026", u: "https://wallstreetcn.com/articles/3782295" },
        { en: "AI notes", zh: "AI 笔记", g: "note", q: "AI recorders are a small category; AI notes and meeting intelligence have far more room (reported speech).", from: "Apsara (Yunqi) Conference, Sept 2026", u: "https://wallstreetcn.com/articles/3782295" },
      ],
      taste: [
        { en: "Cats", zh: "猫", g: "paw", q: "喜欢猫", from: "whoever invited you", u: "" },
        // as he looks in his 2026 talks: a full, curly mop (the user: "long hair这个有点怪。你看看陈宇森那种发型，更具体叫啥")
        { en: "Shaggy curls", zh: "蓬松卷发", g: "leaf", q: "一个头发比较长的男生", from: "whoever invited you", u: "" },
        { en: "Capricorn", zh: "摩羯座", g: "capricorn", q: "摩羯座", from: "whoever invited you", u: "" },
        { en: "Home on time", zh: "到点下班", g: "coffee", q: "AI取代不了李佳琦。我更希望帮粉丝用AI解决琐事——到点下班、陪伴猫狗、照顾家人。", from: "Li Jiaqi's livestream, Nov 2 2026", u: "https://finance.sina.com.cn/tech/roll/2026-11-02/doc-inixkeus7124519.shtml" },
        { en: "Signal > noise", zh: "信号大于噪音", g: "gauge", q: "那是一段噪音大于信号的环境。", from: "Looking back on 2024–25, 36Kr, Nov 2026", u: "https://www.36kr.com/p/4065543071848069" },
      ],
      // what he builds with and on, named as products, never as organisations (11-19, the user: "stack 也要写上去 yusen这个")
      tools: [
        { name: "Qwen", g: "agent", q: "Qwen models: QwenWork runs on them (Qwen 3.8 Flash and Omni Flash were launched with it).", from: "Public reports, Apsara (Yunqi) Conference 2026", u: "https://wallstreetcn.com/articles/3782295" },
        { name: "MuleRun", g: "rocket", q: "The agent execution engine he ran before QwenWork.", from: "Public reports, May 2026", u: "https://www.36kr.com/p/4065543071848069" },
        // security, where he started (11-19, the user: "stack里不要qoderwork, 要加个安全相关的")
        { name: "SafeLine", g: "shield", q: "SafeLine (雷池), the web application firewall Chaitin built, is what he was first known for.", from: "Huxiu, Sept 2026", u: "https://www.huxiu.com/article/4893757.html" },
        { name: "DingTalk", g: "chat", q: "He is its CEO; QwenWork is embedded in it.", from: "Public reports, June 2026", u: "https://www.36kr.com/p/4065543071848069" },
      ],
      skills: [
        { en: "Young hacker", zh: "年轻的黑客", g: "code", q: "一个非常年轻的黑客", from: "whoever invited you", u: "" },
        // his own About on LinkedIn (read 11-20)
        { en: "Serial founder", zh: "连续创业者", g: "rocket", q: "A serial entrepreneur with experience in enterprise services and gaming, currently working at Alibaba.", from: "His LinkedIn", u: "https://www.linkedin.com/in/chen-yusen-%E9%99%88%E5%AE%87%E6%A3%AE-b0744b94/" },
      ],
    },
    // each source by its own title, as the page names it, and the site it is on (11-20, the user: "已经加入的标题要具体…其实就
    // 显示标题和source")
    sources: {
      "https://www.linkedin.com/in/chen-yusen-%E9%99%88%E5%AE%87%E6%A3%AE-b0744b94/": { title: "陈宇森(Chen Yusen) · General Manager of LATAM, Alibaba Cloud", site: "LinkedIn" },
      "https://www.36kr.com/p/4065543071848069": { title: "千问办公补课，陈宇森再次创业", site: "36Kr" },
      "https://wallstreetcn.com/articles/3782295": { title: "业内首个企业级Agent产品！千问办公发布“企业上下文”，同步推出AI硬件QwenNote A2", site: "Wallstreetcn" },
      "https://finance.sina.com.cn/tech/roll/2026-11-02/doc-inixkeus7124519.shtml": { title: "千问办公CEO陈宇森做客李佳琦直播间，半小时卖出10万份千问办公会员", site: "Sina Tech" },
      "https://www.huxiu.com/article/4893757.html": { title: "陈宇森的一百天，安全这堂课还没开考", site: "Huxiu" },
    },
    near: [
      { id: "557185", pid: "152978", en: "Asks whether enterprise agents need context to infer business rules", zh: "研究企业系统里的 agent 靠上下文推断业务规则", tags: [{ en: "Enterprise context", zh: "企业上下文" }, { en: "ServiceNow", zh: "ServiceNow" }] },
      { id: "67868", pid: "151711", en: "Builds agents for IT enterprise diagnostics at IBM", zh: "在 IBM 做企业 IT 诊断 agent", tags: [{ en: "Enterprise agents", zh: "企业级 Agent" }, { en: "North America", zh: "北美" }] },
      { id: "524254", pid: "154336", en: "A context map that agents reuse over the same documents", zh: "让 agent 在同一批文档上复用的上下文地图", tags: [{ en: "Agent context", zh: "Agent 上下文" }, { en: "MIT", zh: "MIT" }] },
      { id: "239584", pid: "139577", en: "Benchmarks agents on end-to-end finance spreadsheets", zh: "评测 agent 端到端完成财务表格", tags: [{ en: "Office agents", zh: "办公 Agent" }, { en: "Enterprise tasks", zh: "企业任务" }] },
      { id: "559337", pid: "154254", en: "Personal agents that learn skills, built with Qwen", zh: "用千问做会学技能的个人 agent", tags: [{ en: "Uses Qwen", zh: "用过千问" }, { en: "Personal agents", zh: "个人 Agent" }] },
      { id: "512483", pid: "139133", en: "Agents working across the files of a real workspace", zh: "让 agent 在真实工作区的文件之间干活", tags: [{ en: "Workspace", zh: "工作区" }, { en: "Office agents", zh: "办公 Agent" }] },
      { id: "533370", pid: "139606", en: "A dataset of professional Counter-Strike play", zh: "职业 CS 对局数据集", tags: [{ en: "Esports", zh: "电竞" }, { en: "World models", zh: "世界模型" }] },
    ],
    // people at his own institution among NeurIPS authors (pubctx 11-20: 324 with Alibaba or Qwen as institution), a few on
    // agents and Qwen for the Mode step (11-20, the user: "mode 里面要把同一个机构的人展示出来，放几个")
    peers: { total: 324, people: [
      { id: "28221", name: "Kun Gai", inst: "Alibaba Group", en: "Tool-use agents learned offline from real trajectories", zh: "从真实轨迹离线学工具调用 agent" },
      { id: "59944", name: "Yao Hu", inst: "Alibaba", en: "Memory adaptation for LLM agents", zh: "LLM agent 的记忆适配" },
      { id: "378275", name: "Ming Yan", inst: "Alibaba Group", en: "GUI and tool paths for computer-use agents", zh: "电脑操作 agent 的界面与工具路径" },
      { id: "551725", name: "Xiangxiang Dai", inst: "Qwen Team", en: "Steering frozen LLMs by prompt routing", zh: "用提示路由调控冻结的 LLM" },
    ] },
    // where each item sits on his card, x,y in 0..1 (11-20, the user: "每个人的这些 icon 的分布形态…和所有参会人的…分布位置有一种
    // 相关性"): bge-m3 of the item against the plane of the 9,274 papers' first two principal components, spread apart
    // (scratchpad layout.py); "pub" leaves out what he looks for (intent), which is shown to him only
    // his node in the relay (11-20): bot "yusen" in neurips-2026, built unlisted (he confirms with his token later); this
    // code's page (/d/m/<code>.json) says who waits on him and who is connected
    wanted: "YVDTDPX6",
    layout: { all: {"intent:0": [0.92, 0.435], "intent:1": [0.413, 0.416], "intent:2": [0.588, 0.764], "intent:3": [0.5, 0.92], "intent:4": [0.232, 0.743], "interest:0": [0.599, 0.26], "interest:1": [0.08, 0.449], "interest:2": [0.249, 0.268], "interest:3": [0.77, 0.297], "interest:4": [0.756, 0.764], "interest:5": [0.428, 0.26], "taste:0": [0.403, 0.542], "taste:1": [0.233, 0.593], "taste:2": [0.413, 0.794], "taste:3": [0.575, 0.512], "taste:4": [0.407, 0.668], "skills:0": [0.259, 0.416], "skills:1": [0.758, 0.638], "tools:0": [0.5, 0.08], "tools:1": [0.762, 0.482], "tools:2": [0.579, 0.638], "tools:3": [0.583, 0.386]}, pub: {"interest:0": [0.735, 0.436], "interest:1": [0.155, 0.579], "interest:2": [0.33, 0.321], "interest:3": [0.92, 0.367], "interest:4": [0.822, 0.905], "interest:5": [0.515, 0.372], "taste:0": [0.08, 0.843], "taste:1": [0.08, 0.717], "taste:2": [0.354, 0.92], "taste:3": [0.528, 0.624], "taste:4": [0.265, 0.784], "skills:0": [0.339, 0.567], "skills:1": [0.634, 0.793], "tools:0": [0.144, 0.08], "tools:1": [0.777, 0.6], "tools:2": [0.45, 0.794], "tools:3": [0.548, 0.498]} },
    events: ["sydney:137523", "luma:whdzlte4", "atlanta:137579", "luma:4erlgdp9", "atlanta:137775", "luma:vad6tpgm"],
    reach: { total: 37210, people: 1718, papers: 223, venues: [{ venue: "Sydney", people: 1128 }, { venue: "Atlanta", people: 493 }, { venue: "Paris", people: 119 }], mine: ["Sydney"] },
  },
  // 11-22, the user: "我加了几个邮箱，准备也拿他们个人的上下文，来做下邮件测试。你先试试qi 在github上的邮箱。他的上下文先放进去。
  // https://qishaoxuan.github.io/". 齐少轩 (GitHub QiShaoXuan), a front-end engineer at Douyin e-commerce; not a NeurIPS author.
  // Every item quotes his own résumé page or his GitHub; nobody has said what he looks for here, so intent stays empty and
  // there is no photo (his GitHub avatar is the default pattern).
  shaoxuan: {
    name: "少轩 Shaoxuan",
    call: "Shaoxuan",
    theme: ["#121315", "#151A20", "#1C2530"],
    institution: "抖音电商 · ByteDance",
    facets: {
      // what they look for here: written by the inviter for the test (11-22, the user: "可以给他们编造2-3个 只要比较符合场景")
      intent: [
        { en: "Agent UI builders", zh: "做 Agent 界面的人", g: "search", q: "People building interfaces for AI agents: streaming chat, structured cards, generative UI.", from: "whoever invited you", u: "" },
        { en: "UI-to-code research", zh: "UI 生成代码", g: "code", q: "Researchers turning designs and screenshots into working front-end code.", from: "whoever invited you", u: "" },
        { en: "Open-source makers", zh: "开源作者", g: "people", q: "Maintainers of popular open-source front-end and editor projects.", from: "whoever invited you", u: "" },
      ],
      interest: [
        { en: "AI in daily ops", zh: "运营 AI 助手", g: "agent", q: "通过任务规划、业务能力与工具执行分层，结合流式消息和结构化卡片，将 AI 能力接入日常运营流程。", from: "His résumé, ByteDance (Douyin e-commerce)", u: "https://qishaoxuan.github.io/" },
        { en: "Block editors", zh: "块级编辑器", g: "layers", q: "local-first 知识库与块级编辑器｜前端核心开发", from: "His résumé, AFFiNE", u: "https://qishaoxuan.github.io/" },
        { en: "Reusing chat output", zh: "会话内容复用", g: "chat", q: "将复杂卡片、图表转换为图片链接，并对接服务端文档生成……方便用户继续分析、汇报与协作。", from: "His résumé, ByteDance", u: "https://qishaoxuan.github.io/" },
        { en: "Session replay", zh: "录屏诊断", g: "video", q: "支持处理人员从工单直接回溯问题现场。", from: "His résumé, ByteDance", u: "https://qishaoxuan.github.io/" },
        { en: "Fast first screen", zh: "首屏性能", g: "gauge", q: "TTFMP P75 在 PC 端由 2.551s 降至 1.711s（-32.9%），移动端由 4.294s 降至 3.446s（-19.7%）。", from: "His résumé, ByteDance", u: "https://qishaoxuan.github.io/" },
      ],
      taste: [
        { en: "Tiger and rose", zh: "猛虎细嗅蔷薇", g: "leaf", q: "In me the tiger sniffs the rose", from: "His GitHub bio", u: "https://github.com/QiShaoXuan" },
        { en: "Cats", zh: "猫", g: "paw", q: "Add cat model for vuepress", from: "His repo vuepress-plugin-cat", u: "https://github.com/QiShaoXuan/vuepress-plugin-cat" },
        { en: "Waves", zh: "波浪动画", g: "image", q: "A flexible, configurable animation of wave - 一个灵活的可配置的波浪动画", from: "His repo wavejs", u: "https://github.com/QiShaoXuan/wavejs" },
        { en: "Music ripples", zh: "音乐律动", g: "mic", q: "仿网易云音乐播放时的动画", from: "His repo rhythm-ripple", u: "https://github.com/QiShaoXuan/rhythm-ripple" },
      ],
      tools: [
        { name: "TypeScript + React", g: "code", q: "9 年前端研发经验，以 TypeScript、React 为主要技术栈。", from: "His résumé", u: "https://qishaoxuan.github.io/" },
        { name: "AFFiNE", g: "book", q: "作为前端核心开发参与 60k+ star 的开源项目 AFFiNE。", from: "His résumé", u: "https://github.com/toeverything/AFFiNE" },
        { name: "leo", g: "package", q: "被公司内 19 个部门、64 个团队采纳使用，并被多个内部平台指定为官方脚手架。", from: "His résumé, JD.com", u: "https://github.com/JDFED/leo" },
        { name: "CSS Tricks", g: "pen", q: "Some CSS tricks - 一些 CSS 常用样式 (4k+ stars)", from: "His repo css_tricks", u: "https://github.com/QiShaoXuan/css_tricks" },
      ],
      skills: [
        { en: "Front-end architecture", zh: "前端架构", g: "cube", q: "具备前端架构设计、工程化建设和性能优化能力。", from: "His résumé", u: "https://qishaoxuan.github.io/" },
        { en: "Config-driven UI", zh: "配置化", g: "screen", q: "新增申报场景 100% 通过配置化交付。", from: "His résumé, ByteDance", u: "https://qishaoxuan.github.io/" },
        { en: "Ships to open source", zh: "开源", g: "rocket", q: "独立开发维护 GitHub 3.8k+ star 项目。", from: "His résumé", u: "https://qishaoxuan.github.io/" },
      ],
    },
    sources: {
      "https://qishaoxuan.github.io/": { title: "齐少轩的简历", site: "qishaoxuan.github.io" },
      "https://github.com/QiShaoXuan": { title: "QiShaoXuan · In me the tiger sniffs the rose", site: "GitHub" },
      "https://github.com/QiShaoXuan/vuepress-plugin-cat": { title: "vuepress-plugin-cat", site: "GitHub" },
      "https://github.com/QiShaoXuan/wavejs": { title: "wavejs", site: "GitHub" },
      "https://github.com/QiShaoXuan/rhythm-ripple": { title: "rhythm-ripple", site: "GitHub" },
      "https://github.com/QiShaoXuan/css_tricks": { title: "css_tricks", site: "GitHub" },
      "https://github.com/toeverything/AFFiNE": { title: "AFFiNE", site: "GitHub" },
      "https://github.com/JDFED/leo": { title: "leo", site: "GitHub" },
    },
    // papers closest by meaning (bge-m3) to his work: front-end code generation, web/GUI agents, ops tools, session replay;
    // read and judged one by one (11-22)
    near: [
      { id: "549725", pid: "153939", en: "Generates front-end code for several frameworks and fixes it by running it", zh: "生成多框架前端代码，跑起来再自我修正", tags: [{ en: "UI to code", zh: "UI 生成代码" }, { en: "Front end", zh: "前端" }] },
      { id: "560308", pid: "154842", en: "Repairs the HTML a multimodal model writes from a UI screenshot, at ByteDance", zh: "修复多模态模型从界面截图写出的 HTML（字节）", tags: [{ en: "UI to code", zh: "UI 生成代码" }, { en: "ByteDance", zh: "字节跳动" }] },
      { id: "525307", pid: "155855", en: "Gives web agents semantic component interfaces instead of raw clicks", zh: "给网页 agent 语义化的组件接口，而不是裸点击", tags: [{ en: "Web agents", zh: "网页 Agent" }, { en: "Components", zh: "组件" }] },
      { id: "530604", pid: "138995", en: "Tests whether computer-use agents finish real work inside SaaS tools", zh: "测 computer-use agent 能否在真实 SaaS 里完成工作流", tags: [{ en: "Ops workbench", zh: "运营工作台" }, { en: "Computer use", zh: "电脑操作" }] },
      { id: "555332", pid: "151898", en: "Diagnoses software from GUI-agent trajectories, like a replay of the session", zh: "用 GUI agent 的操作轨迹诊断软件问题，像会话回放", tags: [{ en: "Session replay", zh: "录屏诊断" }, { en: "GUI agents", zh: "GUI Agent" }] },
      { id: "559683", pid: "154450", en: "Tells browser agents apart by the traces they leave in the UI", zh: "从界面操作痕迹识别不同的浏览器 agent", tags: [{ en: "UI traces", zh: "界面痕迹" }, { en: "Browser agents", zh: "浏览器 Agent" }] },
      { id: "533550", pid: "151489", en: "A GUI world model that predicts the next screen by writing renderable code", zh: "用可渲染代码预测下一屏的 GUI 世界模型", tags: [{ en: "Renderable code", zh: "可渲染代码" }, { en: "Alibaba", zh: "阿里巴巴" }] },
    ],
    // ByteDance authors among NeurIPS authors (pubctx: 197 with ByteDance as institution), a few on GUI/web agents
    peers: { total: 197, people: [
      { id: "120618", name: "Yujia Qin", inst: "ByteDance", en: "Agents that predict several GUI actions at once", zh: "一次预测多步界面操作的 agent" },
      { id: "550173", name: "Keyi Xiang", inst: "ByteDance", en: "Proactive neural-symbolic control for web agents", zh: "网页 agent 的主动神经符号控制" },
      { id: "454563", name: "Xin Lai", inst: "ByteDance", en: "Safety evaluation for phone-use agents", zh: "手机操作 agent 的安全评测" },
      { id: "531246", name: "YutingLv", inst: "ByteDance", en: "Benchmarking agents on workspace tasks", zh: "工作区任务上的 agent 评测" },
    ] },
    // his node in the relay (11-22): bot "shaoxuan" in neurips-2026 on the test relay, unlisted until he confirms
    wanted: "QMK9J4CE",
    layout: { all: {"intent:0": [0.822, 0.196], "intent:1": [0.452, 0.08], "intent:2": [0.352, 0.324], "interest:0": [0.573, 0.802], "interest:1": [0.647, 0.446], "interest:2": [0.482, 0.2], "interest:3": [0.521, 0.561], "interest:4": [0.28, 0.571], "taste:0": [0.474, 0.92], "taste:1": [0.252, 0.204], "taste:2": [0.08, 0.429], "taste:3": [0.265, 0.448], "skills:0": [0.721, 0.318], "skills:1": [0.462, 0.448], "skills:2": [0.559, 0.686], "tools:0": [0.637, 0.08], "tools:1": [0.536, 0.323], "tools:2": [0.92, 0.429], "tools:3": [0.374, 0.696]}, pub: {"interest:0": [0.575, 0.802], "interest:1": [0.654, 0.445], "interest:2": [0.49, 0.204], "interest:3": [0.525, 0.561], "interest:4": [0.283, 0.562], "taste:0": [0.483, 0.92], "taste:1": [0.262, 0.316], "taste:2": [0.08, 0.486], "taste:3": [0.265, 0.441], "skills:0": [0.634, 0.323], "skills:1": [0.469, 0.451], "skills:2": [0.561, 0.686], "tools:0": [0.62, 0.08], "tools:1": [0.45, 0.326], "tools:2": [0.92, 0.486], "tools:3": [0.376, 0.687]} },
    events: ["sydney:180228", "luma:revelo-neurips-2026-sydney-dinner", "sydney:180209", "luma:whdzlte4", "atlanta:137581", "luma:revelo-neurips-2026-sydney-lunch-workshop"],
    // authors of the 61 papers on GUI, web, browser and computer-use agents and UI-to-code (full-text match in the library)
    reach: { total: 37210, people: 691, papers: 61, venues: [{ venue: "Sydney", people: 344 }, { venue: "Atlanta", people: 319 }, { venue: "Paris", people: 33 }], mine: [] },
  },
  // 11-22, test account for the mail test (the user named him/her with an address). 乔卓成 Tom Qiao: Microsoft Copilot / Office Agent (his own site and résumé, Jun 2022–Aug 2026); QwenWork is what the inviter said (his pages do not say it yet).
  // Items quote their own pages with sources; inviter-stated items say so. Not checked by the user yet: confirm before any mail.
  tom: {
    name: "卓成 Tom",
    call: "Tom",
    theme: ["#121315", "#14181F", "#1A2233"],
    institution: "千问办公 QwenWork · Alibaba Group",
    facets: {
      // what they look for here: written by the inviter for the test (11-22, the user: "可以给他们编造2-3个 只要比较符合场景")
      intent: [
        { en: "Harness builders", zh: "做 Harness 的人", g: "agent", q: "Engineers and researchers building production agent harnesses and verification loops.", from: "whoever invited you", u: "" },
        { en: "Office agents", zh: "办公 Agent", g: "briefcase", q: "People working on agents for documents, spreadsheets and slides.", from: "whoever invited you", u: "" },
        { en: "Coding-agent workflows", zh: "编程 Agent 工作流", g: "code", q: "Heavy users of coding agents who want to compare workflows.", from: "whoever invited you", u: "" },
      ],
      interest: [
        { en: "Agent harnesses", zh: "Agent 编排框架", g: "agent", q: "Building reliable multi-Agent systems and Agent Harnesses", from: "His site", u: "https://tomqiaozc.github.io/en/index.html" },
        { en: "Verifiable completion", zh: "可验证的完成", g: "shield", q: "I focus on closing the gap between an Agent claiming completion and a task being verifiably complete, through deterministic control, independent evaluation, and evidence gates.", from: "His site", u: "https://tomqiaozc.github.io/en/index.html" },
        { en: "Loop engineering", zh: "闭环工程", g: "knot", q: "Fed conclusions back into task templates, Skills, rules, tests, or the Harness, then used later tasks to verify whether each improvement worked—forming an execute, aggregate, write-back, and re-validate loop.", from: "His résumé", u: "https://tomqiaozc.github.io/en/copilot-epichan.html" },
        { en: "AI coding workflows", zh: "AI 编程工作流", g: "code", q: "AI coding workflows and developer productivity tooling", from: "His GitHub", u: "https://github.com/tomqiaozc" },
        { en: "AI observability", zh: "AI 可观测性", g: "gauge", q: "Observability, tracing, and system reliability for AI products", from: "His GitHub", u: "https://github.com/tomqiaozc" },
      ],
      taste: [
        { en: "Slow bird flies first", zh: "笨鸟先飞", g: "leaf", q: "笨鸟先飞，量变产生质变。", from: "His GitHub", u: "https://github.com/tomqiaozc" },
        { en: "Beyond demos", zh: "不止于 demo", g: "rocket", q: "turning model capabilities into product features that are useful beyond demos", from: "His GitHub", u: "https://github.com/tomqiaozc" },
        { en: "Pixel-art games", zh: "像素游戏", g: "gamepad", q: "Retro pixel-art RPG in the browser — battles, gyms, breeding, and trading across 9 sprints of content", from: "His repo pixel-pokemon-game", u: "https://github.com/tomqiaozc/pixel-pokemon-game" },
        { en: "Travel planning", zh: "旅行规划", g: "plane", q: "AI itinerary planning with Xiaohongshu research, geocoding, and interactive map output", from: "His repo travel-planner-skill", u: "https://github.com/tomqiaozc/travel-planner-skill" },
        { en: "Home renovation", zh: "装修", g: "cube", q: "筑迹 Zhuji - 装修管家 Web App (个人项目)", from: "His repo zhuji", u: "https://github.com/tomqiaozc/zhuji" },
      ],
      tools: [
        { name: "Claude Code", g: "agent", q: "Claude Code 32.1B (2026 token usage by tool)", from: "His AI Evolution page", u: "https://tomqiaozc.github.io/en/evolution.html" },
        { name: "GraphRail", g: "package", q: "Zero-dependency graph-based agent harness — declarative flows, evidence-driven gates, exact-run provenance", from: "His GitHub", u: "https://github.com/tomqiaozc/graphrail" },
        { name: "quality-gate", g: "shield", q: "Commit-level quality harness for Claude Code — proportional checks with multi-perspective LLM review, published on npm", from: "His GitHub", u: "https://github.com/tomqiaozc/quality-gate" },
        { name: "Azure", g: "globe", q: "Azure, Azure AI Search, Blob Storage, Key Vault, Docker, CI/CD", from: "His résumé", u: "https://tomqiaozc.github.io/en/projects.html" },
        { name: "Hermes Agent", g: "chat", q: "Multiple Hermes Agent implementations entered mainline through maintainer cherry-pick/salvage with authorship retained", from: "His résumé", u: "https://tomqiaozc.github.io/en/opensource.html" },
      ],
      skills: [
        { en: "Office Agent", zh: "Office Agent", g: "briefcase", q: "Microsoft Office Agent – Production Multi-Agent System (core contributor)", from: "His site", u: "https://tomqiaozc.github.io/en/societas.html" },
        { en: "Context & memory", zh: "上下文与记忆", g: "layers", q: "Core contributor to Agent context and long-term memory. Added pre-call token accounting, hierarchical compaction, and dynamic Skill loading/unloading", from: "His résumé", u: "https://tomqiaozc.github.io/en/projects.html" },
        { en: "Native function calling", zh: "原生函数调用", g: "link", q: "Led the migration of main-Agent and Sub-Agent tool protocols from text XML to Native Function Calling.", from: "His résumé", u: "https://tomqiaozc.github.io/en/projects.html" },
        { en: "Multi-agent DAGs", zh: "多 Agent DAG", g: "people", q: "Modeled implementation, independent review, evidence adjudication, repair iteration, and merge as a reversible DAG centered on Task State.", from: "His résumé", u: "https://tomqiaozc.github.io/en/copilot-epichan.html" },
      ],
    },
    sources: {
      "https://github.com/tomqiaozc": { title: "tomqiaozc · Hi, I'm Tom Qiao", site: "GitHub" },
      "https://tomqiaozc.github.io/en/index.html": { title: "Zhuocheng (Tom) Qiao — AI Agent / Backend Engineer", site: "tomqiaozc.github.io" },
      "https://tomqiaozc.github.io/en/societas.html": { title: "Microsoft Office Agent — Tom Qiao", site: "tomqiaozc.github.io" },
      "https://tomqiaozc.github.io/en/copilot-epichan.html": { title: "Microsoft Copilot: Graph-based Agent Harness & Loop Engineering", site: "tomqiaozc.github.io" },
      "https://tomqiaozc.github.io/en/projects.html": { title: "Core Projects — Tom Qiao", site: "tomqiaozc.github.io" },
      "https://tomqiaozc.github.io/en/evolution.html": { title: "AI Evolution — Tom Qiao", site: "tomqiaozc.github.io" },
      "https://tomqiaozc.github.io/en/opensource.html": { title: "Open Source — Tom Qiao", site: "tomqiaozc.github.io" },
      "https://github.com/tomqiaozc/pixel-pokemon-game": { title: "pixel-pokemon-game", site: "GitHub" },
      "https://github.com/tomqiaozc/travel-planner-skill": { title: "travel-planner-skill", site: "GitHub" },
      "https://github.com/tomqiaozc/zhuji": { title: "zhuji", site: "GitHub" },
      "https://github.com/tomqiaozc/graphrail": { title: "graphrail", site: "GitHub" },
      "https://github.com/tomqiaozc/quality-gate": { title: "quality-gate", site: "GitHub" },
    },
    near: [
      { id: "554216", pid: "151256", en: "Tunes agent harnesses from their own execution traces", zh: "用 agent 自己的执行轨迹优化 harness", tags: [{ en: "Harness", zh: "Harness" }, { en: "Traces", zh: "轨迹" }] },
      { id: "534512", pid: "140013", en: "Argues coding-agent evals need a user-level harness", zh: "主张编程 agent 评测要有用户级 harness", tags: [{ en: "Coding agents", zh: "编程 Agent" }, { en: "Evaluation", zh: "评测" }] },
      { id: "534472", pid: "139997", en: "Long-horizon agency belongs in the harness, not only the context window", zh: "长程能力应放进 harness，而不只靠上下文窗口", tags: [{ en: "Harness", zh: "Harness" }, { en: "Context", zh: "上下文" }] },
      { id: "224570", pid: "149921", en: "Verifies hypotheses to find which agent failed in a multi-agent system", zh: "在多 agent 系统里验证假设、定位失败者", tags: [{ en: "Multi-agent", zh: "多 Agent" }, { en: "Verification", zh: "验证" }] },
      { id: "531000", pid: "139086", en: "A dataset for tool-using office agents on long generative tasks", zh: "办公 agent 长链生成任务的数据集", tags: [{ en: "Office agents", zh: "办公 Agent" }, { en: "Tools", zh: "工具" }] },
      { id: "525265", pid: "139155", en: "Evaluates agents on end-to-end business spreadsheet workflows", zh: "评测 agent 端到端完成业务表格流程", tags: [{ en: "Office agents", zh: "办公 Agent" }, { en: "Spreadsheets", zh: "表格" }] },
      { id: "386444", pid: "153609", en: "Refines the coding rules AI coding agents follow, automatically", zh: "自动改进 AI 编程 agent 遵循的规则", tags: [{ en: "Coding rules", zh: "编程规则" }, { en: "Loop", zh: "闭环" }] },
    ],
    // bot "tom" in neurips-2026 on the test relay, unlisted until confirmed
    wanted: "TWWAZ9WL",
    layout: { all: {"intent:0": [0.742, 0.305], "intent:1": [0.42, 0.083], "intent:2": [0.766, 0.148], "interest:0": [0.587, 0.335], "interest:1": [0.764, 0.46], "interest:2": [0.583, 0.713], "interest:3": [0.597, 0.209], "interest:4": [0.414, 0.511], "taste:0": [0.5, 0.92], "taste:1": [0.254, 0.189], "taste:2": [0.08, 0.399], "taste:3": [0.424, 0.38], "taste:4": [0.083, 0.266], "skills:0": [0.589, 0.08], "skills:1": [0.92, 0.289], "skills:2": [0.435, 0.209], "skills:3": [0.573, 0.587], "tools:0": [0.245, 0.441], "tools:1": [0.405, 0.68], "tools:2": [0.75, 0.587], "tools:3": [0.258, 0.315], "tools:4": [0.601, 0.461]}, pub: {"interest:0": [0.655, 0.357], "interest:1": [0.84, 0.368], "interest:2": [0.696, 0.62], "interest:3": [0.669, 0.227], "interest:4": [0.45, 0.495], "taste:0": [0.109, 0.92], "taste:1": [0.299, 0.189], "taste:2": [0.08, 0.398], "taste:3": [0.47, 0.363], "taste:4": [0.1, 0.27], "skills:0": [0.682, 0.08], "skills:1": [0.92, 0.242], "skills:2": [0.484, 0.231], "skills:3": [0.634, 0.489], "tools:0": [0.265, 0.441], "tools:1": [0.216, 0.674], "tools:2": [0.881, 0.62], "tools:3": [0.285, 0.315], "tools:4": [0.819, 0.494]} },
    events: ["sydney:137488", "luma:whdzlte4", "sydney:180228", "luma:revelo-neurips-2026-sydney-dinner", "sydney:180205", "atlanta:137579"],
    // reach: authors of papers on agent harnesses, verification, office agents, long-horizon memory, coding agents (bge-m3 ≥ 0.6)
    reach: { total: 37210, people: 520, papers: 78, venues: [{ venue: "Sydney", people: 367 }, { venue: "Atlanta", people: 132 }, { venue: "Paris", people: 25 }], mine: [] },
  },
  // 11-22, test account for the mail test (the user named him/her with an address). 黄泽远 Zeyuan (Zayne) Huang: ISCAS / UCAS HCI lab (SketchGPT UIST 2025, SpeechMirror VIS 2023), NeurIPS 2026 co-author of ST-Bridge (person 557821); Alibaba and 阿里星 are what the inviter said.
  // Items quote their own pages with sources; inviter-stated items say so. Not checked by the user yet: confirm before any mail.
  zayne: {
    name: "泽远 Zayne",
    call: "Zayne",
    theme: ["#121315", "#16171E", "#232036"],
    institution: "Alibaba Group",
    facets: {
      // what they look for here: written by the inviter for the test (11-22, the user: "可以给他们编造2-3个 只要比较符合场景")
      intent: [
        { en: "Multimodal HCI", zh: "多模态交互", g: "pen", q: "Researchers designing sketch, speech and gesture interfaces for LLMs.", from: "whoever invited you", u: "" },
        { en: "Intent understanding", zh: "意图理解", g: "search", q: "People working on inferring user intent from multimodal input.", from: "whoever invited you", u: "" },
        { en: "Lab to industry", zh: "从实验室到产业", g: "rocket", q: "PhDs moving from academia into industry labs.", from: "whoever invited you", u: "" },
      ],
      interest: [
        { en: "Sketch + LLM", zh: "草图交互大模型", g: "pen", q: "We propose SketchGPT, a novel interaction paradigm that integrates sketch and speech input", from: "SketchGPT, UIST 2025", u: "https://zaynehuang.github.io/SketchGPT/" },
        { en: "Sketches as intent", zh: "草图表达意图", g: "bulb", q: "Sketches offer a powerful medium for articulating creative ideas and user intentions", from: "SketchGPT, UIST 2025", u: "https://zaynehuang.github.io/SketchGPT/" },
        { en: "Public speaking", zh: "演讲分析", g: "mic", q: "Online speakers are facing unique challenges in engaging with remote audiences.", from: "SpeechMirror, VIS 2023", u: "https://arxiv.org/abs/2309.05091" },
        { en: "Sketch-text retrieval", zh: "草图文本检索", g: "search", q: "Sketch-Text image retrieval aims to find natural images using both free-hand sketches and text descriptions.", from: "ST-Bridge, NeurIPS 2026", u: "https://neurips.cc/virtual/2026/poster/153362" },
      ],
      taste: [

      ],
      tools: [
        { name: "Chain-of-Thought", g: "knot", q: "Using Chain-of-Thought techniques for temporal and semantic alignment", from: "SketchGPT, UIST 2025", u: "https://zaynehuang.github.io/SketchGPT/" },
      ],
      skills: [
        { en: "Visual analytics", zh: "多模态可视分析", g: "chart", q: "SpeechMirror: A Multimodal Visual Analytics System for Personalized Reflection of Online Public Speaking Effectiveness", from: "VIS 2023, first author", u: "https://arxiv.org/abs/2309.05091" },
        { en: "Multi-agent LLMs", zh: "多智能体", g: "people", q: "a multi-agent framework that infers user intentions within context and generates executable context-sensitive and toolkit-aware feedback", from: "SketchGPT, UIST 2025", u: "https://zaynehuang.github.io/SketchGPT/" },
        { en: "User studies", zh: "用户研究", g: "flask", q: "User studies demonstrate that SketchGPT significantly outperforms unimodal manipulation approaches", from: "SketchGPT, UIST 2025", u: "https://zaynehuang.github.io/SketchGPT/" },
        { en: "Alibaba Star", zh: "阿里星", g: "medal", q: "阿里星", from: "whoever invited you", u: "" },
      ],
    },
    sources: {
      "https://zaynehuang.github.io/SketchGPT/": { title: "SketchGPT: A Sketch-based Multimodal Interface for Application-Agnostic LLM Interaction", site: "Project page" },
      "https://arxiv.org/abs/2309.05091": { title: "SpeechMirror: A Multimodal Visual Analytics System for Personalized Reflection of Online Public Speaking Effectiveness", site: "arXiv" },
      "https://neurips.cc/virtual/2026/poster/153362": { title: "ST-Bridge: Bridging Sketch and Text with Large Language Models for Coarse-to-Fine Image Retrieval", site: "NeurIPS 2026" },
      "https://github.com/ZayneHuang": { title: "ZayneHuang", site: "GitHub" },
    },
    near: [
      { id: "564526", pid: "156794", en: "Turns a sketch into a scene without training", zh: "免训练地把草图变成场景", tags: [{ en: "Sketch", zh: "草图" }, { en: "Generation", zh: "生成" }] },
      { id: "451505", pid: "155890", en: "Sketch first, then paint: hierarchical RL for multimodal LLMs", zh: "先画草图再上色：多模态大模型的分层强化学习", tags: [{ en: "Sketch", zh: "草图" }, { en: "Multimodal", zh: "多模态" }] },
      { id: "504510", pid: "155365", en: "Grounds vague multimodal queries into intent with tools", zh: "借助工具把模糊的多模态请求落到意图", tags: [{ en: "Intent", zh: "意图" }, { en: "Multimodal", zh: "多模态" }] },
      { id: "524603", pid: "155244", en: "How supervision shapes text-to-CAD generation from intent", zh: "从意图生成 CAD 时监督方式的影响", tags: [{ en: "Intent", zh: "意图" }, { en: "Design tools", zh: "设计工具" }] },
      { id: "413168", pid: "139324", en: "An interactive egocentric benchmark for tool-using agents", zh: "第一视角交互的工具型 agent 评测", tags: [{ en: "Agents", zh: "Agent" }, { en: "Multimodal", zh: "多模态" }] },
    ],
    // bot "zayne" in neurips-2026 on the test relay, unlisted until confirmed
    wanted: "Z72YSSYU",
    layout: { all: {"intent:0": [0.582, 0.08], "intent:1": [0.498, 0.301], "intent:2": [0.297, 0.92], "interest:0": [0.449, 0.427], "interest:1": [0.212, 0.208], "interest:2": [0.517, 0.764], "interest:3": [0.08, 0.386], "skills:0": [0.397, 0.162], "skills:1": [0.92, 0.2], "skills:2": [0.096, 0.79], "skills:3": [0.331, 0.794], "tools:0": [0.325, 0.668]}, pub: {"interest:0": [0.447, 0.361], "interest:1": [0.225, 0.143], "interest:2": [0.516, 0.853], "interest:3": [0.08, 0.378], "skills:0": [0.41, 0.08], "skills:1": [0.92, 0.135], "skills:2": [0.101, 0.892], "skills:3": [0.331, 0.92], "tools:0": [0.324, 0.794]} },
    events: ["sydney:137512", "luma:bafr55ap", "sydney:180210", "luma:odyssey-ifi6", "paris:137627"],
    // reach: authors of papers on human–AI interaction, multimodal (sketch/speech/gesture) interaction, AI visual analytics,
    // user studies of AI assistants (bge-m3 ≥ 0.58; 11-22, the user agreed to a wider topic than sketch alone)
    reach: { total: 37210, people: 465, papers: 68, venues: [{ venue: "Sydney", people: 300 }, { venue: "Atlanta", people: 128 }, { venue: "Paris", people: 45 }], mine: [] },
  },
  // 11-22, test account for the mail test (the user named him/her with an address). 孙路毅 Sun Luyi: no public page found; the card holds only what the inviter said (QA engineer at QwenWork).
  // Items quote their own pages with sources; inviter-stated items say so. Not checked by the user yet: confirm before any mail.
  luyi: {
    name: "路毅 Luyi",
    call: "Luyi",
    theme: ["#121315", "#141A18", "#1B2A24"],
    institution: "千问办公 QwenWork · Alibaba Group",
    facets: {
      // what they look for here: written by the inviter for the test (11-22, the user: "可以给他们编造2-3个 只要比较符合场景")
      intent: [
        { en: "Agent evaluation", zh: "Agent 评测", g: "chart", q: "Researchers building benchmarks and evals for LLM agents.", from: "whoever invited you", u: "" },
        { en: "LLM test automation", zh: "LLM 自动化测试", g: "flask", q: "People using LLMs to generate tests and find bugs.", from: "whoever invited you", u: "" },
        { en: "QA for AI products", zh: "AI 产品质量", g: "shield", q: "Engineers who run quality processes for AI apps in production.", from: "whoever invited you", u: "" },
      ],
      interest: [

      ],
      taste: [

      ],
      tools: [

      ],
      skills: [
        { en: "QA engineer", zh: "QA 工程师", g: "flask", q: "现在在 QwenWork，是个 QA 工程师", from: "whoever invited you", u: "" },
      ],
    },
    sources: {

    },
    near: [
      { id: "532679", pid: "139444", en: "Can LLM agents diagnose bugs in distributed systems?", zh: "LLM agent 能否诊断分布式系统的 bug", tags: [{ en: "Debugging", zh: "调试" }, { en: "QA", zh: "质量" }] },
      { id: "524579", pid: "138947", en: "Tests LLMs on system testing by synthesizing directed inputs", zh: "用定向输入合成评测 LLM 的系统测试能力", tags: [{ en: "Testing", zh: "测试" }, { en: "ISCAS", zh: "中科院软件所" }] },
      { id: "534186", pid: "139835", en: "Benchmarks agents on troubleshooting broken software environments", zh: "评测 agent 排查软件环境故障", tags: [{ en: "Troubleshooting", zh: "排障" }, { en: "QA", zh: "质量" }] },
      { id: "530629", pid: "139002", en: "An automated benchmark for AI code review", zh: "自动化的 AI 代码评审基准", tags: [{ en: "Code review", zh: "代码评审" }, { en: "QA", zh: "质量" }] },
      { id: "485530", pid: "155551", en: "Can developers catch an AI agent sabotaging code?", zh: "开发者能否发现 AI agent 暗中破坏代码", tags: [{ en: "Agent risk", zh: "Agent 风险" }, { en: "Review", zh: "评审" }] },
    ],
    // bot "luyi" in neurips-2026 on the test relay, unlisted until confirmed
    wanted: "LRQTAG84",
    layout: { all: {"intent:0": [0.92, 0.77], "intent:1": [0.62, 0.92], "intent:2": [0.155, 0.08], "skills:0": [0.08, 0.876]}, pub: {"skills:0": [0.5, 0.5]} },
    events: ["sydney:137488", "luma:whdzlte4", "atlanta:137581", "luma:h88d5x3l", "sydney:137500"],
    // reach: authors of papers on LLM agents for testing, QA and reliability (bge-m3 ≥ 0.6)
    reach: { total: 37210, people: 162, papers: 25, venues: [{ venue: "Sydney", people: 101 }, { venue: "Atlanta", people: 42 }, { venue: "Paris", people: 20 }], mine: [] },
  },
  // 11-22, test account for the mail test (the user named him/her with an address). 孟庆玮 Meng Qingwei: the card holds only what the inviter said (security engineer at QwenWork); GitHub w4ter0 (security forks, an MCP auth demo) is a likely but unconfirmed match and is not on the card.
  // Items quote their own pages with sources; inviter-stated items say so. Not checked by the user yet: confirm before any mail.
  qingwei: {
    name: "庆玮 Qingwei",
    call: "Qingwei",
    theme: ["#121315", "#1A1515", "#2A1C1C"],
    institution: "千问办公 QwenWork · Alibaba Group",
    facets: {
      // what they look for here: written by the inviter for the test (11-22, the user: "可以给他们编造2-3个 只要比较符合场景")
      intent: [
        { en: "Agent security", zh: "Agent 安全", g: "shield", q: "Researchers on prompt injection, tool misuse and MCP security.", from: "whoever invited you", u: "" },
        { en: "Red teamers", zh: "红队", g: "search", q: "People who red-team frontier models and agent products.", from: "whoever invited you", u: "" },
        { en: "CTF night", zh: "CTF 之夜", g: "gamepad", q: "Security folks up for a CTF night.", from: "whoever invited you", u: "" },
      ],
      // his GitHub w4ter0 (same handle as his mail; the user confirmed it is his, 11-22)
      interest: [
        { en: "Mobile app security", zh: "移动安全", g: "shield", q: "Vulnerable Android application for developers and security enthusiasts to learn about Android insecurities", from: "His GitHub (fork of Android-InsecureBankv2)", u: "https://github.com/w4ter0/Android-InsecureBankv2" },
        { en: "Agent / MCP security", zh: "Agent·MCP 安全", g: "agent", q: "mcp_auth_demo", from: "His GitHub repo", u: "https://github.com/w4ter0/mcp_auth_demo" },
        { en: "Bug bounty", zh: "漏洞赏金", g: "search", q: "My bug bounty notes", from: "His GitHub (fork of bounty-notes)", u: "https://github.com/w4ter0/bounty-notes" },
      ],
      taste: [

      ],
      tools: [
        { name: "Frida", g: "code", q: "hooker是一个基于frida实现的逆向工具包", from: "His GitHub (fork of hooker)", u: "https://github.com/w4ter0/hooker" },
      ],
      skills: [
        { en: "Security engineer", zh: "安全工程师", g: "shield", q: "这个人是安全工程师，现在也在 QwenWork", from: "whoever invited you", u: "" },
      ],
    },
    sources: {
      "https://github.com/w4ter0": { title: "w4ter0", site: "GitHub" },
      "https://github.com/w4ter0/Android-InsecureBankv2": { title: "Android-InsecureBankv2", site: "GitHub" },
      "https://github.com/w4ter0/mcp_auth_demo": { title: "mcp_auth_demo", site: "GitHub" },
      "https://github.com/w4ter0/bounty-notes": { title: "bounty-notes", site: "GitHub" },
      "https://github.com/w4ter0/hooker": { title: "hooker", site: "GitHub" },
    },
    near: [
      { id: "495633", pid: "139261", en: "Measures how agents fall to attacks hidden in skill files", zh: "衡量 agent 被技能文件攻击的程度", tags: [{ en: "Agent security", zh: "Agent 安全" }, { en: "Skills", zh: "技能" }] },
      { id: "510838", pid: "151564", en: "Tool-calling agents under realistic MCP faults", zh: "真实 MCP 故障下的工具调用 agent", tags: [{ en: "MCP", zh: "MCP" }, { en: "Reliability", zh: "可靠性" }] },
      { id: "525003", pid: "139257", en: "Builds prompt-injection benchmarks from any agent benchmark", zh: "从任意 agent 基准构造提示注入测试", tags: [{ en: "Prompt injection", zh: "提示注入" }, { en: "Benchmarks", zh: "基准" }] },
      { id: "525748", pid: "138882", en: "Real-world prompt injection in AI-powered CI/CD pipelines", zh: "AI 驱动 CI/CD 里的真实提示注入", tags: [{ en: "Supply chain", zh: "供应链" }, { en: "Prompt injection", zh: "提示注入" }] },
      { id: "476189", pid: "148398", en: "Cross-user poisoning in multi-user collaborative agents", zh: "多用户协作 agent 的跨用户投毒", tags: [{ en: "Multi-tenant", zh: "多租户" }, { en: "Agent security", zh: "Agent 安全" }] },
      { id: "534600", pid: "140064", en: "LLM apps need systematic threat monitoring", zh: "LLM 应用需要系统化威胁监测", tags: [{ en: "Threat monitoring", zh: "威胁监测" }, { en: "Ops", zh: "运维" }] },
    ],
    // bot "qingwei" in neurips-2026 on the test relay, unlisted until confirmed
    wanted: "QSR3EJG9",
    layout: { all: {"intent:0": [0.92, 0.512], "intent:1": [0.844, 0.08], "intent:2": [0.519, 0.587], "interest:0": [0.722, 0.342], "interest:1": [0.866, 0.206], "interest:2": [0.547, 0.92], "skills:0": [0.603, 0.216], "tools:0": [0.08, 0.778]}, pub: {"interest:0": [0.765, 0.273], "interest:1": [0.92, 0.08], "interest:2": [0.576, 0.92], "skills:0": [0.639, 0.147], "tools:0": [0.08, 0.761]} },
    events: ["sydney:137500", "luma:h88d5x3l", "paris:137614", "sydney:137488", "luma:a9fnug18"],
    // reach: authors of papers on agent security, prompt injection, MCP faults (bge-m3 ≥ 0.6)
    reach: { total: 37210, people: 92, papers: 17, venues: [{ venue: "Sydney", people: 57 }, { venue: "Atlanta", people: 20 }, { venue: "Paris", people: 16 }], mine: [] },
  },
  // 11-23, test account for the mail test: 戴峥, nickname 纳塔 Natalie, a security product manager at Alibaba (the user: "纳塔 Natalie
  // 是安全产品，大家觉得她是知识百科 多啦A梦。非常给力靠谱 没有更多上下文就这样吧"). No public page of hers was found; every item is what the
  // inviter said, and the intents were written for the test.
  natalie: {
    name: "纳塔 Natalie",
    call: "Natalie",
    theme: ["#121315", "#17151C", "#28203A"],
    institution: "Alibaba Group",
    facets: {
      intent: [
        { en: "AI security products", zh: "AI 安全产品", g: "shield", q: "People building guardrails, content safety and data protection products for LLM apps.", from: "whoever invited you", u: "" },
        { en: "Agent security research", zh: "Agent 安全研究", g: "search", q: "Researchers on prompt injection, agent permissions and auditing.", from: "whoever invited you", u: "" },
        { en: "Research into product", zh: "研究落地产品", g: "rocket", q: "Researchers who want their security work to ship in real products.", from: "whoever invited you", u: "" },
      ],
      interest: [
      ],
      taste: [
        { en: "Doraemon", zh: "多啦A梦", g: "bulb", q: "大家觉得她是多啦A梦", from: "whoever invited you", u: "" },
        { en: "Walking encyclopedia", zh: "知识百科", g: "book", q: "大家觉得她是知识百科", from: "whoever invited you", u: "" },
      ],
      tools: [
      ],
      skills: [
        { en: "Security product", zh: "安全产品经理", g: "shield", q: "是个安全产品经理", from: "whoever invited you", u: "" },
        { en: "Reliable", zh: "给力靠谱", g: "medal", q: "非常给力靠谱", from: "whoever invited you", u: "" },
      ],
    },
    sources: {
    },
    near: [
      { id: "491513", pid: "154053", en: "Argues AI agents may always fall for prompt injections", zh: "论证 AI agent 可能永远躲不开提示注入", tags: [{ en: "Prompt injection", zh: "提示注入" }, { en: "Agent security", zh: "Agent 安全" }] },
      { id: "556676", pid: "152696", en: "Secures AI agents with information-flow control, at Microsoft", zh: "用信息流控制保护 AI agent（微软）", tags: [{ en: "Agent security", zh: "Agent 安全" }, { en: "Product", zh: "产品" }] },
      { id: "380333", pid: "155134", en: "System-level security for computer-use agents", zh: "电脑操作 agent 的系统级安全", tags: [{ en: "Computer use", zh: "电脑操作" }, { en: "Agent security", zh: "Agent 安全" }] },
      { id: "186576", pid: "140106", en: "Agent security is a systems problem, from Google", zh: "Agent 安全是系统问题（Google）", tags: [{ en: "Systems", zh: "系统" }, { en: "Agent security", zh: "Agent 安全" }] },
      { id: "396736", pid: "150501", en: "Masks untrusted content for web agents, with guarantees", zh: "为网页 agent 屏蔽不可信内容，并给出保证", tags: [{ en: "Web agents", zh: "网页 Agent" }, { en: "Guardrails", zh: "护栏" }] },
      { id: "378661", pid: "152544", en: "Extracts private information from LLM usage insights", zh: "从 LLM 使用洞察里提取隐私信息", tags: [{ en: "Privacy", zh: "隐私" }, { en: "Data leakage", zh: "数据泄露" }] },
    ],
    // bot "natalie" in neurips-2026 on the test relay, unlisted until confirmed
    wanted: "N23B2ZYV",
    layout: { all: {"intent:0": [0.92, 0.263], "intent:1": [0.771, 0.805], "intent:2": [0.529, 0.788], "taste:0": [0.08, 0.104], "taste:1": [0.265, 0.08], "skills:0": [0.557, 0.59], "skills:1": [0.465, 0.92]}, pub: {"taste:0": [0.08, 0.102], "taste:1": [0.322, 0.08], "skills:0": [0.92, 0.583], "skills:1": [0.751, 0.92]} },
    events: ["sydney:137500", "luma:h88d5x3l", "sydney:180233", "sydney:180201", "sydney:137497"],
    // reach: authors of the 129 papers on guardrails, prompt injection, jailbreaks, agent security, red teaming, content safety, data leakage (full-text match)
    reach: { total: 37210, people: 634, papers: 129, venues: [{ venue: "Sydney", people: 480 }, { venue: "Atlanta", people: 98 }, { venue: "Paris", people: 64 }], mine: [] },
  },
  // 11-23, test account for the mail test: 束骏亮 Junliang Shu, CTO of QwenWork (the user). Items quote his own words in Sept 2026
  // interviews (the press calls him 副总裁、产研负责人) and the Feysh funding news; CTO and the intents are what the inviter said.
  // Earlier: CTO of MuleRun; founder of 蜚语安全 Feysh (code security, Corax); SJTU PhD, GoSSIP security papers 2014–2018.
  junliang: {
    name: "骏亮 Junliang",
    call: "Junliang",
    theme: ["#121413", "#161D19", "#1E2E25"],
    institution: "千问办公 QwenWork · Alibaba Group",
    facets: {
      intent: [
        { en: "Enterprise context research", zh: "企业上下文研究", g: "search", q: "Researchers working on context and retrieval for enterprise agents.", from: "whoever invited you", u: "" },
        { en: "Agent-ready data", zh: "Agent 友好数据", g: "layers", q: "People designing data structures that agents can explore step by step.", from: "whoever invited you", u: "" },
        { en: "Security researchers", zh: "安全研究者", g: "shield", q: "Security researchers, where he started: program analysis and Android security.", from: "whoever invited you", u: "" },
      ],
      interest: [
        { en: "Context for agents", zh: "Agent 上下文", g: "agent", q: "我们内部反复强调一句话：上下文就是一切。", from: "Jiemian interview, Sept 2026", u: "https://m.jiemian.com/article/15131716.html" },
        { en: "Context infrastructure", zh: "企业上下文基建", g: "layers", q: "说得直接一点，这就是新时代的数据基建，像数据库一样，只是还没有像数据库那样标准化。", from: "Jiemian interview, Sept 2026", u: "https://m.jiemian.com/article/15131716.html" },
        { en: "Finding what matters", zh: "海量数据中找相关", g: "search", q: "只要模型的上下文和注意力不是无限的，怎么从海量数据里找出与当前任务直接相关的部分，并组织成AI能一步步探索的数据结构，就永远是最重要的事情。", from: "21st Century Business Herald, 2026-09-24", u: "https://m.sfccn.com/2026/9-24/zMMDE1MThfMjI1MjEzMg.html" },
        { en: "Enterprise AI", zh: "企业 AI 落地", g: "briefcase", q: "真正的AI 能力要发挥价值、产生生产力的价值，还是在企业内部。", from: "36Kr, 2026-09-23", u: "https://eu.36kr.com/zh/p/3995632780202121" },
        { en: "Hardware as context", zh: "硬件即上下文入口", g: "chip", q: "只要一款硬件能够带来不同的上下文，或者为用户提供不同的交互界面，我们都愿意与之合作。", from: "Time Finance via ifeng, 2026-09-27", u: "https://finance.ifeng.com/c/8wkyJdERO80" },
      ],
      taste: [
        { en: "Ship first", zh: "先开船边开边修", g: "rocket", q: "我们的态度跟创业时一样，先把船开出去，哪怕是个破船，可以一边开一边修，重要的是先出发。", from: "Jiemian interview, Sept 2026", u: "https://m.jiemian.com/article/15131716.html" },
        { en: "Customers over buzz", zh: "客户选择优先", g: "people", q: "客户的选择是第一位的，而不是声量。", from: "Jiemian interview, Sept 2026", u: "https://m.jiemian.com/article/15131716.html" },
        { en: "Context has an owner", zh: "上下文属于主体", g: "pin", q: "上下文是跟着主体走的，个人有个人的上下文，企业有企业的上下文，它与你使用哪个Agent产品是解耦的。", from: "Jiemian interview, Sept 2026", u: "https://m.jiemian.com/article/15131716.html" },
        { en: "Race still open", zh: "赛局未定", g: "gauge", q: "这场竞争才刚刚开始，我们现在看不到任何一个赢家的出现。", from: "21st Century Business Herald, 2026-09-24", u: "https://m.sfccn.com/2026/9-24/zMMDE1MThfMjI1MjEzMg.html" },
      ],
      tools: [
        { name: "Corax", g: "shield", q: "针对这些不同场景，我们会提供具备不同特点的引擎。", from: "On Corax, Feysh's code-security platform he founded (Cyzone, 2023)", u: "https://finance.sina.cn/stock/vcpe/2023-01-31/detail-imyczzpu6933283.d.html" },
      ],
      skills: [
        { en: "CTO", zh: "CTO", g: "medal", q: "千问办公 CTO", from: "whoever invited you", u: "" },
        { en: "Agent-ready structures", zh: "Agent 友好结构", g: "cube", q: "目标不是做一张新的表，而是做出AI友好、Agent开箱即用的结构。", from: "Jiemian interview, Sept 2026", u: "https://m.jiemian.com/article/15131716.html" },
        { en: "AI product pricing", zh: "AI 产品定价", g: "coin", q: "今天大家愿意为模型付钱，因为模型贵、稀缺，不愿意为软件付钱，因为软件同质化、没有稀缺性。", from: "Jiemian interview, Sept 2026", u: "https://m.jiemian.com/article/15131716.html" },
        { en: "Enterprise segments", zh: "企业客户分层", g: "chart", q: "中小型客户更多关注这个东西是不是足够有性价比、是不是足够好用；但中大型客户关心足不足够安全、能不能被我所控、能不能做深度定制化。", from: "36Kr, 2026-09-23", u: "https://eu.36kr.com/zh/p/3995632780202121" },
      ],
    },
    sources: {
      "https://m.jiemian.com/article/15131716.html": { title: "对话千问办公副总裁束骏亮：Agent的核心取决于给他多少上下文", site: "Jiemian" },
      "https://m.sfccn.com/2026/9-24/zMMDE1MThfMjI1MjEzMg.html": { title: "对话千问办公束骏亮：AI办公的赛点还没到，上下文才是护城河", site: "21st Century Business Herald" },
      "https://eu.36kr.com/zh/p/3995632780202121": { title: "阿里陈宇森「受命」100天：改变、硬件与上下文", site: "36Kr" },
      "https://finance.ifeng.com/c/8wkyJdERO80": { title: "接棒百天，90后CEO陈宇森打出两张牌，千问办公能否在“欣欣向荣的混乱”中站稳？", site: "ifeng" },
      "https://finance.sina.cn/stock/vcpe/2023-01-31/detail-imyczzpu6933283.d.html": { title: "蜚语安全完成Pre-A轮融资，红华繁星网安天使基金投资", site: "Sina Finance" },
    },
    near: [
      { id: "67868", pid: "151711", en: "Builds agents for IT enterprise diagnostics at IBM", zh: "在 IBM 做企业 IT 诊断 agent", tags: [{ en: "Enterprise agents", zh: "企业级 Agent" }, { en: "North America", zh: "北美" }] },
      { id: "524254", pid: "154336", en: "A context map that agents reuse over the same documents", zh: "让 agent 在同一批文档上复用的上下文地图", tags: [{ en: "Agent context", zh: "Agent 上下文" }, { en: "MIT", zh: "MIT" }] },
      { id: "404740", pid: "152398", en: "Manages an agent's context like a git repository", zh: "像 git 仓库一样管理 agent 的上下文", tags: [{ en: "Agent context", zh: "Agent 上下文" }, { en: "Oxford", zh: "牛津" }] },
      { id: "524956", pid: "150607", en: "Agent memory beyond RAG: retrieval by decoupling and aggregation", zh: "超越 RAG 的 agent 记忆检索", tags: [{ en: "Retrieval", zh: "检索" }, { en: "Memory", zh: "记忆" }] },
      { id: "558249", pid: "153611", en: "Long-horizon agentic search: search more, think less", zh: "长程 agent 搜索：多搜少想", tags: [{ en: "Search", zh: "搜索" }, { en: "Efficiency", zh: "效率" }] },
      { id: "511455", pid: "139253", en: "A contamination-aware benchmark for Rust vulnerabilities", zh: "面向 Rust 漏洞、防污染的基准", tags: [{ en: "Code security", zh: "代码安全" }, { en: "Static analysis", zh: "静态分析" }] },
    ],
    // bot "junliang" in neurips-2026 on the test relay, unlisted until confirmed
    wanted: "JHCAP4F4",
    layout: { all: {"intent:0": [0.92, 0.42], "intent:1": [0.591, 0.4], "intent:2": [0.593, 0.912], "interest:0": [0.845, 0.657], "interest:1": [0.08, 0.355], "interest:2": [0.495, 0.66], "interest:3": [0.593, 0.526], "interest:4": [0.503, 0.08], "taste:0": [0.153, 0.651], "taste:1": [0.514, 0.786], "taste:2": [0.755, 0.371], "taste:3": [0.334, 0.661], "skills:0": [0.426, 0.408], "skills:1": [0.412, 0.534], "skills:2": [0.412, 0.92], "skills:3": [0.676, 0.652], "tools:0": [0.245, 0.367]}, pub: {"interest:0": [0.92, 0.642], "interest:1": [0.08, 0.357], "interest:2": [0.521, 0.666], "interest:3": [0.732, 0.539], "interest:4": [0.491, 0.08], "taste:0": [0.152, 0.654], "taste:1": [0.575, 0.792], "taste:2": [0.846, 0.375], "taste:3": [0.337, 0.623], "skills:0": [0.524, 0.414], "skills:1": [0.547, 0.54], "skills:2": [0.519, 0.92], "skills:3": [0.706, 0.666], "tools:0": [0.265, 0.37]} },
    events: ["sydney:137523", "luma:whdzlte4", "sydney:180215", "luma:revelo-neurips-2026-sydney-dinner", "atlanta:137572", "sydney:137500"],
    // reach: authors of papers on enterprise context for agents, retrieval under limited context, LLMs for code security (bge-m3 ≥ 0.6)
    reach: { total: 37210, people: 204, papers: 26, venues: [{ venue: "Sydney", people: 150 }, { venue: "Atlanta", people: 54 }], mine: [] },
  },
  // 11-23, a SIM persona for the dialogue eval (the user: "出200组连续对话的测试集"): fictional, not a real person; its
  // bot on the test relay is unlisted and never shown to anyone
  simmira: {
    name: "Mira (sim)",
    call: "Mira",
    theme: ["#121315", "#14181F", "#1A2233"],
    institution: "Sim University (test persona)",
    facets: {
      intent: [
        { en: "Agent memory collaborators", zh: "Agent 记忆合作者", g: "search", q: "Researchers working on memory for long-horizon LLM agents to collaborate with.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Research internship", zh: "暑期研究实习", g: "briefcase", q: "A summer research internship at an industry lab.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Karaoke night", zh: "卡拉 OK 之夜", g: "mic", q: "People up for a karaoke night in Sydney.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      interest: [
        { en: "Agent memory", zh: "Agent 记忆", g: "layers", q: "Memory for long-horizon LLM agents.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Long-horizon agents", zh: "长程 Agent", g: "agent", q: "Agents that work over hours and many steps.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      taste: [
        { en: "Climbing", zh: "攀岩", g: "mountain", q: "Bouldering on weekends.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Bubble tea", zh: "奶茶", g: "coffee", q: "Always finds the bubble tea shop first.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      tools: [
        { name: "PyTorch", g: "code", q: "Most experiments are in PyTorch.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      skills: [
        { en: "RL for LLMs", zh: "LLM 强化学习", g: "chart", q: "Training agents with reinforcement learning.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
    },
    sources: {
    },
    near: [
      { id: "232979", pid: "152297", en: "Scales long-horizon language agents with adaptive inference control", zh: "用自适应推理控制扩展长程语言 agent", tags: [{ en: "Long-horizon", zh: "长程" }, { en: "Agents", zh: "Agent" }] },
      { id: "556245", pid: "152449", en: "Fair credit assignment for memory-augmented agents", zh: "记忆增强 agent 的公平信用分配", tags: [{ en: "Agent memory", zh: "Agent 记忆" }, { en: "RL", zh: "强化学习" }] },
      { id: "524956", pid: "150607", en: "Agent memory beyond RAG", zh: "超越 RAG 的 agent 记忆", tags: [{ en: "Agent memory", zh: "Agent 记忆" }, { en: "Retrieval", zh: "检索" }] },
      { id: "534472", pid: "139997", en: "Long-horizon agency belongs in the harness", zh: "长程能力应放进 harness", tags: [{ en: "Harness", zh: "Harness" }, { en: "Context", zh: "上下文" }] },
    ],
    wanted: "SQ9UF6ZW",
    layout: { all: {"intent:0": [0.898, 0.08], "intent:1": [0.404, 0.669], "intent:2": [0.08, 0.85], "interest:0": [0.714, 0.165], "interest:1": [0.507, 0.126], "taste:0": [0.107, 0.724], "taste:1": [0.292, 0.795], "skills:0": [0.92, 0.92], "tools:0": [0.162, 0.251]}, pub: {"interest:0": [0.728, 0.12], "interest:1": [0.499, 0.08], "taste:0": [0.08, 0.755], "taste:1": [0.265, 0.789], "skills:0": [0.92, 0.92], "tools:0": [0.15, 0.216]} },
    events: ["sydney:137488", "luma:whdzlte4", "sydney:180228", "luma:hxduf68y"],
    reach: { total: 37210, people: 380, papers: 40, venues: [{ venue: "Sydney", people: 250 }, { venue: "Atlanta", people: 90 }, { venue: "Paris", people: 40 }], mine: [] },
  },
  // 11-23, a SIM persona for the dialogue eval (the user: "出200组连续对话的测试集"): fictional, not a real person; its
  // bot on the test relay is unlisted and never shown to anyone
  simdaniel: {
    name: "Daniel (sim)",
    call: "Daniel",
    theme: ["#121315", "#1A1715", "#2E241C"],
    institution: "Sim Robotics (test persona)",
    facets: {
      intent: [
        { en: "Hire RL engineers", zh: "招 RL 工程师", g: "briefcase", q: "RL and robot-learning researchers to hire.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Embodied AI investors", zh: "具身智能投资人", g: "coin", q: "Investors in embodied AI and robotics.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Morning run club", zh: "晨跑", g: "plane", q: "A morning run club in Atlanta.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      interest: [
        { en: "Robot learning", zh: "机器人学习", g: "cube", q: "Learning policies for real robots.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Sim-to-real", zh: "仿真到现实", g: "layers", q: "Transferring policies from simulation to hardware.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      taste: [
        { en: "Trail running", zh: "越野跑", g: "mountain", q: "Trail runs before work.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      tools: [
        { name: "ROS 2", g: "code", q: "Robots run on ROS 2.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { name: "MuJoCo", g: "cube", q: "Simulation in MuJoCo.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      skills: [
        { en: "Engineering management", zh: "工程管理", g: "people", q: "Leads a team of 12 robotics engineers.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
    },
    sources: {
    },
    near: [
      { id: "203260", pid: "156741", en: "Continual robot learning via language-guided skills", zh: "语言引导技能的持续机器人学习", tags: [{ en: "Robot learning", zh: "机器人学习" }, { en: "Atlanta", zh: "亚特兰大" }] },
      { id: "391896", pid: "154005", en: "Multi-objective RL with routed ensembles", zh: "路由集成的多目标强化学习", tags: [{ en: "RL", zh: "强化学习" }, { en: "Atlanta", zh: "亚特兰大" }] },
      { id: "523675", pid: "155463", en: "Control first, robustness next for visual RL", zh: "视觉强化学习：先控制后鲁棒", tags: [{ en: "Visual RL", zh: "视觉 RL" }, { en: "Robots", zh: "机器人" }] },
      { id: "557457", pid: "153130", en: "Refining robot policies via skill distribution alignment", zh: "通过技能分布对齐改进机器人策略", tags: [{ en: "Robot policies", zh: "机器人策略" }, { en: "Skills", zh: "技能" }] },
    ],
    wanted: "SVN4VX8M",
    layout: { all: {"intent:0": [0.92, 0.617], "intent:1": [0.295, 0.204], "intent:2": [0.534, 0.565], "interest:0": [0.826, 0.92], "interest:1": [0.48, 0.209], "taste:0": [0.444, 0.691], "skills:0": [0.633, 0.08], "tools:0": [0.08, 0.54], "tools:1": [0.11, 0.121]}, pub: {"interest:0": [0.92, 0.92], "interest:1": [0.517, 0.204], "taste:0": [0.488, 0.671], "skills:0": [0.702, 0.08], "tools:0": [0.08, 0.536], "tools:1": [0.133, 0.118]} },
    events: ["atlanta:137581", "luma:revelo-neurips-2026-atlanta-dinner", "atlanta:137579", "luma:48vcqp6k"],
    reach: { total: 37210, people: 520, papers: 60, venues: [{ venue: "Atlanta", people: 210 }, { venue: "Sydney", people: 250 }, { venue: "Paris", people: 60 }], mine: [] },
  },
  // 11-23, a SIM persona for the week-long eval (the user: "模拟下用户用一周，和很多人建联"): fictional, not a real person;
  // its bot on the test relay is unlisted, and QUIET_SENDERS keeps its knocks from reaching anyone real
  simsuyan: {
    name: "苏妍 Su Yan (sim)",
    call: "苏妍",
    theme: ["#121315", "#17151A", "#271F2E"],
    institution: "Sim HCI Lab (test persona)",
    facets: {
      intent: [
        { en: "Co-writing collaborators", zh: "人机协作写作合作者", g: "search", q: "HCI researchers on human-AI co-writing to collaborate with.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Trust calibration study partners", zh: "信任校准研究伙伴", g: "people", q: "People running user studies on trust in AI assistants.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Paris museum walk", zh: "巴黎博物馆散步", g: "map", q: "Someone for a museum walk in Paris.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      interest: [
        { en: "Human-AI co-writing", zh: "人机协作写作", g: "pen", q: "How people write together with language models.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Trust calibration", zh: "信任校准", g: "scale", q: "When people over- or under-trust AI suggestions.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      taste: [
        { en: "Film photography", zh: "胶片摄影", g: "camera", q: "Shoots on film around the city.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      tools: [
        { name: "Figma", g: "pen", q: "Designs study interfaces in Figma.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      skills: [
        { en: "User studies", zh: "用户研究", g: "people", q: "Runs lab and field studies with writers.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
    },
    sources: {
    },
    near: [
    ],
    wanted: "STVAC7UC",
    events: [],
    reach: { total: 37210, people: 90, papers: 12, venues: [{ venue: "Paris", people: 90 }], mine: [] },
  },
  // 11-23, a SIM persona for the week-long eval (the user: "模拟下用户用一周，和很多人建联"): fictional, not a real person;
  // its bot on the test relay is unlisted, and QUIET_SENDERS keeps its knocks from reaching anyone real
  simkai: {
    name: "周凯 Kai Zhou (sim)",
    call: "Kai",
    theme: ["#121315", "#15181A", "#1C2A2E"],
    institution: "Sim Safety Institute (test persona)",
    facets: {
      intent: [
        { en: "Agent safety evaluators", zh: "Agent 安全评测者", g: "search", q: "People building safety evaluations for LLM agents.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Red-teaming partners", zh: "红队合作伙伴", g: "shield", q: "Red-teamers for tool-using agents.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Sydney harbour run", zh: "悉尼海港晨跑", g: "plane", q: "A morning run along the harbour.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      interest: [
        { en: "Agent safety", zh: "Agent 安全", g: "shield", q: "Safety of agents that use tools and browse.", from: "whoever invited you (sim persona for the eval)", u: "" },
        { en: "Prompt injection", zh: "提示注入", g: "layers", q: "Defences against prompt injection in agents.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      taste: [
        { en: "Hotpot", zh: "火锅", g: "coffee", q: "Will find a hotpot place in any city.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      tools: [
        { name: "Inspect", g: "code", q: "Writes evals in Inspect.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
      skills: [
        { en: "Eval engineering", zh: "评测工程", g: "chart", q: "Builds and runs large eval suites.", from: "whoever invited you (sim persona for the eval)", u: "" },
      ],
    },
    sources: {
    },
    near: [
    ],
    wanted: "SEL9AAPW",
    events: [],
    reach: { total: 37210, people: 160, papers: 20, venues: [{ venue: "Sydney", people: 160 }], mine: [] },
  },  // 11-25, a TEST person for the Mutual round trip (interface + networking): invented, not a real person; its bot is only in
  // networking's closed node conn-test on staging (never in a NeurIPS asker's find), and QUIET_SENDERS holds its knocks to anyone else
  simconna: {
    name: "Test person A (sim)",
    call: "A",
    theme: ["#121315", "#15181F", "#1B2440"],
    institution: "Conn Test Lab (test persona)",
    facets: {
      intent: [
        { en: "Meet test person B", zh: "认识测试人 B", g: "search", q: "The other test person, for the knock and accept round trip.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
      ],
      interest: [
        { en: "Test sync", zh: "Test sync", g: "layers", q: "Test sync.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
        { en: "Test badges", zh: "Test badges", g: "chart", q: "Test badges.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
      ],
      taste: [
        { en: "Test tea", zh: "Test tea", g: "coffee", q: "Test tea.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
      ],
      tools: [],
      skills: [],
    },
    sources: {
    },
    near: [
    ],
    wanted: "CONNATEST",
    events: [],
    reach: { total: 0, people: 0, papers: 0, venues: [], mine: [] },
  },
  // 11-25, a TEST person for the Mutual round trip (interface + networking): invented, not a real person; its bot is only in
  // networking's closed node conn-test on staging (never in a NeurIPS asker's find), and QUIET_SENDERS holds its knocks to anyone else
  simconnb: {
    name: "Test person B (sim)",
    call: "B",
    theme: ["#121315", "#18151F", "#2E1C40"],
    institution: "Conn Test Lab (test persona)",
    facets: {
      intent: [
        { en: "Meet test person A", zh: "认识测试人 A", g: "search", q: "The other test person, for the knock and accept round trip.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
      ],
      interest: [
        { en: "Test cards", zh: "Test cards", g: "layers", q: "Test cards.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
        { en: "Test states", zh: "Test states", g: "chart", q: "Test states.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
      ],
      taste: [
        { en: "Test coffee", zh: "Test coffee", g: "coffee", q: "Test coffee.", from: "whoever invited you (test person, invented for the Mutual round trip)", u: "" },
      ],
      tools: [],
      skills: [],
    },
    sources: {
    },
    near: [
    ],
    wanted: "CONNBTEST",
    events: [],
    reach: { total: 0, people: 0, papers: 0, venues: [], mine: [] },
  },
  // 11-28, the user's own TEST address on staging (the user: "开一个最新版本的测试账号，用这个 dreaming 模式…就用我的上下文";
  // "我的上下文就是 i.and.bot"; "就是 peng.neu.rip"): words from his i.and.bot resume and persona only; relay bot "peng", not his real account
  peng: {
    name: "衣鹏 Yi Peng",
    call: "Peng",
    theme: ["#121315", "#16181D", "#22263A"],
    institution: "a network",
    facets: {
      intent: [
        { en: "Agent context builders", zh: "做 Agent 上下文的人", g: "layers", q: "Dense Context — 1M-hr video & audio, 200K sources, 50K chunks/indices", from: "i.and.bot (resume)", u: "https://i.and.bot" },
        { en: "Personalized LLMs", zh: "个性化大模型", g: "agent", q: "Personalized LLM — An on-device comedian sparked billions in stock inflows", from: "i.and.bot (resume)", u: "https://i.and.bot" },
        { en: "Alignment data", zh: "对齐数据", g: "shield", q: "Toxic Alignment — Expert-in-loop and top-ranked value alignment dataset (150K samples, 20K+ downloads)", from: "i.and.bot (resume)", u: "https://i.and.bot" },
      ],
      interest: [
        { en: "Dense start", zh: "密集启动", g: "chart", q: "Dense start > cold start: my playbook taking products and creators from 0 to 1.", from: "i.and.bot (resume)", u: "https://i.and.bot" },
        { en: "Social network dynamics", zh: "社交网络动力学", g: "globe", q: "Translated TED Chairman's book on global social network dynamics (Infectious Generosity, 2025)", from: "i.and.bot (resume)", u: "https://i.and.bot" },
        { en: "One-person companies", zh: "一人公司", g: "briefcase", q: "Co-initiated first one-person company community in China (Honghub)", from: "i.and.bot (resume)", u: "https://i.and.bot" },
      ],
      taste: [
        { en: "Hand-drip coffee", zh: "手冲咖啡", g: "coffee", q: "Hand-dripping and brewing coffee, Roasting various beans", from: "i.and.bot (persona)", u: "https://i.and.bot" },
        { en: "Steph Curry", zh: "库里", g: "globe", q: "Watch a Steph Curry game", from: "i.and.bot (persona)", u: "https://i.and.bot" },
        { en: "Spicy food", zh: "吃辣", g: "bowl", q: "Eating spicy cuisine", from: "i.and.bot (persona)", u: "https://i.and.bot" },
      ],
      tools: [
        { name: "Claude Code", g: "code", q: "Unified interface across product, ops, and content (via Cursor, MCP, Claude Code)", from: "i.and.bot (resume)", u: "https://i.and.bot" },
      ],
      skills: [
        { en: "AI product", zh: "AI 产品", g: "agent", q: "What turned me into an AI PM two months before ChatGPT took off.", from: "i.and.bot (resume)", u: "https://i.and.bot" },
        { en: "Growth", zh: "增长", g: "chart", q: "Not funnels. Reactors.", from: "i.and.bot (resume)", u: "https://i.and.bot" },
      ],
    },
    sources: {
    },
    near: [
    ],
    wanted: "SSMCBVQR",
    events: [],
    reach: { total: 0, people: 0, papers: 0, venues: [], mine: [] },
  },
};

// the handle a host stands for (11-29, walk 1.3, the user: "这不是一个正常创建用户功能么", "我所有那些支持的网址都应该这样吧，只要
// 他选了 handle 之后"): <handle> on any address the settings page offers (context.html's sfx list), a handle the relay takes
// (handles.js HANDLE: a letter, then 2–23 letters, digits or dashes) or one with a profile above; the site's own hosts never
// are. Whether such a handle exists is the worker's to ask (profileOf), not this
// and.bot (11-29, the user: "and.bot 也加入可选域名") is listed for the label rule only: <handle>.and.bot is the relay's agent
// address (A2A card and calls) and the zone carries Cloudflare for SaaS, so no route sends it here until that is agreed
// a person who shows their own existing page on their address instead of the scene page (11-30, the user: "我要么就上i.and.bot
// 这个原始页面吧…peng.insta.gent直接复刻这个页面呗"): handle -> that page's origin, served as it is on their non-neu.rip addresses
export const OWN_PAGES = { peng: "https://i.and.bot" };
export const HANDLE_DOMAINS = ["neu.rip", "insta.gent", "insta.moi", "neurips.bio", "instagt.me", "and.bot"];
// never a handle: the relay's reserved names (relink-relay/live/index.js RESERVED) and every name the address zones already
// use (DNS, 11-29: neu.rip img/hk/mail/search/send/rsend/simconn, and.bot hub/aie-origin/cf-bounce/edgeonereclaim…)
export const SITE_HOSTS = new Set(["i", "api", "www", "relink", "relay", "mail", "find", "lab", "onepager", "relay-cn", "saas-fallback", "news", "dian", "oral", "zone", "lw", "connect", "hello", "luckily", "tabbit", "tabbit-staging", "tabbit-test", "tab-popup", "catalyst", "anb", "aie", "33", "1terminal", "join", "admin", "andbot", "bot", "help", "support", "official", "archive", "system", "test", "login", "signin", "signup", "account", "accounts", "billing", "pay", "payment", "security", "verify", "status", "docs", "blog", "team", "staff", "root", "cdn", "static", "assets", "app", "apps", "dashboard", "console", "auth", "oauth", "sso", "mcp", "a2a", "agent", "agents", "registry", "home", "about", "contact", "press", "legal", "privacy", "terms", "abuse", "postmaster", "webmaster", "noreply", "hub", "aie-origin", "search", "img", "hk", "send", "rsend", "simconn", "cf-bounce", "edgeonereclaim", "option"]);
// Local profiles can use existing Registry handles of up to 30 characters.
// The event host keeps its own admission policy.
export const profileHost = (host, personal = false) => {
  const m = String(host || "").toLowerCase().match(/^([a-z0-9-]{2,30})\.([a-z0-9.-]+)$/);
  if (!m || !HANDLE_DOMAINS.includes(m[2]) || SITE_HOSTS.has(m[1])) return null;
  if (personal) return /^[a-z][a-z0-9-]{2,29}$/.test(m[1]) ? m[1] : null;
  return Object.hasOwn(PROFILES, m[1]) || /^[a-z][a-z0-9-]{2,23}$/.test(m[1]) ? m[1] : null;
};
