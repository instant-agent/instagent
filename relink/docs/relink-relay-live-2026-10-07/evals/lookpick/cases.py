# Lookup-prediction cases: the question, who is asked, who else it is about, and per person the catalogue items the
# answer needs (must: groups of alternatives, at least one of each group) and items that are fine to fetch too (ok).
CASES = [
  ("j-skill", "jiachenliu", [], "你写过一篇劝大家别再造 agent 的文章，里面具体怎么说的？", {"jiachenliu": {"must": [["C6"]], "ok": ["C13", "C12"]}}),
  ("j-scireason", "jiachenliu", [], "Sci-Reasoning 这个数据集有多少篇论文、是怎么构建的？", {"jiachenliu": {"must": [["C9"]], "ok": ["C15"]}}),
  ("j-cv", "jiachenliu", [], "你读博前后都在哪些地方做过研究？", {"jiachenliu": {"must": [["C18"]], "ok": ["C16", "C12", "C15"]}}),
  ("j-autosci", "jiachenliu", [], "你怎么看完全自动化的 AI 科研？", {"jiachenliu": {"must": [["C5", "C4", "C3", "C20"]], "ok": ["C5", "C4", "C3", "C20", "C12", "C13", "C2", "C21", "C1", "C16"]}}),
  ("j-agenticrl", "jiachenliu", [], "Agentic RL 在系统层面有什么难点？", {"jiachenliu": {"must": [["C19"]], "ok": ["C7", "C10", "C17"]}}),
  ("j-hi", "jiachenliu", [], "嗨，最近怎么样？", {"jiachenliu": {"must": [], "ok": ["C12", "C16", "C1", "C14"]}}),
  ("m-p2a", "jiachengmiao", [], "Paper2Agent 是怎么把论文变成 agent 的？", {"jiachengmiao": {"must": [["C6"]], "ok": ["C4", "C3", "C5"]}}),
  ("m-pbench", "jiachengmiao", [], "Fisher-R1 里的 P-Bench 有多少个任务？", {"jiachengmiao": {"must": [["C1", "C10"]], "ok": ["C3", "C5"]}}),
  ("m-stats", "jiachengmiao", [], "你以前做过统计遗传学方面的方法吗？", {"jiachengmiao": {"must": [["C8", "C9"]], "ok": ["C5", "C4"]}}),
  ("s-crdt", "seonglaecho", [], "AgentRoom 用 CRDT 解决了什么问题？", {"seonglaecho": {"must": [["C1", "C2"]], "ok": ["C11", "C12"]}}),
  ("s-sae", "seonglaecho", [], "你在 SAE 单 token 特征上有什么发现？", {"seonglaecho": {"must": [["C13"]], "ok": ["C9", "C7", "C11", "C12", "C8"]}}),
  ("k-courses", "kentonishi", [], "你本科做过哪些课程项目？", {"kentonishi": {"must": [["C14", "C8", "C15", "C9"]], "ok": ["C13", "C12", "C5", "C4", "C10"]}}),
  ("k-pitch", "kentonishi", [], "torch-pitch-shift 支持 GPU 吗？", {"kentonishi": {"must": [["C17"]], "ok": ["C11", "C3"]}}),
  ("g-metr", "shashwatgoel", [], "你怎么看 METR 那张 horizon 图？", {"shashwatgoel": {"must": [["C3"]], "ok": ["C8", "C15", "C2"]}}),
  ("g-futuresim", "shashwatgoel", [], "FutureSim 是怎么防止模型提前知道答案的？", {"shashwatgoel": {"must": [["C1", "C6"]], "ok": ["C8", "C10"]}}),
  ("t-impute", "tongnie", [], "你都做过哪些交通数据补全的工作？", {"tongnie": {"must": [["C2", "C3", "C4"]], "ok": ["C8", "C9", "C6", "C7", "C12", "C10"]}}),
  ("r-length", "rishidesai", [], "SWE-Marathon 的任务有多长？", {"rishidesai": {"must": [["C1"]], "ok": ["C2", "C4"]}}),
  ("x-jj", "jiachenliu", ["jiachengmiao"], "你和 Jiacheng 都在做 AI 做科研，区别是什么？", {"jiachenliu": {"must": [["C1", "C20", "C2", "C21", "C16", "C5"]], "ok": ["C1", "C20", "C2", "C21", "C16", "C5", "C12", "C4", "C3", "C18"]}, "jiachengmiao": {"must": [["C6", "C1", "C10", "C5", "C3"]], "ok": ["C6", "C1", "C10", "C5", "C3", "C7", "C4"]}}),
  ("x-sj", "seonglaecho", ["jiachenliu"], "你的多 agent 协作工作和 Jiachen 的 agent-native research 有什么关系？", {"seonglaecho": {"must": [["C1", "C2"]], "ok": ["C14", "C11", "C12", "C9"]}, "jiachenliu": {"must": [["C1", "C20"]], "ok": ["C16", "C12", "C17"]}}),
  ("x-gr", "shashwatgoel", ["rishidesai"], "你的 FutureSim 和 Rishi 的 SWE-Marathon 都是 benchmark，设计上有什么不同？", {"shashwatgoel": {"must": [["C1", "C6"]], "ok": ["C15", "C3", "C8", "C10"]}, "rishidesai": {"must": [["C1"]], "ok": ["C2", "C4"]}}),
  ("x-tk", "tongnie", ["kentonishi"], "你的 world model 对抗训练和 Kento 的物理序列模型泛化研究有什么联系？", {"tongnie": {"must": [["C1", "C5"]], "ok": ["C8", "C9", "C7"]}, "kentonishi": {"must": [["C1", "C7"]], "ok": ["C12"]}}),
]

BENCH = {"shashwatgoel": (["C1", "C6"], ["C15", "C3", "C8", "C10", "C2"]), "rishidesai": (["C1"], ["C2", "C4"]), "jiachenliu": (["C21", "C1"], ["C9", "C16", "C12", "C18"]), "jiachengmiao": (["C1", "C10"], ["C3", "C5"])}
SCI = {"jiachenliu": (["C5", "C4", "C3", "C20", "C21", "C2"], ["C1", "C12", "C13", "C16", "C19"]), "jiachengmiao": (["C1", "C10", "C6", "C7"], ["C3", "C5", "C4"]), "shashwatgoel": (["C5"], ["C4", "C8", "C1", "C6", "C10"])}
OOD = {"tongnie": (["C1", "C5"], ["C8", "C9", "C7"]), "kentonishi": (["C1", "C7"], ["C12"]), "seonglaecho": (["C16", "C15", "C9", "C11", "C13", "C12"], ["C7", "C8", "C1", "C2"])}
def group(tag, members, q, gold, others_needed):
    out = []
    for h in members:
        g = {}
        for m in members:
            must, ok = gold[m]
            # the asked person must have their own; the others' items are needed only when the question compares
            g[m] = {"must": [must] if (m == h or others_needed) else [], "ok": must + ok}
        out.append((f"{tag}-{h[:6]}", h, [m for m in members if m != h], q, g))
    return out
CASES += group("grp-bench", list(BENCH), "你们几个都做过 benchmark。你觉得你的 benchmark 和另外几位的最大不同是什么？", BENCH, True)
CASES += group("grp-sci", list(SCI), "你们几位都在做 AI for science，各自觉得 AI 自动做科研最难的是哪一步？", SCI, False)
CASES += group("grp-ood", list(OOD), "你们都关心模型遇到没见过的情况会出什么问题，各自的切入点是什么？", OOD, False)
