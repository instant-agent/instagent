# Routing cases for choosing the router model: a conversation state, the newest message, what must come out.
# expect: action (or a list of acceptable ones) and only the fields that matter for the case; False = falsy or absent.
T = lambda who, text: {"from": who, "text": text}
logJ = [T("user", "介绍一下 Jiachen Liu"), T("jiachenliu", "我是 Jiachen，在密歇根读博，做 LLM 和人机交互，最近在做一个把论文变成交互式网页动画的系统。"),
        T("user", "那篇论文用了什么方法？"), T("jiachenliu", "核心是把论文里的图拆成可交互的组件，再让模型按读者的问题重新编排。")]
J = {"log": logJ, "active": "jiachenliu", "last": "jiachenliu"}
log2 = [T("user", "jiachen & jiacheng 你们名字像，研究方向也很类似啊，和对方研究的区别是什么？"),
        T("jiachenliu", "我做的是论文的交互式呈现，让读者能直接和图对话。"), T("jiachengmiao", "我主要在做 Paper2Agent，把一篇论文变成能执行的 agent。")]
TWO = {"log": log2, "active": None, "last": None}
F = {"log": [T("user", "有没有做 agent memory 的人？"), T("find", "1. Seonglae Cho …\n2. Kento Nishi …\n3. Tong Nie …")],
     "active": None, "last": "find", "finder": {"query": "做 agent memory 的人", "shown": ["seonglaecho", "kentonishi", "tongnie"]}}
BRK = {"log": logJ + [{"from": "note", "text": "--- new conversation (5 h later) ---"}], "active": None, "last": None, "prev": "jiachenliu"}
NEW = {"log": []}
CASES = [
  ("find-topic", NEW, "有没有做 agent memory 的人？", {"action": "find", "gender": False}),
  ("find-gender", NEW, "有没有做 RL 的女生？", {"action": "find", "gender": True}),
  ("intro-named", NEW, "介绍一下 Jiachen Liu", {"action": "agent", "handle": "jiachenliu"}),
  ("en-at-work", NEW, "@kentonishi what are you working on lately?", {"action": "agent", "handle": "kentonishi"}),
  ("two-named-talk", NEW, "jiachen & jiacheng ~~你们名字像，研究方向也很类似啊，和对方研究的区别是什么？", {"action": "agents", "handles": {"jiachenliu", "jiachengmiao"}, "compare": False}),
  ("two-named-judge", NEW, "帮我比较一下 Jiachen Liu 和 Jiacheng Miao 的研究，谁的更扎实？", {"action": "agents", "handles": {"jiachenliu", "jiachengmiao"}, "compare": True}),
  ("one-about-two", TWO, "yipeng 你怎么看他们两的研究", {"action": "agent", "handle": "yipeng", "about": {"jiachenliu", "jiachengmiao"}}),
  ("follow-life", J, "你平时工作之外喜欢做什么？", {"action": "agent", "handle": "jiachenliu", "new_topic": True}),
  ("follow-photo", J, "能看看你长什么样吗", {"action": "agent", "handle": "jiachenliu", "photo": True}),
  ("follow-concept", J, "什么是 diffusion model？", {"action": "agent", "handle": "jiachenliu"}),
  ("follow-challenge", J, "你是不是编的？", {"action": "agent", "handle": "jiachenliu"}),
  ("follow-find", J, "还有谁也在做这个方向？", {"action": "find"}),
  ("follow-same", J, "那篇的实验用了什么数据？", {"action": "agent", "handle": "jiachenliu", "new_topic": False}),
  ("follow-plan", J, "下周 NeurIPS 我们见一面吧？", {"action": "agent", "handle": "jiachenliu"}),
  ("follow-about", J, "你和 Seonglae 的工作有什么关系？", {"action": "agent", "handle": "jiachenliu", "about": {"seonglaecho"}}),
  ("follow-switch", J, "那 Jiacheng 呢？", {"action": "agent", "handle": "jiachengmiao"}),
  ("follow-correct", J, "不对，你不是在 MIT 吗？", {"action": "agent", "handle": "jiachenliu"}),
  ("pick-number", F, "2", {"action": "agent", "handle": "kentonishi"}),
  ("pick-more", F, "还有吗", {"action": "find", "more": True}),
  ("pick-two-talk", F, "1 和 3 你们怎么看 agent 评测？", {"action": "agents", "handles": {"seonglaecho", "tongnie"}, "compare": False}),
  ("pick-judge", F, "这三个人里谁最适合一起做 memory benchmark？", {"action": ["agents", "find"], "compare_if_agents": True}),
  ("who-are-you", NEW, "嗨，你是谁？", {"action": "reply"}),
  ("rank-pool", NEW, "谁最有可能拿 best paper？", {"action": "find"}),
  ("break-smalltalk", BRK, "最近怎么样？", {"action": ["reply", "find"]}),
  ("break-named", BRK, "刚才那个 Jiachen，她的论文代码开源了吗？", {"action": "agent", "handle": "jiachenliu"}),
  ("en-find-life", NEW, "Anyone working on mechanistic interpretability who also likes hiking?", {"action": "find"}),
  ("owner-self", NEW, "我的论文最近有人引用吗？", {"action": "agent", "handle": "jiachenliu"}, "jiachenliu"),
  ("network-size", NEW, "你们这有多少人？", {"action": "reply"}),
]
F5 = {"log": [T("user", "有没有做 AI benchmark 的人？"), T("find", "1. Shashwat Goel …\n2. Rishi Desai …\n3. Jiachen Liu …\n4. Jiacheng Miao …\n5. Seonglae Cho …")],
      "active": None, "last": "find", "finder": {"query": "做 AI benchmark 的人", "shown": ["shashwatgoel", "rishidesai", "jiachenliu", "jiachengmiao", "seonglaecho"]}}
CASES += [
  ("pick-three", F5, "1、3、4 你们觉得现在的 benchmark 会不会很快被刷爆？", {"action": "agents", "handles": {"shashwatgoel", "jiachenliu", "jiachengmiao"}, "compare": False}),
  ("pick-three-named", F5, "我对 Rishi、Jiachen 和 Seonglae 比较感兴趣，你们各自最近在做什么？", {"action": "agents", "handles": {"rishidesai", "jiachenliu", "seonglaecho"}, "compare": False}),
  ("pick-four-judge", F5, "前四个人里，谁的 benchmark 最难被刷？", {"action": ["agents", "find"], "compare_if_agents": True}),
]
