// Sample turns for the IM preview (build.mjs): the parts a turn hands each app's sender, as the relay produces them.
// Fictional people and texts.
export const DECK = "a1b2c3d4e5f60718";
export const PHOTO_TOKEN = "0123456789abcdef";
export const PEOPLE = [
  { handle: "mira-test", name: "Mira Chen", point: "做 agent 安全评测，在找能一起做红队数据的人" },
  { handle: "kai-test", name: "Kai Morgan", point: "Builds evaluation harnesses for coding agents" },
];
export const PROGRAMME = { "agent-memory": "Agent 的长期记忆 · 主会场 10:25", "eval-panel": "评测圆桌 · B 厅 11:10", welcome: "欢迎海报" };

export const SCENARIOS = [
  {
    title: "找人：两张人物卡",
    desc: "问“谁在做 agent 安全”，回答一句开场，两张人物卡（同一组），再一句收尾。",
    parts: [
      "找到两位可能适合你的人：",
      `[[img:/api/d/${DECK}/c0.jpg]] 这几位的自我介绍（左右滑）`,
      `[[img:/api/d/${DECK}/c1.jpg]]`,
      "想认识哪位，回复名字就行。",
    ],
  },
  {
    title: "问某个人：带格式和照片",
    desc: "问“Mira 最近在做什么”，回答里有加粗、列表和链接，最后附她的照片。",
    parts: [
      "@mira-test\n她最近在做 **agent 安全评测**，重点有两块：\n- 红队数据的自动生成\n- 工具调用的越权检测",
      "论文和代码在 https://example.org/mira-agent-safety还有一个演示视频。",
      `[[img:/api/p/${PHOTO_TOKEN}.jpg]]`,
    ],
  },
  {
    title: "回答里带议程图",
    desc: "回答提到两场分享，各附一张官方议程图，最后一行提示怎么看别的时段。",
    parts: [
      "正在讲和下一场：",
      "[[img:/program/zh/agent-memory.jpg]]",
      "[[img:/program/zh/eval-panel.jpg]]",
      "看别的时段或会场，发「下午」或「B 厅」。",
    ],
  },
  {
    title: "带选项的一步",
    desc: "入驻流程里的一步：一句问题，带两个选项；另有 2 条连接请求在等这个人处理。",
    parts: ["你的资料读好了。要现在创建你的 bot 吗？"],
    menu: [["ob|yes", "现在创建"], ["ob|later", "以后再说"]],
    waiting: 2,
  },
  {
    title: "长回答：标题、引用和多个链接",
    desc: "一段较长的 Markdown 回答，检查各渠道对标题、引用、行内代码和链接的处理。",
    parts: [
      "## 今天的三个建议\n1. 先去 B 厅听评测圆桌\n2. 午饭时找 @kai-test 聊 `eval harness`\n3. 下午把问题清单发给我",
      "> 圆桌 11:10 开始，提前 5 分钟到。",
      "资料：https://example.org/a_b 和 https://example.org/c",
    ],
  },
];
