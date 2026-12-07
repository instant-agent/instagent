# [www.neu.rip](https://www.neu.rip/?utm_source=github)

https://github.com/user-attachments/assets/4991cef7-85c9-4ebd-9f4d-eea92dbf3694

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/home/neurips-2026-by-area-dark.svg">
  <img src="docs/home/neurips-2026-by-area-light.svg" width="100%" alt="NeurIPS 2026, by area">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/home/sampling-stacks-dark.svg">
  <img src="docs/home/sampling-stacks-light.svg" width="100%" alt="Sampling Stacks">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/home/log-clustering-dark.webp">
  <img src="docs/home/log-clustering-light.webp" width="100%" alt="Log clustering">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/home/design-patterns-modules-dark.svg">
  <img src="docs/home/design-patterns-modules-light.svg" width="100%" alt="Design Patterns: Modules">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/home/design-patterns-one-message-through-the-agent-dark.svg">
  <img src="docs/home/design-patterns-one-message-through-the-agent-light.svg" width="100%" alt="Design Patterns: One message through the agent">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/home/whats-next-dark.webp">
  <img src="docs/home/whats-next-light.webp" width="100%" alt="What’s Next">
</picture>

## instagent

NeurIPS (kinds of networks) isn’t just for the loudest

Agent isn’t just overloaded with tasks;

it loops in intent, interest, and taste

### Idea

Last December I read Jasmine Sun’s Substack post [“🌻 how to party like an AI researcher”](https://jasmi.news/p/neurips-2025), from San Diego: the after-parties left minds saturated.

A month ago at AI Engineer Shanghai, Latent Space’s conference, I unboxed demo with about 1,050 attendees: they tap, fill in, and chat out 600+ curated agents, about 200,000 tokens for each mutual pair.

As an intj non-stem solo builder, I spent the whole event hot-fixing and never set foot in the hall. Yet I met about ten people, agent developers among them, and interviewed two candidates, without swapping a single business card.

Okay so, signals above the hype

### Kits

- **Instant agent & container.** Your meaningful context (work, intent, interests, life), automatically kept up to date, with you deciding who sees what.
- **Out**: intent · interest · taste · stack · skill.
- **In**: who is looking for me · who wants to meet me · feedback on my expertise, intent and interests.

The network is not in this repo yet: it is in a small invite-only test, open mainly to NeurIPS 2026 attendees.

### Patterns

| Folder | What it does |
| --- | --- |
| [context](context/) | Cohabits with your text, files and links, and keeps a draft until you confirm: your context |
| [interface](interface/) | Personal page link in bio. Now open to visitors. |
| [instagent](instagent/) | The agent itself: keeps your context and who may see what, knows who is asking, one conversation across the page, chat apps, MCP and A2A |
| [model-gateway](model-gateway/) | Any OpenAI-compatible API (DeepSeek, Qwen, …), OpenRouter or Amazon Bedrock, set by MODEL_PROVIDER, MODEL_BASE_URL and an API key. Coming: evals across model types, from SOTA to dense to flash, and a set of methods for less AI slop and hallucination. |
| [connector](connector/) | Composio MCP (Gmail, Google Calendar, Outlook) · Luma MCP · ICS calendar links (Google, Outlook, Apple) |
| [card](card/) | Everyone’s pulling cards, and everyone’s getting pulled. Your profile and answers as player cards, ready to trade |

Setup, channels and publishing: [AGENTS.md](AGENTS.md).

### Authors

@101Peng · @QiShaoXuan · @tomqiaozc · @sakuralFA · @w4ter0


## Refs & Kudos

We drew on recent research in agent networks, agent orchestration and multi-agent systems. Thanks to all of these authors, and especially to those who gave us great feedback at NeurIPS 2026.

- Jasmine Sun ([X @jasminewsun](https://x.com/jasminewsun)), [“🌻 how to party like an AI researcher”](https://jasmi.news/p/neurips-2025)

### Agents that trade, negotiate and deliberate 🤝

- [Economy of Minds: Emerging Multi-Agent Intelligence with Economic Interactions](https://openreview.net/forum?id=jS2FYvg2Y1): Zhenting Qi ([GitHub @zhentingqi](https://github.com/zhentingqi)), Ao Qu, Huangyuan Su, Chenyu Wang, Yu Yao, Han Zheng, Kushal Chattopadhyay, Guowei Xu, Zihan Wang, Weirui Ye, Vijay Janapa Reddi ([X @profvjreddi](https://x.com/profvjreddi)), Ju Li, Paul Liang, Hima Lakkaraju ([GitHub @himalakkaraju](https://github.com/himalakkaraju) · [X @hima_lakkaraju](https://x.com/hima_lakkaraju)), Sham Kakade, Yilun Du ([X @du_yilun](https://x.com/du_yilun))
- [From Chats to Markets: AgenticPay for LLM-Powered Negotiation in Multi-Agent Commerce](https://openreview.net/forum?id=BjCh5p36da): Xianyang Liu, Shangding Gu, Fan Xu, Manxi Wu, Boyi Li, Jun Wang ([X @seawan](https://x.com/seawan)), Costas J Spanos, Dawn Song ([X @dawnsongtweets](https://x.com/dawnsongtweets))
- [PieArena: Ranking and Profiling Language Agents in Realistic Negotiation Scenarios](https://openreview.net/forum?id=sODMs3VRWj): Chris Zhu, Sasha Cui, Will S Dufallo, Runzhi Jin, Zhen Xu, Linjun Zhang ([X @linjunz_stat](https://x.com/linjunz_stat)), Daylian M Cain
- [Belief Engine: Configurable Stance Dynamics for Multi-Agent LLM Deliberation](https://openreview.net/forum?id=bjQRVp4xRa): Joshua C Yang, Maurice Flechtner, Damian Dailisan, Michiel Bakker ([X @bakkermichiel](https://x.com/bakkermichiel))
- [CoffeeBench: A Benchmark for Long-Horizon Strategic Decision-Making in Multi-Agent Economies](https://openreview.net/forum?id=yTlqnsbF9X): Issa Sugiura, Daichi Hattori, Kazuo Araragi, Keita Ogawa, Shota Onose, Taro Makino, Teppei Usuki, Takashi Ishida ([GitHub @takashiishida](https://github.com/takashiishida))
- [DEBATE: A Large-Scale Benchmark for Evaluating Opinion Dynamics in Role-Playing LLM Agents](https://openreview.net/forum?id=qfFstz92T6): Yun-Shiuan Chuang, Ruixuan Tu, Chengtao Dai, You Li, Binwei Yao, Michael Tessler, Sijia Yang, Dhavan Shah, Robert Hawkins, Junjie Hu, Timothy T Rogers
- [When and Why Does Multi-Agent Debate Fail and Does It Really Underperform?](https://openreview.net/forum?id=N4agj1mm4n): Yongqiang Chen, Gang Niu ([GitHub @niug1984](https://github.com/niug1984)), James Cheng, Bo Han ([GitHub @bhanml](https://github.com/bhanml)), Masashi Sugiyama
- [Superplatforms Are Strategically Compelled to Counteract AI Agents](https://openreview.net/forum?id=IeXpXu7doj): Jianghao Lin, Jiachen Zhu, Zheli Zhou, Yunjia Xi, Weiwen Liu, Yong Yu, Weinan Zhang

### Safety: collusion, persuasion, hijacked workflows 🛡️

- [Colosseum: Auditing Collusion in Cooperative Multi-Agent Systems](https://openreview.net/forum?id=spCefvRCT6): Mason Nakamura ([X @MasonNaka](https://x.com/MasonNaka)), Abhinav Kumar, Saswat Das, Sahar Abdelnabi ([X @sahar_abdelnabi](https://x.com/sahar_abdelnabi)), Saaduddin Mahmud, Ferdinando Fioretto, Shlomo Zilberstein, Eugene Bagdasarian
- [Inter-Agent Influence: Evaluating Persuasion, Deception and Coercion in Multi-Agent Systems](https://openreview.net/forum?id=ziYeGq8OOt): Chandler Smith ([X @ChandlerDSmith](https://x.com/ChandlerDSmith)), Cecilia E Tilli, Qi Guo, Sophia Hatz, David Demitri Africa, Patricia Paskov, Christian Schroeder de Witt ([X @casdewitt](https://x.com/casdewitt)), Philip Torr, Lewis Hammond ([X @lrhammond](https://x.com/lrhammond))
- [FlowSteer: Prompt-Only Workflow Steering Exposes Planning-Time Vulnerabilities in Multi-Agent LLM Systems](https://openreview.net/forum?id=nJmiz6WjNX): Fanxiao Li, Jiaying Wu ([GitHub @jiayingwu19](https://github.com/jiayingwu19)), Tingchao Fu, Natasha Jaques ([X @natashajaques](https://x.com/natashajaques)), Wei Zhou, Min-Yen Kan
- [Harmless in Pieces, Harmful in Motion: Detecting Multi-Agent Jailbreaks](https://openreview.net/forum?id=H4BgVHh3ID): Vishal Pramanik, Maisha Maliha, Olivera Kotevska ([GitHub @okotevska](https://github.com/okotevska)), Nathaniel D Bastian, Susmit Jha, Sumit Kumar Jha
- [Stealth Apart, Harm Together: Skill Cascading Attacks on Skill-Based Agent Systems](https://openreview.net/forum?id=gP2hPTzpfh): Zihao Zhu ([GitHub @zihao-ai](https://github.com/zihao-ai)), Siwei Lyu, Adel Bibi, Baoyuan Wu

### Games and open-ended coordination 🎲

- [MindGames:A Multi-Agent Benchmark and Trajectory Dataset for Evaluating Social and Strategic Reasoning in LLMs](https://openreview.net/forum?id=4WI2wAgqbO): Kevin Wang ([GitHub @kevin-2017](https://github.com/kevin-2017)), Benjamin Kempinski, Anna C. M. Thöni, Xin Yuan Cheng, Jianzhu Yao, Benjamin Finch, Leon Guertler, Viraj Nadkarni, Yihan Jiang, Cheston Tan, Maria Polukarov, Pramod Viswanath ([X @viswanathpramod](https://x.com/viswanathpramod)), Leshem Choshen ([X @LChoshen](https://x.com/LChoshen)), Mathieu Lauriere, Tal Kachman, Zhangyang "Atlas" Wang
- [RuleSmith: Multi-Agent LLMs for Automated Game Balancing](https://openreview.net/forum?id=GDFl7AUtqB): Ziyao Zeng ([GitHub @adonis-galaxy](https://github.com/adonis-galaxy)), Hao Wang, Chen Liu ([GitHub @chenliu-1996](https://github.com/chenliu-1996)), Youheng Yao ([GitHub @lionelyao](https://github.com/lionelyao)), Jingcheng Ni, Tianyu Liu ([GitHub @helloworldlty](https://github.com/helloworldlty)), Xiatao Sun, Fengyu Yang, Chenyu You ([X @Charlesyooo1](https://x.com/Charlesyooo1)), Xiaofeng Liu, Daniel Rakita, Ronald Coifman, Yuval Kluger, Zhiwen Fan
- [Benchmarking Open-Ended Multi-Agent Coordination in Language Agents](https://openreview.net/forum?id=GjoyYpGTqL): Kale-ab Tessera, Andras Szecsenyi ([GitHub @aszecsenyi](https://github.com/aszecsenyi)), Cameron Barker, Alexander Rutherford, Davide Paglieri ([X @PaglieriDavide](https://x.com/PaglieriDavide)), Aidan Scannell, Henry Gouk, Elliot Crowley, Tim Rocktäschel ([X @_rockt](https://x.com/_rockt)), Amos Storkey
- [Training Generalizable Collaborative Agents via Strategic Risk Aversion](https://openreview.net/forum?id=YmGCdpjNNh): Chengrui Qu ([GitHub @crqu](https://github.com/crqu)), Yizhou Zhang, Nicolas Lanzetti, Eric Mazumdar
- [COOP$^2$: Defining, Observing, and Repairing Cooperation in LLM Multi-Agent Systems](https://openreview.net/forum?id=WWrTVADZAi): Hanqing Yang, Narjes Nourzad, Shiyu Chen, Marie Siew, Jingdi Chen, Carlee Joe-Wong
- [Social Interaction Breaks Replicate Independence in Controlled-Clone LLM Agents](https://openreview.net/forum?id=v48Q9Nsxcw): Yandan Zheng, Haoran Luo ([GitHub @lhrlab](https://github.com/lhrlab)), Anh Tuan Luu
- [ClinMAS: A Knowledge-Grounded Multi-Agent Simulation Framework for Evaluating Clinical Reasoning in LLMs](https://openreview.net/forum?id=kxtifbesla): Yuqi Tang, Jing Yu, Zichang Su, Kehua Feng, Zhihui Zhu, Libin Wang, Lei Liang, Qiang Zhang, Keyan Ding, Huajun Chen

### Learning to orchestrate teams 🎛️

- [Reward Modeling for Multi-Agent Orchestration](https://openreview.net/forum?id=9HnmEMnWjg): King Yeung Tsang, Zihao Zhao ([X @ZihaoZhao1](https://x.com/ZihaoZhao1)), Vishal Venkataramani, Haizhou Shi, Zixuan Ke ([X @KeZixuan](https://x.com/KeZixuan)), Semih Yavuz ([X @semih__yavuz](https://x.com/semih__yavuz)), Shafiq Joty ([X @JotyShafiq](https://x.com/JotyShafiq)), Hao Wang
- [Evolving Agent Teams](https://openreview.net/forum?id=NCRt7BmX5a): Shiyi Cao ([X @shiyi_c98](https://x.com/shiyi_c98)), Ziming Mao, Dacheng Li, Joseph Gonzalez, Ion Stoica ([X @istoica05](https://x.com/istoica05))
- [AgentGrad: Intervention-guided Prompt Optimization for Multi Agent Systems](https://openreview.net/forum?id=JxLeRbqs0Y): Jaewon Chu, jinwoo seo, Jaewon Cho, Jeehye Na, Yunyang Xiong, Youngdae Kim, Hyunwoo J. Kim ([X @hyunwoojkim](https://x.com/hyunwoojkim))
- [FlowMAS: Learning Multi-Agent Workflow Topology via Information-guided Generative Flow Network](https://openreview.net/forum?id=Q5E25NvUNs): Haitao Wang, Chenjing Liang, Haipeng Zhang, Jiawei Hu, SiCheng Wang, Songzhu Mei, Chenglu Wen, Siqi Shen, Cheng Wang
- [Integrating Strengths of Different Multi-Agent Workflows via Step-Aware Hybrid Topology Planning](https://openreview.net/forum?id=KvZcSEq1b8): Jingxuan Yu, Ju Jia, Yiqian Chen, Yuchong Chen, Cong Wu, Di Wu, Siqi Ma, Jie Gui
- [MoRSE: Task-Oriented Multi-Agent System with Mixture of Role-Subtask Experts](https://openreview.net/forum?id=7p7CMbiFxE): Peiwen Li ([GitHub @lpwpower](https://github.com/lpwpower)), Shiyang Zhang, Yangtian Zhang, Sizhuang He, David van Dijk, Rex Ying
- [SMART: Scalable Multi-Agent Role-conditioned  Teaming via LLM-free Tree Search](https://openreview.net/forum?id=mYzIBNy0LN): Runzhe Zhang ([GitHub @abcabdl](https://github.com/abcabdl)), Ning Li, Xingshan Zeng, Letian Chen, Yasheng Wang, Weinan Zhang, Yong Yu, Weiwen Liu
- [Unified Resource-Grounded Coordination Protocol for Orchestrator-Free Heterogeneous Multi-Agent Systems](https://openreview.net/forum?id=w2x7C7peAm): Vishal Pramanik, Maisha Maliha, Olivera Kotevska ([GitHub @okotevska](https://github.com/okotevska)), Arvind Ramanathan, Nathaniel D Bastian, Susmit Jha, Sumit Kumar Jha
- [Who Should Evolve? Uncertainty-Aware Role Bottleneck Inference for Multi-Agent LLM Training](https://openreview.net/forum?id=XONEq9blMw): Qiyu Qin, Yichen Li, Haozhao Wang, Tianzhe Xiao, Hao Zhou, Imran Razzak ([GitHub @imranrazzak](https://github.com/imranrazzak)), Ruixuan Li
- [RIGOR: Risk-Gated Topology Adaptation for Robust LLM Multi-Agent Reasoning](https://openreview.net/forum?id=3IhTtHSifz): Fengyuan Ran ([GitHub @periodblue](https://github.com/periodblue)), Yikuan Wang, Yanming Li, Wenjie Lu, Tongtong Wu, Senquan Yi, Yuheng Wang, Qiqi Lin, Yuxin Wu, Minghui Zhou, Naiqiang Tan, Li Shen

### Recursion, RL and collaboration theory 🔁

- [Recursive Multi-Agent Systems](https://openreview.net/forum?id=ML0KFwGcPG): Jiaru Zou, Rui Pan, Ruizhong Qiu, Pan Lu ([GitHub @lupantech](https://github.com/lupantech)), Shizhe Diao ([X @shizhediao](https://x.com/shizhediao)), Jindong Jiang, Hanghang Tong, Tong Zhang, Markus Buehler ([X @ProfBuehlerMIT](https://x.com/ProfBuehlerMIT)), Jingrui He ([X @jingruih](https://x.com/jingruih)), James Zou ([X @james_y_zou](https://x.com/james_y_zou))
- [Tool-Integrated Reasoning via Hierarchical Multi-Agent Reinforcement Learning](https://openreview.net/forum?id=tu0xIum8Fk): Yiwei Dai, Hengyi Cai, Yili Wang, Zexu Sun, Shuaiqiang Wang, Yuchen Li, Xin Wang, Yi Chang, Dawei Yin ([X @yindawei](https://x.com/yindawei))
- [Narrowing the Collaboration Gap, Probably](https://openreview.net/forum?id=50dMZu0zm0): Mirah Shi, Marcel Hussing, Natalie Collina, Ira Globus-Harris, Aaron Roth ([X @Aaroth](https://x.com/Aaroth)), Surbhi Goel
- [Dr. MAS: Stable Reinforcement Learning for Multi-Agent LLM Systems](https://openreview.net/forum?id=bLgNMclTCO): Lang Feng, Longtao Zheng, Shuo He, Fuxiang Zhang, Bo An
- [Bayes-Sufficient Compression Is Not Enough: How Communication Helps in Multi-Agent Systems?](https://openreview.net/forum?id=4MClMQl04u): Yi Xie, Zhanke Zhou, Yi Fan, Yong Ge, Bo Han ([GitHub @bhanml](https://github.com/bhanml)), Bo Liu
- [When Do Multi-Agent Systems Help? An Information Bottleneck Perspective](https://openreview.net/forum?id=ISYF5z5nK8): Wendi Yu, Lianhao Zhou, Xiangjue Dong, Sai S Barath, Declan Staunton, Byung-Jun Yoon, Xiaoning Qian, James Caverlee, Shuiwang Ji
- [The Scaling Laws of Skills in LLM Agent Systems](https://openreview.net/forum?id=k4BUc62CYf): Qiguang Chen, Qiming Yu, Yuhang Gu, Zhuoye Huang, Hanjing Li, Hongyu Liu, Simin Liu, Jinhao Liu, Dengyun Peng, Jiangyi Wang, Zheng Yan, Fanqing Meng, Ethan Qin, Carl Che, Mengkang Hu
- [Agent2World: Learning to Generate Symbolic World Models via Adaptive Multi-Agent Feedback](https://openreview.net/forum?id=5YAV5SEvXG): Mengkang Hu, Bowei Xia, Yuran Wu, Ailing Yu, Yude Zou, Qiguang Chen, Shijian Wang, Jiarui Jin, Kexin Li, Wenxiang Jiao, Yuan Lu, Ping Luo

### Knowing when multi-agent systems are wrong 📏

- [UMAS: System-Level Uncertainty Quantification for Multi-Agent LLM Systems](https://openreview.net/forum?id=z4D5fgtmEo): Hanwen Li ([GitHub @dby52-04](https://github.com/dby52-04)), Jinhao Duan, Xiaoshuang Shi, Yue Zhang, Tianlong Chen ([X @TianlongChen4](https://x.com/TianlongChen4)), Kaidi Xu, Chenxi Yuan
- [Sequential Probabilistic Uncertainty Estimation for Parallel Multi-Agent Reasoning Systems](https://openreview.net/forum?id=NRg4W8EzfT): Tunyu Zhang ([GitHub @tyrion58](https://github.com/tyrion58)), Zihao Zhao ([X @ZihaoZhao1](https://x.com/ZihaoZhao1)), Yusong Zhao, Haizhou Shi, Zhuohang Li, Haoxian Chen, Hao Wang, Dimitris Metaxas
- [Lean4Agent: Formal Modeling and Verification for Agent Workflow and Trajectory](https://openreview.net/forum?id=HBViYASFJz): Ruida Wang, Jerry Huang ([X @actuallyjerryh](https://x.com/actuallyjerryh)), Pengcheng Wang, Xuanqing Liu, Chris Kong, Tong Zhang
- [Beyond LLM-Based Reasoning: Lightweight GNNs for Agent Failure Attribution](https://openreview.net/forum?id=nw9eqYKGy0): Ting-Wei Li, Yuanchen Bei, Xiao Lin, Hanghang Tong
- [Youdunit: Single-Call Counterfactual Necessity in Multi-Agent LLM Systems](https://openreview.net/forum?id=Z2GhavtsII): Marissa Li, Stephanie Gao, Kenny Guo, Xingjian Li, William Chang, Goran Radanovic

### Making parallel agents fast ⚡

- [Optimize Once, Execute Fast: Latency-Aware Multi-Agent Workflow Learning for Recurrent Queries](https://openreview.net/forum?id=Bc8w5Uu2cF): Enpei Zhang, Feiyu Qu, Zheng Huang, Dawei Zhou, Elynn Chen, Yujun Yan ([X @Yujun_Yan93](https://x.com/Yujun_Yan93))
- [Towards Direct Latent-Space Synthesis for Parallel Branches in LLM-Agent Workflows](https://openreview.net/forum?id=Og5N7tTV6X): Shikun Liu, Mufei Li, Dongqi Fu ([X @DongqiFu_UIUC](https://x.com/DongqiFu_UIUC)), Haoyu Wang, Yinglong Xia, Hong Li, Hong Yan, Pan Li ([X @PanLi90769257](https://x.com/PanLi90769257))
- [When Parallelism Pays Off: Cohesion-Aware Task Partitioning for Multi-Agent Coding](https://openreview.net/forum?id=wYda526jWp): Xu Yang, Lunyiu Nie ([X @flitternie](https://x.com/flitternie)), Ethan Chandra, Stanislav Gannutin, Fangru Lin, Swarat Chaudhuri ([X @swarat](https://x.com/swarat))
- [FASD: Hardware Acceleration for Multi-AI-Agent Discussion](https://openreview.net/forum?id=z1Bfiyossy): Rui Chu, Kaiyuan Zhang, Antian Wang, Yingjie Lao
- [Rethinking Parallel Multi-Agent Systems: A Cost-Aware Framework for Efficient Coordination](https://openreview.net/forum?id=5ISO2WDCul): Yexiong Lin ([GitHub @yexionglin](https://github.com/yexionglin)), Shanshan Ye, Yu Yao, Zhen Fang ([GitHub @fang-zhen](https://github.com/fang-zhen)), Bo Han ([GitHub @bhanml](https://github.com/bhanml)), Tongliang Liu ([GitHub @tongliang-liu](https://github.com/tongliang-liu))
- [Spend Only What You Need: Defect-Aware Residual Coverage for Efficient Multi-Agent Reasoning](https://openreview.net/forum?id=aP2jpM9pME): Maisha Maliha, Dean F Hougen
- [KV-PRM: Efficient Process Reward Modeling via KV-Cache Transfer for Multi-Agent Test-Time Scaling](https://openreview.net/forum?id=gdMVW6Iny8): Peng Kuang, Haibo Jin, Xiaoyu Han, Yanli Wang, Xiaopeng Yuan, Ye Yu, Kaidi Xu, Haohan Wang

### Shared memory and state 🧠

- [GroupMemBench: Benchmarking LLM Agent Memory in Multi-Party Conversations](https://openreview.net/forum?id=j47R4xMYJL): Jingbo Yang, Henry Lai, Xiaowen Wang, Shiyu Chang ([X @CodeTerminator](https://x.com/CodeTerminator)), Yaar Harari, Evgeniy Gabrilovich
- [Multi-agent Collaboration with State Management](https://openreview.net/forum?id=cneNwmDOF3): Mengyang Liu, Taozhi Chen, Zhenhua Xu, Xue Jiang, Yihong Dong ([X @yihong_dong](https://x.com/yihong_dong))
- [LLM-Based Multi-Agent Blackboard System for Information Discovery in Data Science](https://openreview.net/forum?id=ao3zijumY7): Alireza Salemi, Mihir Parmar ([X @Mihir3009](https://x.com/Mihir3009)), Palash Goyal ([X @palashiitkgp](https://x.com/palashiitkgp)), Yiwen Song, Jinsung Yoon, Hamed Zamani, Tomas Pfister ([X @tomaspfister](https://x.com/tomaspfister)), Hamid Palangi
- [Overcoming Attention Distraction: Training-Free Latent Communication for Multi-Agent Systems](https://openreview.net/forum?id=dndnlqP2vp): zhengjie zhou, Yahao Liu, Ziyue Feng, Tengfei LIU, Weiqiang Wang
- [XBRIDGE: Entity-Grounded Latent Bridge for Heterogeneous LLM Communication](https://openreview.net/forum?id=LNfGvRotT3): Wooseong Yang ([GitHub @wooseongyang](https://github.com/wooseongyang)), Wei-Chieh Huang ([GitHub @jasonya](https://github.com/jasonya)), Weizhi Zhang, Yu Wang, Philip S Yu, Junhyun Lee
