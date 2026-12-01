# Does the newest message go on with the recent rounds (True) or start something new (False)?
# Compares Jev on a short window (/admin/topictest) with the router's own new_topic (routetest, live path and Sonnet).
import json, os, subprocess, concurrent.futures as cf
K = open(os.path.expanduser("~/.config/relink/ops_key")).read().strip(); B = "https://relink-relay.luckily-app.workers.dev"
T = lambda w, t: {"from": w, "text": t}
peng = [T("user", "看看他对社交网络的理解吧"), T("yipeng", "Peng 对社交网络的理解贯穿了他多个阶段的工作……核心认知：慷慨是传播的底层逻辑……想深入哪个方向？\n[卡片] 独立作者平台 Substack 逆势 +170%，传统内容站全线下滑")]
rishi = [T("user", "@rishidesai SWE-Marathon 的任务有多长？"), T("rishidesai", "SWE-Marathon 的任务是 multi-hour 级别的，包括 library reproductions、full-stack product clones 和 MLE……")]
jiachen = [T("user", "介绍一下 Jiachen Liu"), T("jiachenliu", "我在做 agent-native research artifacts，把论文变成 agent 能直接用的研究产物……"), T("user", "那篇论文用了什么方法？"), T("jiachenliu", "核心是把论文拆成可执行的研究步骤和数据……")]
find = [T("user", "有没有做 agent memory 的人？"), T("find", "1. Seonglae Cho …\n2. Kento Nishi …\n3. Tong Nie …")]
tong = [T("user", "@tongnie AWM 的对抗训练是怎么做的？"), T("tongnie", "两阶段：先让 world model 当对手，再冻住它训练 planner……\n[卡片] 两阶段 self-play / 同一模型切换 role / robust best response")]
haoyang = [T("user", "@haoyangsu @minkikang 你们怎么用小模型做动作决策？"), T("find", "@haoyangsu JevSpawn……@minkikang Mid-Harness……")]
shash = [T("user", "@shashwatgoel 你怎么看 METR 那张 horizon 图？"), T("shashwatgoel", "样本太少：1-4 小时区间只有 14 个样本……"), T("user", "FutureSim 是怎么评测的？"), T("shashwatgoel", "按时间顺序回放真实新闻……")]
kento = [T("user", "@kentonishi 你的论文发现了什么？"), T("kentonishi", "生成式序列模型每条轨迹单看都合理，但聚合的物理量分布会漂移……")]
CASES = [
  ("peng-why", peng, "为什么会这样呢", True), ("peng-card", peng, "独立作者平台 Substack 逆势 +170%，传统内容站全线下滑", True),
  ("peng-other", peng, "Shashwat 最近在做什么", False), ("rishi-it", rishi, "那它和 SWE-bench 比最大的差别是什么？", True),
  ("jiachen-life", jiachen, "你平时工作之外喜欢做什么？", False), ("jiachen-switch", jiachen, "那 Jiacheng 呢？", True),
  ("find-pick", find, "2", True), ("find-new", find, "有没有做 RL 的女生？", False), ("tong-food", tong, "推荐几家上海好吃的火锅", False),
  ("tong-card", tong, "第二张卡片里的 role 切换是什么意思？", True), ("haoyang-draw", haoyang, "这些方法要么做几张图", True),
  ("shash-back", shash, "回到刚才 METR 那个图，样本到底有多少？", True), ("kento-robot", kento, "这个结论在机器人上也成立吗？", True),
  ("find-postdoc", find, "我想找个做 CV 的博后", False), ("kento-new", kento, "帮我找找做多模态检索的人", False)]
def post(path, body):
    out = subprocess.run(["curl", "-s", "-m", "120", "-X", "POST", B + path, "-H", f"x-relay-key: {K}", "-H", "content-type: application/json", "-d", json.dumps(body, ensure_ascii=False)], capture_output=True, text=True).stdout
    try: return json.loads(out)
    except Exception: return {}
def run(c):
    name, log, q, want = c
    active = next((l["from"] for l in reversed(log) if l["from"] not in ("user", "find")), None)
    route = {"log": [{**l, "seg": 1} for l in log], "active": active, "last": log[-1]["from"], "seg": 1, "topics": {"1": log[0]["text"][:30]}}
    if log[-1]["from"] == "find": route["finder"] = {"query": "做 agent memory 的人", "shown": ["seonglaecho", "kentonishi", "tongnie"]}
    j = post("/admin/topictest", {"text": q, "route": route})
    s = (post("/admin/routetest", {"text": q, "route": route, "model": "anthropic/claude-sonnet-5.5"}).get("decision") or {})
    return name, want, j.get("goes_on"), j.get("ms_total"), s.get("new_topic")
with cf.ThreadPoolExecutor(5) as ex: R = list(ex.map(run, CASES))
ok_j = ok_j_def = ok_s = 0
for name, want, p, ms, nt in R:
    jev = p is not None and p >= 0.5; jev_def = p is not None and p >= 0.35   # unsure counts as going on
    sonnet = nt is not None and not nt
    ok_j += jev == want; ok_j_def += jev_def == want; ok_s += sonnet == want
    print(f"  {name:<15} want {'go on' if want else 'new  '} | Jev {p} ({ms} ms) {'ok' if jev_def == want else 'WRONG'} | Sonnet new_topic={nt} {'ok' if sonnet == want else 'WRONG'}")
print(f"Jev (>=0.5 goes on): {ok_j}/{len(R)} | Jev (>=0.35 goes on, unsure = go on): {ok_j_def}/{len(R)} | Sonnet router: {ok_s}/{len(R)}")
