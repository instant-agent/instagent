# 没人计划过AI Infra：数据库如何被AI创业者推向未来
# Nobody Planned AI Infra: How AI Builders Pushed a Database Beyond the Database

讲者 Speaker：Lux Li
时间 Time：2026-11-05 16:39–17:00（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

谢谢Xinghong然后下一位是来自TideDB的Luxley。
接下来有请来自 TiDB 和 PingCAP 的 Luxley。大家欢迎！
大家欢迎。
哈喽大家好。
好的。
哈喽大家好。
我叫我是TideDB的李立然后负责TideDB的AI业务。
然后今天的话我们我主要在这里要想讲一个故事就是我们TideDB作为一家数据库公司是怎么一步一步被AI agent的公司推动出来一个完整的agent data infra的一个故事。对。
这其实是一个我们客户里面非常常见在用户调里面非常常见的一个问题就是就像我们其实服务了非常多的公司包括线上的agent公司以及线下的agent公司就这些客户他们会问就经常会问如果如何把这些资料做成一个评审工作台然后然后说明天团队一起用而且后面还要去修改这句话里面其实已经包含了非常重的承诺就意味着客户其实他是不会一直守在我们电脑旁边的然后并且就是agent要把自己把事情推动下去然后同事明天会接手然后这个代码和资料得在而且我们的工作台要上线并且还要持续服务。对。
那我们就顺着这个情景往下看就是一项任务是怎么把数据库一步一步推向一个新要求的。
首先首先agent中断了就是如因为一些原因不管是我们的服务内部服务原因internal error还是刚才说的我们可能会有LM provider的一些情况但是agent中断了但那我们做的事情还在不在以及如果在的话我们是存在哪里就是对于数据库来说这意味着什么。
对。
对于数据库来说我们其实常见的对agent的一些存储其实第一个就是要存储它的元数据就是我们每一行去在agent里面去打下的所有东西其实都会被存在它的一个叫做agent session record snapshot和agent session event这两张表里面就是像session session snapshot它其实核心是要存储每一个agent它的上下文计划以及工具调用的痕迹这个的话非常大像40到80道是很常见的然后agent的events的话它就会更大了它会把事物据系所有所有的信息数据层都会存下来然后这样的话就会整个meta就会从几TB到几百TB甚至到PB级别这都是很常见的。对。
所以我们看这个整个agent它其实在前面我们在用其实后面的数据层是非常重的一个工作工作量然后并且我们要想要去评估我们到底需要什么样的agent数据层不能只看前面有多少用户还要看每个用户让用户让agent做多少事情并且这个历史要有多久。
对。
其实把结构拆开这个事情就比较很清楚了。正常的话就刚才说的snapshot。
对。
要说session这样就是刚才说的那个session event。对。
然后session event的话其实这张表的话其实就是我们会把所有agent的session的event的信息都存下来。
而这张表的话会事物据系会把都把它存下来并且对执行的事件逐步叠加。
然后对于一个操作用户我们会用一个事物进行更新然后插入然后把对季度进度和季度对齐然后外部工具的调用然后就是这些东西都会存下来。对。
然后并且这也是在线事件和后面trace的衔接就是我们先留下更可靠的执行的依据然后再由后面运用把需要分析的历史数据汇入我们一些分析系统然后并且存下来接着上我们后面才有机会对agent做整体的优化。
那数据增长之后我们而且我们应用还会遇到另外一个在数据库里面非常常见的问题那就是分片。对。
我们其实也曾经见到过很多客户举个例子就是他们可能过去已经有非常多的数据库了可能有20多个DB那这种的话整个维护运维分片的路由以及跨库的协调就会非常复杂而且容量在长我们的那个应用管理数据库分布的这个代码也在增长这个代码就变得非常难以运维。
那像他们最后用了TideDB就是会有统一的一个circle入口数据分布和分布式事物都是TideDB自己就能handle了然后这样子的话就整个业务就能够更好去增长所以说有了这种我们的agent存储元数据的session meta和session events我们刚才就算agent中断之后它也能快速的从这种元数据里面拉起来然后再去使用。
对。
那中断之后我们找回了刚才进度但进度找回来了我们的meta对上了我们的文件怎么办。对。
那这种就要看我们的agent的文件到底是怎么存储的就是agent我们在sandbox里写代码然后我们的sandbox又挂载EBS然后这种任务一般任务结束后我们就会回收我们的sandbox然后同时清理策略也会把对应的EBS也会清理掉。对。
这个这个这种情况下的话虽然我们meta记住了很多东西但是我们的文件都丢了这个其实也是以前在去年或者更更往前之前agent比较常见的一个问题就是我们的短期的这种中间产物其实很容易被很容易被损毁的。对。
那所以说为了示范算力我们所有的用户的工作都删了吗。这个从用户视角来说就非常难以接受。
那我们其实很容易想到一个事情那我们就做备份。对。
这个方向虽然是对的但是这个工作明显还没有完成就备份的时候我们要协调写入要创建快照登记项目然后我们还要恢复时候还要找到正在正确的快照我们的创建卷挂载要把文件和meta对齐大家听了这个过程就非常的非常繁琐。对。
所以每一步都可能需要重试校验和清理留下快照还有留下快照这种事情所以平台最终要维护一整套非常复杂可靠的项目备份和恢复流程然后并且承担它的存储运维和代码成本这个其实也是非常恐怖的一个事情。
那那所以我们其实真正想说什么我们的我们其实平台真正要想要的是什么是一个能够持续跨sandbox的一个真正的一个持久存储层。对。
然后所以说我们为了摒弃我们比较复杂的一个逻辑其实我们右边就TideDB这边也提供一个file system能够把工作区能够独立于当前的sandbox持久存储并且就是能够session A写完之后就可以把session就是把sandbox示范掉session B可以慢的但同样的文件系统然后直接直接去用这样的话我们平台就不用再去维护一整套的备份恢复的一个代码系统文件就很容易。对。
然后并且其实大家也发现一个问题哎那这种情况下我可能不同用户会有很多的很多的project很多的项目要去做那我的切割怎么办。对。
这也是之前常见的一些我们的文件系统或者NAS方案遗留的问题就是TideDB其实是解决这个问题我们的文件系统其实能扩展到数数百万数千万然后这种一个级别然后并且我们可以做到一个project就是一个完全独立的空间这种情况下的话就是能够让agent在不同的sandbox里面快速流转并且通过很好的小最小权限去做去做健全然后并且可以根据每一个项目每一个project去做各种quota的管理和设置这样的话整个平台就会把这整个的这种海量的FS管理这个成duty给承担掉而我们的agent就只agent以agent planform就只需要去正确的使用就没问题了。对。
所以这一段的话就很简单就记住一句话就够了就是sandbox删了但我们的项目依然可以保存并且是很优雅的很简单的就能把保存下来。对。
然后接下来我们刚才说了就我那任务是我需要写个代码然后并且创建一个工作台那我的代码完成了但是我的真正的服务才开始我要怎么创建这个工作台就是我们的开发任务结束了我们项目文件也留下来了但是我们现在下我们可能要上线一个完整的工作台那这时候并且明天让其他的其他的同事接着去用那么并且他要可以明天要可以登录填写资料更新状态新的数据还要保存还要存在。
对。
所以说这个三个生命周期就可以就就发现就平台就面临一个更大的问题那就是agent不断交付新应用后面的是要持续能够保存不同应用的数据库这个长期管理也是来管理这其实也是我们传统的agent都会有个建站服务这个建站服务其一个比较痛苦的点。
对。
就传统来说的话如果平台自己去做这个维护这个实力是很快就会碰到很多问题因为这个并不是说只是你需要创建一两个应用的事情而是我们想我们上面所有的客户几十万几百万上千万的用户他每人平均创建一到两个甚至10个应用这个时候数量级的问题那我们整个的所有的这种这样的话就海量应用的这个维护的事情就会就会遇到这个情况就是创建起就超时了数据库到底有没有建成然后重试会不会再重建一份回收的话又没有又没有丢掉资源这些都是长期背后都是些放置扩容备份升级对战故障补偿所有一些的责任都是需要这个去维护这种海量应用的一个海量数据库的一个平台去去那个去承担这个责任所以我们代码生成越快我们平台越需要一套能够跟上交付速度的数据库的服务方式。对。
就所以说我们其实也提就像刚才说的我们可以提供上千万个隔离的文件系统一样其实of course TideDB其实这边也提供了上千万个隔离的数据库然后这样子的话我们就能承托管整个实力和底层就是去共享它的存储设施然后平台就是我们的agent planform只需要创建数据库然后去把数据库给对应的客户的应用给关联起来然后最后的权限用量以及就是那些所有的 一些底层的计算资源的调度都是会由TideDB cloud这边来处理。对。
所以数百万到数千万就是这这种的一个量级是非常容易就能够支撑到的。
对。
能够让平台能够持续的交付应用同时能够减少我们底层实力池的一些运维负担。对。
好。好。
agent收工了。对。好。
终于把应用创建出来了。
那我们那我们交出去的成果也开始拥有自己的用户了。
那我们怎么看自己怎么也要开始自己的基本业业务数据了。
那我们怎么去分析呢我们的效果和成本是怎么说得清。对。
所以说就是我们一旦交付功能上来之后我们就必须要说清一个问题agent的效果怎么样每个工具的表现是如何的然后每个工具到成功交付了多少。对。
这就这时候就需要trace。嗯。
of course。
所以说其实在agent的领域tracing是非常重要一个事情就是大家把对就是非常严肃的对待它也不过分就它就是我们就是我们的客户常见用到的tracing方法他们都是把一次长任务拆解成能够关联和查询模型的用调用工具调用和返回就是我们这里就这既能看到过程和错误也能关联耗时模型用量以及最终我们客户自己的业务的验收这样的运行标识和spend的关系就是就由客户的应用给串联起来。对。
就像我们客户使用的它的复杂的tracing一个trace就可以达到上百上百的兆B然后并且有非常强的一个十万级别步骤步骤因为它我们会非常容易就常看到超长时间两三个小时甚至十几个小时的一个次的agent一次agent的任务。对。
就是所有的平台每天写入数百TB这都是比较常见的。对。
所以长任务产生的这种非常历史非常值得单独建立分析链路如果我们只看最后这个任务成功或失败这个解释不了我们的成本花在哪里因为我们的agent可能不断的重试去回答这个成本。
对。
所以一条trace一条trace能够帮助我们查找一次查清楚一次运行但是只有我们要一批trace才能帮助去团队决定我们后面的优化方向。对。
我们可以按工具按任务类型来区分看我们重试耗时的调用量再关联我们的验收成果算我们的成功率以及包含失败重试的单位的成本最后我们可以筛选代表任务然后评测样本。对。
这些这些分析给我们的收益非常多的就是某个工具调用多不代表它的价值更高也有可能是因为它其实盗版是效果不好。对。就改动有没有收益我们都需要去进一步评估。
就是历史上我们记得历史我们记得历史从数百TB到数十TB的tracing因为这个在大型的agent的厂商里面非常常见我们的最核心的关键就变成了我们整个数据的运维和我们持续查核算的能力。对。
就是原始的trace我们就可以去加载我们的持续加载然后我们可以用circle去展开json提取字段然后形成我们自己客户所需要自己的一些这种检索聚合然后最后在我们的TideDB cloud上就lake这个产品上去做对象存储上做就是做保存然后最后去就是下面的话就会两条分析链路一条的话就是排站时快速的去定位具体运行到什么地方然后后面或者在批量分析的时候能够快速的准备我们质量和成本的一些合并测数据并按负载量计算我们的配置。
对。
因此团队团队就可以在这里去一套用一套的方法去维护整个轨迹加工检索聚合的链路。对。
来就是采集度新鲜度这些东西就都可以用一套路路方法去做就非常的方便和好用。
然后那分析到了值得改进的地方就是如果我们分析到值得改进的地方那么接下来我们如果换了模型prompt或工具那我们怎么说这次到底是不是变好了那其实如果我们每次都从头跑重新跑这个可能就是输入工具返回文件就发生变化这样结果就会有差距差异那这个到这里的变化到底来自于策略还是来自现场变化就很难解释了所以说我们都要需要干什么我们要需要保留一个共同的起点就是当时的meta当时的文件当时的必要输入的配置然后这些都要保存下来然后再创建独立的分支用同一个标准来验收然后trace它只能告诉我们就是发生过什么但是我们要尝试保存一些checkpoint或者一些就是当时的snapshot然后去做当这真正的去做优化以及还原当时的现场。
这种情况下的话其实在我们这里的话就可我们的客户就会用TideDB和我们的文件系统的checkpoint去来去做联合的去解决就是我们把已经保存的这种meta的快照和events以和文件系统file system保存文件的checkpoint的绑定然后这样的话就可以在我们当发现要还原到某一个agent的某一个状态的时候就可以通过我们整个checkpoint和就是events给去进行恢复并且可以从文件系统里面去fog出来一个当时一模一样的文件的内容这样的话就可以去进行做优化。对。
然后比如从一个checkpoint就是出发我们一个分支然后去连续的调用一次工具然后另一个分支分支然后去调整工具的选择策略然后两个分支分别独立写入然后最后整体验收比较我们的正确性直径耗时总耗时。对。
然后这种只有这种情况下我们才能得到一个真正哪一种改法下真正比较靠谱的结果我们才得到真正的值得保保留的一个条件。
对。
但一个任务做好了我不代表整个agent都做好了所以说我们基本上就是我们客户的做法就是我们要先验证代表任务然后再看收益是否能覆盖同类的任务最后回归那些原本能成成就是成功的任务就是并且去做各种重复实验然后处理模型的随机性只有我们质量成本还有延迟的整体收益整体变化能够被新版本被我们的评就是评评就是评测机机制接受我们才有理由推进上线去观察真实的生产的运行所以说这就是一套完整的由agent就是系统里面去做的一个完整的事情。
所以说先保住做对的部分就刚才说的我们有各种文件系统checkpoint把做已经做对部分保留然后发现用户反馈的错误的部分然后再验证另外一种做法就是每一次运行我们都应该是在exactly same的配置上去去同时再重新运行去重新去评估去去看我们到底效果好不好。
对。
所以把它连起来就是叫闭环就是像历史的trace提出问题然后回然后以保存的checkpoint提供现场然后最后fog出来一个产生一个新的验收证据再到资料里面去分析所以这种像我们整个TideDB cloud这个给agent提供的data layer的这种lake meta file system我们就各自承担自己的分析状态和文件的责任然后执行验收和关联就是这样的话就能去把它做到。对。
好。
回到开场我们第二天我们用户回来了说昨天那工具工作台我们要接着改。对。
那我们现在有我们的有很好的meta存储所以说我们的进度能接上我们有很好的文件系统的持续保存所以我们下面也能跟上并且我们的应用它提供服务我们也知道这应用是好坏坏团队我们的后后台的agent platform团队也能看清楚运行效果我们验证下次改造然后这时候用户说一声巨细就是用户只是说我说了一个要求但是这个要求背后是整套agent platform所对应的后面的data layer的一整套的完成基建措施我们才能持续的把这个服务持续的迭代和运维下去。对。
所以这里我们为什么我们就是就是我们的客户很多会选择TideDB其实就是就其就是有这个来回答的就是meta增站就是我们可以用Tide用分用分布式circle和事物减少我们的分片然后项目增站我们就可以提供海量的持有工作区然后去持续的去在这个工作区上去维护然后如果我们应用增站我们可以用TideDB cloud start这个feature然后把这种提供海量的数据独立的说服能力然后去给客户然后如果是我们的tracing有增站我们可以用lake这种型的处理清洗检索聚合然后并且按负载配置计算。对。
这些能力共同承担就是都说就是共同承担一个结果就是我们其实希望团队更少的去维护我们的底层的infrar layer和支撑系统更好的精力去交付我们的业务任务以及agent的迭代。对。
所以如果今天大家有三个take away我希望这样就是我们其实就能够解决核心是海量数据的问题然后海量项目的问题以及就是如果我们agent要改进也可以参考我们这个方案然后去做改进。对。
然后TideDB的价值其实就在不断扩大这几个工程的职责上然后所以没人我就是最后就是没有人一开始我们就计划建设这么多的AI infra就是其实是用户的一个诉求我们用户诉求把数据库推到这里然后我们认为AI时代我们创业者的注意力是非常稀缺的而我们TideDB要做的事情就是把协助创业者把这个稀缺的稀缺的资源放给agent下次迭代这就是TideDB的产品方向。好。谢谢大家。
喂。
Thanks Luke from TideDB。
谢谢TideDB的Luke。

## English

Thank you, Xinghong. Next up is Luxley from TideDB.
So next our speaker is Luxley from TideDB and PingCap. Let's welcome.
Please give them a warm welcome.
Hello, everyone.
Okay.
Hello, everyone.
My name is Li Li, and I lead AI initiatives at TideDB.
Today, I want to tell you how TideDB, as a database company, was pushed by AI agent companies, step by step, to build a complete data infrastructure for agents.
This is a question we hear all the time in customer interviews. We work with many companies building agents, both for online and offline use. They often ask, “How can we turn these materials into a review workspace that the team can use together tomorrow and keep editing afterward?”

That request carries a big promise. The customer won’t be sitting at their computer the whole time, so the agent needs to keep the work moving on its own. A colleague will pick it up tomorrow, which means the code and materials need to persist. And the workspace needs to go live and keep running.
Let’s follow this scenario and see how a single task gradually pushes a database to meet new requirements.
First, the agent gets interrupted. It might be an internal service error, or an issue with the LLM provider, as we mentioned earlier. The question is: Is the work it’s already done still there? If so, where is it stored? And what does that mean for the database?
Right.
For a database, the first thing an agent typically needs to store is its metadata. Everything the agent does is recorded in two tables: agent session snapshots and agent session events.

A session snapshot captures the agent’s context, plan, and tool-call history. These records can be quite large—40 to 80 KB each is common. The event records are even larger because they preserve the full sequence of activity at the data level. As a result, metadata can easily grow from a few terabytes to hundreds of terabytes, or even petabytes.
So although we interact with the agent through the front end, the data layer behind it carries a substantial workload. To size that data layer, we can’t just count users. We also need to consider how much work each user asks the agent to do and how long that history needs to be retained.
Right.
Once we break down the structure, it becomes much clearer. Normally, we start with the snapshots I just mentioned.
Right.
For the session, that’s the session event we just talked about. Right.
The session events table stores all the events from every agent session.
This table stores the complete sequence of events, adding each one as the agent executes it.
For each user action, we use a transaction to update and insert records, keeping the progress aligned with the current stage. We also store external tool calls and related details. Right.
This also bridges the live events and the traces we generate later. We first keep a reliable record of what the agent actually did. Then we feed the relevant history into our analytics systems and store it, so we can eventually optimize the agent as a whole.
As the data grows, our application will also run into another common database challenge: sharding. Right.
We’ve seen this with many customers. For example, some already have more than 20 databases. Managing the shards, routing requests, and coordinating across databases becomes very complex. As data volumes grow, so does the application code that manages where data is stored, making it increasingly difficult to maintain.
In the end, customers like these adopted TiDB, which gives them a single SQL endpoint. TiDB handles data distribution and distributed transactions itself, so the business can scale more easily. And with our agent’s session metadata and session events stored there, even if the agent is interrupted, it can quickly recover its state from those records and resume.
Right.
After an interruption, we can recover the agent’s progress and metadata—but what about the files it was working on?
That depends on how we store the agent’s files. The agent writes code in a sandbox backed by an EBS volume. Once the task is complete, we usually reclaim the sandbox, and our cleanup policy also deletes the associated EBS volume.
In that case, even though our metadata preserves a lot, the files are gone. This was a common problem for agents last year and earlier: short-lived intermediate artifacts were easily lost. Right.
So, to save on compute costs, are we deleting all our users’ work? From a user’s perspective, that’s very hard to accept.
The obvious solution is to make backups. Right.
That’s the right direction, but backups alone don’t solve the problem. We’d have to coordinate writes, create snapshots, and register them. During recovery, we’d need to find the right snapshot, create and mount a volume, and make sure the files line up with the metadata. As you can hear, the whole process is very cumbersome. Right.
Every step may need retries, validation, and cleanup of leftover snapshots. The platform ends up having to maintain an entire, highly reliable project backup and recovery system—and bear the storage, operational, and engineering costs. That’s a daunting undertaking.
So what does the platform really need? A truly persistent storage layer that survives across sandboxes. Right.
So, to avoid that complexity, TideDB provides a file system that keeps the workspace persistent and independent of any sandbox. Once session A finishes writing, we can release its sandbox. Session B can then mount the same file system and pick up where it left off. That means the platform no longer needs to maintain a whole backup-and-recovery system for the files. Right.
And you may have noticed another issue: different users can have lots of projects. How do we keep them isolated? Right.
That’s a lingering problem with traditional file systems and NAS solutions. TideDB addresses it: our file system can scale to millions or even tens of millions of projects, with each project in its own fully isolated space. Agents can move quickly between sandboxes while access is controlled by least-privilege permissions. We can also set and manage quotas for each project. TideDB takes on the burden of managing file systems at that scale, so the agent platform only needs to use them correctly. Right.
So the takeaway is simple: even when the sandbox is deleted, the project remains—and keeping it is straightforward and seamless. Right.
So, we’ve written the code and kept the project files, but the real service is only just beginning. How do we turn that into a working application? Once development is done, we may need to launch it so other colleagues can use it tomorrow. They need to be able to log in, enter information, update statuses, and have all that new data saved and available afterward.
Right.
That brings us to the third stage of the lifecycle, where the platform faces an even bigger challenge: as agents keep delivering new applications, each application needs a database whose data can be retained and managed over the long term. This is one of the major pain points of the website-building services used by traditional agent platforms.
Right.
Traditionally, if the platform maintains these databases itself, it quickly runs into problems. We’re not talking about creating just one or two applications. If hundreds of thousands, millions, or even tens of millions of users each create one, two, or perhaps ten applications, the scale changes completely.

At that point, managing all those applications raises questions: if database creation times out, was the database actually created? Will retrying create a duplicate? When an application is removed, are its resources fully reclaimed? Behind those questions lie ongoing responsibilities for provisioning, scaling, backups, upgrades, and failure recovery. The platform managing these databases has to take all of that on.

So the faster we generate code, the more we need a database service that can keep pace with application delivery. Right.
So, just as we can provide tens of millions of isolated file systems, TideDB can provide tens of millions of isolated databases. They share the underlying storage infrastructure, while our agent platform only needs to create a database and link it to the customer’s application. TideDB Cloud then handles permissions, usage tracking, and the scheduling of underlying compute resources. Right.
So it can easily support that kind of scale—from millions to tens of millions.
Right.
This lets the platform keep delivering applications while reducing the operational burden of managing the underlying infrastructure pool. Right.
Okay. Okay.
The agent’s done its job. Right. Okay.
We finally got the application up and running.
And now the application we delivered is starting to attract users of its own.
So how do we start looking at our own core business data?
So how do we analyze the results and clearly account for the costs? Right.
Once we deliver a feature, we need to be able to answer: How well is the agent working? How is each tool performing, and how many successful deliveries has each one contributed to? Right.
That’s where tracing comes in. Mm-hmm.
Of course.
So tracing is extremely important in the agent space, and it’s no exaggeration to take it very seriously. A common approach our customers use is to break a long-running task into linked, searchable model calls, tool calls, and responses. That lets them see the process and any errors, while also connecting execution time and model usage to their own business acceptance criteria. Their application ties the run ID and spend together. Right.
For some customers, a single complex trace can reach hundreds of megabytes and contain hundreds of thousands of steps. That’s because an agent task can run for a very long time—often two or three hours, sometimes even more than ten. Right.
Across the platform, it’s quite common to ingest hundreds of terabytes a day. Right.
So the extensive history generated by long-running tasks really warrants a dedicated analytics pipeline. If we only look at whether a task ultimately succeeded or failed, we can’t explain where the costs came from—an agent may have retried repeatedly to produce that answer.
Right.
A single trace can help us investigate one run, but it takes a collection of traces to help the team decide what to optimize next. Right.
We can break things down by tool and task type to examine retries, latency, and call volume. Then we can link those to our acceptance outcomes to calculate success rates and per-task costs, including failed attempts and retries. Finally, we can select representative tasks as evaluation samples. Right.
These analyses give us a lot of insight. A tool being called more often doesn’t necessarily mean it’s more valuable; it may be getting called repeatedly because it isn’t working well. Right. We need further evaluation to see whether a change actually helps.
Historically, we’ve seen tracing data reach tens or even hundreds of terabytes, which is common among large agent providers. That makes our ability to operate the data infrastructure and continuously audit and account for usage and costs absolutely critical. Right.
We can continuously ingest raw traces, use SQL to expand the JSON and extract fields, and build the search and aggregation views each customer needs. We then store the data in object storage through the Lake product on TiDB Cloud. From there, we have two analytics paths: one for quickly pinpointing where a specific run is during troubleshooting, and another for batch analysis that brings quality and cost data together and helps us size our configuration based on workload.
Right.
So the team can use a consistent approach to maintain the entire pipeline for processing, searching, and aggregating traces. Right.
That means we can use the same approach to manage things like data collection and freshness, which makes it really convenient and easy to use.
Once we’ve identified something worth improving, how do we tell whether changing the model, prompt, or tools actually made it better? If we rerun everything from scratch, the inputs, tool responses, or files may have changed. Then it’s hard to tell whether a different result came from our changes or from changes in the environment.

So we need a common starting point: preserve the metadata, files, essential inputs, and configuration from the original run. Then we can create independent branches and evaluate them against the same criteria. A trace tells us what happened, but to optimize effectively, we also need checkpoints or snapshots that let us recreate the original conditions.
In this case, our customers can combine TiDB with file-system checkpoints. We link snapshots of the saved metadata and events to checkpoints of the files. Then, when we need to restore an agent to a particular state, we can use the checkpoint and events to recover that state and retrieve the exact file contents from that point in time. That gives us a reliable starting point for optimization. Right.
For example, we can start two branches from the same checkpoint. One continues with the original tool calls, while the other changes the tool-selection strategy. Each branch writes its results independently, and we then compare them against the same criteria: correctness, critical-path latency, and total runtime. Right.
Only then can we reliably tell which change actually works better and is worth keeping.
Right.
But improving one task doesn’t mean the entire agent has improved. Our customers typically start by testing representative tasks, then check whether the benefits extend to similar tasks. They also run regression tests on tasks that already worked, repeat experiments to account for model randomness, and evaluate the overall changes in quality, cost, and latency. Only when the new version passes those evaluations do we have reason to deploy it and observe how it performs in production. That’s the complete workflow for improving an agent system.
So first, we preserve what’s already working using file-system checkpoints. Then we identify the issues users have reported and test alternative approaches. Each time, we rerun and evaluate them under exactly the same configuration so we can tell whether the results have actually improved.
Right.
Put together, this forms a closed loop: historical traces reveal a problem, saved checkpoints recreate the conditions, and a replay produces new evidence for evaluation and analysis. In the data layer that TiDB Cloud provides for agents, the lake, metadata store, and file system each handle their respective analytical data, state, and files. We then run the evaluation and connect the results, making the whole workflow possible. Right.
Okay.
Going back to the opening example, the user came back the next day and said, “Let’s keep working on that tool workbench from yesterday.” Right.
We have a solid metadata store, so we can pick up where we left off. Our persistent file system preserves the work, so we can keep moving forward. And while the application serves users, the agent platform team can see how it’s performing and validate the next change. The user may have made a simple request, but fulfilling it depends on an entire set of data-layer infrastructure behind the agent platform. That’s what lets us keep improving and operating the service over time. Right.
So why do so many of our customers choose TiDB? It comes down to scaling across several areas. As metadata grows, TiDB’s distributed SQL and transactions reduce the need for sharding. As the number of projects grows, we can provide a huge number of persistent workspaces and keep working in them over time. As applications grow, TiDB Cloud’s Starter feature lets us give customers independently scalable data-serving capacity. And as tracing data grows, we can use a lake-based approach to process, clean, search, and aggregate it, while scaling compute to match the workload. Right.
Together, these capabilities deliver one outcome: teams spend less time maintaining the underlying infrastructure and supporting systems, and more time delivering business value and improving their agents. Right.
So if there are three takeaways today, I hope they’re these: we can handle massive amounts of data, support large numbers of projects, and offer a model you can draw on to improve your own agents. Right.
TiDB’s value lies in taking on more of these engineering responsibilities. None of us set out to build this much AI infrastructure. Our users’ needs brought us here and pushed the database to take on this role.

In the AI era, founders’ attention is incredibly scarce. TiDB’s job is to help them devote more of it to the next iteration of their agents. That’s our product direction. Thank you, everyone.
Hello?
Thanks, Luke from TiDB.
Thank you, Luke from TiDB.

## 原文 Original

谢谢Xinghong然后下一位是来自TideDB的Luxley。
So next our speaker is Luxley from TideDB and PingCap. Let's welcome.
大家欢迎。
哈喽大家好。
Okay.
哈喽大家好。
我叫我是TideDB的李立然后负责TideDB的AI业务。
然后今天的话我们我主要在这里要想讲一个故事就是我们TideDB作为一家数据库公司是怎么一步一步被AI agent的公司推动出来一个完整的agent data infra的一个故事。对。
这其实是一个我们客户里面非常常见在用户调里面非常常见的一个问题就是就像我们其实服务了非常多的公司包括线上的agent公司以及线下的agent公司就这些客户他们会问就经常会问如果如何把这些资料做成一个评审工作台然后然后说明天团队一起用而且后面还要去修改这句话里面其实已经包含了非常重的承诺就意味着客户其实他是不会一直守在我们电脑旁边的然后并且就是agent要把自己把事情推动下去然后同事明天会接手然后这个代码和资料得在而且我们的工作台要上线并且还要持续服务。对。
那我们就顺着这个情景往下看就是一项任务是怎么把数据库一步一步推向一个新要求的。
首先首先agent中断了就是如因为一些原因不管是我们的服务内部服务原因internal error还是刚才说的我们可能会有LM provider的一些情况但是agent中断了但那我们做的事情还在不在以及如果在的话我们是存在哪里就是对于数据库来说这意味着什么。
对。
对于数据库来说我们其实常见的对agent的一些存储其实第一个就是要存储它的元数据就是我们每一行去在agent里面去打下的所有东西其实都会被存在它的一个叫做agent session record snapshot和agent session event这两张表里面就是像session session snapshot它其实核心是要存储每一个agent它的上下文计划以及工具调用的痕迹这个的话非常大像40到80道是很常见的然后agent的events的话它就会更大了它会把事物据系所有所有的信息数据层都会存下来然后这样的话就会整个meta就会从几TB到几百TB甚至到PB级别这都是很常见的。对。
所以我们看这个整个agent它其实在前面我们在用其实后面的数据层是非常重的一个工作工作量然后并且我们要想要去评估我们到底需要什么样的agent数据层不能只看前面有多少用户还要看每个用户让用户让agent做多少事情并且这个历史要有多久。
对。
其实把结构拆开这个事情就比较很清楚了。正常的话就刚才说的snapshot。
对。
要说session这样就是刚才说的那个session event。对。
然后session event的话其实这张表的话其实就是我们会把所有agent的session的event的信息都存下来。
而这张表的话会事物据系会把都把它存下来并且对执行的事件逐步叠加。
然后对于一个操作用户我们会用一个事物进行更新然后插入然后把对季度进度和季度对齐然后外部工具的调用然后就是这些东西都会存下来。对。
然后并且这也是在线事件和后面trace的衔接就是我们先留下更可靠的执行的依据然后再由后面运用把需要分析的历史数据汇入我们一些分析系统然后并且存下来接着上我们后面才有机会对agent做整体的优化。
那数据增长之后我们而且我们应用还会遇到另外一个在数据库里面非常常见的问题那就是分片。对。
我们其实也曾经见到过很多客户举个例子就是他们可能过去已经有非常多的数据库了可能有20多个DB那这种的话整个维护运维分片的路由以及跨库的协调就会非常复杂而且容量在长我们的那个应用管理数据库分布的这个代码也在增长这个代码就变得非常难以运维。
那像他们最后用了TideDB就是会有统一的一个circle入口数据分布和分布式事物都是TideDB自己就能handle了然后这样子的话就整个业务就能够更好去增长所以说有了这种我们的agent存储元数据的session meta和session events我们刚才就算agent中断之后它也能快速的从这种元数据里面拉起来然后再去使用。
对。
那中断之后我们找回了刚才进度但进度找回来了我们的meta对上了我们的文件怎么办。对。
那这种就要看我们的agent的文件到底是怎么存储的就是agent我们在sandbox里写代码然后我们的sandbox又挂载EBS然后这种任务一般任务结束后我们就会回收我们的sandbox然后同时清理策略也会把对应的EBS也会清理掉。对。
这个这个这种情况下的话虽然我们meta记住了很多东西但是我们的文件都丢了这个其实也是以前在去年或者更更往前之前agent比较常见的一个问题就是我们的短期的这种中间产物其实很容易被很容易被损毁的。对。
那所以说为了示范算力我们所有的用户的工作都删了吗。这个从用户视角来说就非常难以接受。
那我们其实很容易想到一个事情那我们就做备份。对。
这个方向虽然是对的但是这个工作明显还没有完成就备份的时候我们要协调写入要创建快照登记项目然后我们还要恢复时候还要找到正在正确的快照我们的创建卷挂载要把文件和meta对齐大家听了这个过程就非常的非常繁琐。对。
所以每一步都可能需要重试校验和清理留下快照还有留下快照这种事情所以平台最终要维护一整套非常复杂可靠的项目备份和恢复流程然后并且承担它的存储运维和代码成本这个其实也是非常恐怖的一个事情。
那那所以我们其实真正想说什么我们的我们其实平台真正要想要的是什么是一个能够持续跨sandbox的一个真正的一个持久存储层。对。
然后所以说我们为了摒弃我们比较复杂的一个逻辑其实我们右边就TideDB这边也提供一个file system能够把工作区能够独立于当前的sandbox持久存储并且就是能够session A写完之后就可以把session就是把sandbox示范掉session B可以慢的但同样的文件系统然后直接直接去用这样的话我们平台就不用再去维护一整套的备份恢复的一个代码系统文件就很容易。对。
然后并且其实大家也发现一个问题哎那这种情况下我可能不同用户会有很多的很多的project很多的项目要去做那我的切割怎么办。对。
这也是之前常见的一些我们的文件系统或者NAS方案遗留的问题就是TideDB其实是解决这个问题我们的文件系统其实能扩展到数数百万数千万然后这种一个级别然后并且我们可以做到一个project就是一个完全独立的空间这种情况下的话就是能够让agent在不同的sandbox里面快速流转并且通过很好的小最小权限去做去做健全然后并且可以根据每一个项目每一个project去做各种quota的管理和设置这样的话整个平台就会把这整个的这种海量的FS管理这个成duty给承担掉而我们的agent就只agent以agent planform就只需要去正确的使用就没问题了。对。
所以这一段的话就很简单就记住一句话就够了就是sandbox删了但我们的项目依然可以保存并且是很优雅的很简单的就能把保存下来。对。
然后接下来我们刚才说了就我那任务是我需要写个代码然后并且创建一个工作台那我的代码完成了但是我的真正的服务才开始我要怎么创建这个工作台就是我们的开发任务结束了我们项目文件也留下来了但是我们现在下我们可能要上线一个完整的工作台那这时候并且明天让其他的其他的同事接着去用那么并且他要可以明天要可以登录填写资料更新状态新的数据还要保存还要存在。
对。
所以说这个三个生命周期就可以就就发现就平台就面临一个更大的问题那就是agent不断交付新应用后面的是要持续能够保存不同应用的数据库这个长期管理也是来管理这其实也是我们传统的agent都会有个建站服务这个建站服务其一个比较痛苦的点。
对。
就传统来说的话如果平台自己去做这个维护这个实力是很快就会碰到很多问题因为这个并不是说只是你需要创建一两个应用的事情而是我们想我们上面所有的客户几十万几百万上千万的用户他每人平均创建一到两个甚至10个应用这个时候数量级的问题那我们整个的所有的这种这样的话就海量应用的这个维护的事情就会就会遇到这个情况就是创建起就超时了数据库到底有没有建成然后重试会不会再重建一份回收的话又没有又没有丢掉资源这些都是长期背后都是些放置扩容备份升级对战故障补偿所有一些的责任都是需要这个去维护这种海量应用的一个海量数据库的一个平台去去那个去承担这个责任所以我们代码生成越快我们平台越需要一套能够跟上交付速度的数据库的服务方式。对。
就所以说我们其实也提就像刚才说的我们可以提供上千万个隔离的文件系统一样其实of course TideDB其实这边也提供了上千万个隔离的数据库然后这样子的话我们就能承托管整个实力和底层就是去共享它的存储设施然后平台就是我们的agent planform只需要创建数据库然后去把数据库给对应的客户的应用给关联起来然后最后的权限用量以及就是那些所有的 一些底层的计算资源的调度都是会由TideDB cloud这边来处理。对。
所以数百万到数千万就是这这种的一个量级是非常容易就能够支撑到的。
对。
能够让平台能够持续的交付应用同时能够减少我们底层实力池的一些运维负担。对。
好。好。
agent收工了。对。好。
终于把应用创建出来了。
那我们那我们交出去的成果也开始拥有自己的用户了。
那我们怎么看自己怎么也要开始自己的基本业业务数据了。
那我们怎么去分析呢我们的效果和成本是怎么说得清。对。
所以说就是我们一旦交付功能上来之后我们就必须要说清一个问题agent的效果怎么样每个工具的表现是如何的然后每个工具到成功交付了多少。对。
这就这时候就需要trace。嗯。
of course。
所以说其实在agent的领域tracing是非常重要一个事情就是大家把对就是非常严肃的对待它也不过分就它就是我们就是我们的客户常见用到的tracing方法他们都是把一次长任务拆解成能够关联和查询模型的用调用工具调用和返回就是我们这里就这既能看到过程和错误也能关联耗时模型用量以及最终我们客户自己的业务的验收这样的运行标识和spend的关系就是就由客户的应用给串联起来。对。
就像我们客户使用的它的复杂的tracing一个trace就可以达到上百上百的兆B然后并且有非常强的一个十万级别步骤步骤因为它我们会非常容易就常看到超长时间两三个小时甚至十几个小时的一个次的agent一次agent的任务。对。
就是所有的平台每天写入数百TB这都是比较常见的。对。
所以长任务产生的这种非常历史非常值得单独建立分析链路如果我们只看最后这个任务成功或失败这个解释不了我们的成本花在哪里因为我们的agent可能不断的重试去回答这个成本。
对。
所以一条trace一条trace能够帮助我们查找一次查清楚一次运行但是只有我们要一批trace才能帮助去团队决定我们后面的优化方向。对。
我们可以按工具按任务类型来区分看我们重试耗时的调用量再关联我们的验收成果算我们的成功率以及包含失败重试的单位的成本最后我们可以筛选代表任务然后评测样本。对。
这些这些分析给我们的收益非常多的就是某个工具调用多不代表它的价值更高也有可能是因为它其实盗版是效果不好。对。就改动有没有收益我们都需要去进一步评估。
就是历史上我们记得历史我们记得历史从数百TB到数十TB的tracing因为这个在大型的agent的厂商里面非常常见我们的最核心的关键就变成了我们整个数据的运维和我们持续查核算的能力。对。
就是原始的trace我们就可以去加载我们的持续加载然后我们可以用circle去展开json提取字段然后形成我们自己客户所需要自己的一些这种检索聚合然后最后在我们的TideDB cloud上就lake这个产品上去做对象存储上做就是做保存然后最后去就是下面的话就会两条分析链路一条的话就是排站时快速的去定位具体运行到什么地方然后后面或者在批量分析的时候能够快速的准备我们质量和成本的一些合并测数据并按负载量计算我们的配置。
对。
因此团队团队就可以在这里去一套用一套的方法去维护整个轨迹加工检索聚合的链路。对。
来就是采集度新鲜度这些东西就都可以用一套路路方法去做就非常的方便和好用。
然后那分析到了值得改进的地方就是如果我们分析到值得改进的地方那么接下来我们如果换了模型prompt或工具那我们怎么说这次到底是不是变好了那其实如果我们每次都从头跑重新跑这个可能就是输入工具返回文件就发生变化这样结果就会有差距差异那这个到这里的变化到底来自于策略还是来自现场变化就很难解释了所以说我们都要需要干什么我们要需要保留一个共同的起点就是当时的meta当时的文件当时的必要输入的配置然后这些都要保存下来然后再创建独立的分支用同一个标准来验收然后trace它只能告诉我们就是发生过什么但是我们要尝试保存一些checkpoint或者一些就是当时的snapshot然后去做当这真正的去做优化以及还原当时的现场。
这种情况下的话其实在我们这里的话就可我们的客户就会用TideDB和我们的文件系统的checkpoint去来去做联合的去解决就是我们把已经保存的这种meta的快照和events以和文件系统file system保存文件的checkpoint的绑定然后这样的话就可以在我们当发现要还原到某一个agent的某一个状态的时候就可以通过我们整个checkpoint和就是events给去进行恢复并且可以从文件系统里面去fog出来一个当时一模一样的文件的内容这样的话就可以去进行做优化。对。
然后比如从一个checkpoint就是出发我们一个分支然后去连续的调用一次工具然后另一个分支分支然后去调整工具的选择策略然后两个分支分别独立写入然后最后整体验收比较我们的正确性直径耗时总耗时。对。
然后这种只有这种情况下我们才能得到一个真正哪一种改法下真正比较靠谱的结果我们才得到真正的值得保保留的一个条件。
对。
但一个任务做好了我不代表整个agent都做好了所以说我们基本上就是我们客户的做法就是我们要先验证代表任务然后再看收益是否能覆盖同类的任务最后回归那些原本能成成就是成功的任务就是并且去做各种重复实验然后处理模型的随机性只有我们质量成本还有延迟的整体收益整体变化能够被新版本被我们的评就是评评就是评测机机制接受我们才有理由推进上线去观察真实的生产的运行所以说这就是一套完整的由agent就是系统里面去做的一个完整的事情。
所以说先保住做对的部分就刚才说的我们有各种文件系统checkpoint把做已经做对部分保留然后发现用户反馈的错误的部分然后再验证另外一种做法就是每一次运行我们都应该是在exactly same的配置上去去同时再重新运行去重新去评估去去看我们到底效果好不好。
对。
所以把它连起来就是叫闭环就是像历史的trace提出问题然后回然后以保存的checkpoint提供现场然后最后fog出来一个产生一个新的验收证据再到资料里面去分析所以这种像我们整个TideDB cloud这个给agent提供的data layer的这种lake meta file system我们就各自承担自己的分析状态和文件的责任然后执行验收和关联就是这样的话就能去把它做到。对。
好。
回到开场我们第二天我们用户回来了说昨天那工具工作台我们要接着改。对。
那我们现在有我们的有很好的meta存储所以说我们的进度能接上我们有很好的文件系统的持续保存所以我们下面也能跟上并且我们的应用它提供服务我们也知道这应用是好坏坏团队我们的后后台的agent platform团队也能看清楚运行效果我们验证下次改造然后这时候用户说一声巨细就是用户只是说我说了一个要求但是这个要求背后是整套agent platform所对应的后面的data layer的一整套的完成基建措施我们才能持续的把这个服务持续的迭代和运维下去。对。
所以这里我们为什么我们就是就是我们的客户很多会选择TideDB其实就是就其就是有这个来回答的就是meta增站就是我们可以用Tide用分用分布式circle和事物减少我们的分片然后项目增站我们就可以提供海量的持有工作区然后去持续的去在这个工作区上去维护然后如果我们应用增站我们可以用TideDB cloud start这个feature然后把这种提供海量的数据独立的说服能力然后去给客户然后如果是我们的tracing有增站我们可以用lake这种型的处理清洗检索聚合然后并且按负载配置计算。对。
这些能力共同承担就是都说就是共同承担一个结果就是我们其实希望团队更少的去维护我们的底层的infrar layer和支撑系统更好的精力去交付我们的业务任务以及agent的迭代。对。
所以如果今天大家有三个take away我希望这样就是我们其实就能够解决核心是海量数据的问题然后海量项目的问题以及就是如果我们agent要改进也可以参考我们这个方案然后去做改进。对。
然后TideDB的价值其实就在不断扩大这几个工程的职责上然后所以没人我就是最后就是没有人一开始我们就计划建设这么多的AI infra就是其实是用户的一个诉求我们用户诉求把数据库推到这里然后我们认为AI时代我们创业者的注意力是非常稀缺的而我们TideDB要做的事情就是把协助创业者把这个稀缺的稀缺的资源放给agent下次迭代这就是TideDB的产品方向。好。谢谢大家。
喂。
Thanks Luke from TideDB。
谢谢TideDB的Luke。
