# Agent的记忆，也是下一轮训练数据
# Your Agent's Memory Is Next Quarter's Training Data

讲者 Speaker：Rentong Guo
时间 Time：2026-11-05 15:49–16:16（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

然后下一位是来
自Zelix的任通。
让我们欢迎来自 Zelix 的任彤。
大家掌声欢迎。
呃，大家好，我是Zelix的郭仁通。
啊，就，呃，相信咱们在场这个用过限量数据库的这个小伙伴们应该对我们比较熟悉啊，包括我们的Zelix团队，
还有我们这个开源的Muse的这个限量数据库的项目。
呃，如果大家这个关注我们最近一年到一年半的这个动作呢，呃，大家会看到我们最近做了一个很大的这个架构的演进。
啊，就是针对咱们AI数据的这个，呃，向量，包含现在很泛化了，包括我们说现在这个agent，呃，强相关的这些文本啊，
JSON啊。
好的。
呃，文本JSON标签向量啊，
这样的一些语义层的数据呢，我们把这个infra这层从向量数据库啊，做了一个很大的升级到这个lakebase啊，
就是这个我们说叫湖库啊，这样一个架构。
那，呃，
结果我们包括我们的这个社区小伙伴，包括我们的很多企业用户也平时也会经常问，说，呃，
那这个lakebase和database到底本质上有什么区别啊，为什么我们总说这个就是AI数据的这样一个增长，
那最终还是要走到lakebase这样一个架构。
呃，那前面的话呢，我们跟非常多的，包括我们这个大语言模型到现在的这个视频的这种多模态生成模型，还有smart devices啊，
这个具身啊，还有这个像自动驾驶啊，非常包括也包括很多这个垂域的头部的这个客户。
啊，大家一起打磨下来呢，就是，呃，找到这个solution呢，就还是这个lakebase啊，这样一个架构。
那当然今天，呃，这个借咱们这个大会的分，呃，这个分享呢，也是希望说去聊一聊我们这个湖库这样一个架构，
包括我们和这个我们这个客户在这个共同的探索过程中呢，一些，呃，苦涩的教训吧。
当然也有一些这个，就是我们拿到的比较明确的一些结论。
那希望说咱们在场如果有一些小伙伴在关注，呃，我们如何去支撑接下来用用这个我们的业务的指数，指数式增长，还有数据的指数增长啊，
或者说我们已经去撞到了这个数据的这种这个增长的这面墙的话呢，
希望我们，呃，今天的这个内容呢，能给大家一些一些启发吧。
好的。
对，啊，先做一个我们我们的这个快速自我介绍啊，就是我，呃，我们Zelix呢，就在，呃，一直在做这个向量数据库这个方向，然后呢，
Muse这个项目从18年开源到现在，一直是保持着全球最受欢迎的向量数据库这样一个位置。
啊，包括全球的部署，还有包括像GitHub上面Starfolk这样一个数字层面呢，都是，呃，一直在这个最受欢迎这样一个位置。
那从咱们中国区来讲呢，呃，平均下来差不多每10个，
呃，用过向量数据库的企业用户呢，差不多有9家啊，都在用我们的这个开源或者是商业化的这样一个方案。
呃，那我们从23年23年的时候呢，开始做这个商业化的这个布局，呃，
最近几年呢，也是在这个，
呃，迭代的比较快。
在这个过程呢，一直是保持这个这个赛道的这个全球，呃，这个领导者这样一个象限。
这个是我们到目前的全球的服务的覆盖，呃，到现在呢，是覆盖了全球6个主要的供应云，呃，包括没记错应该是39个这个可用区啊，
这样的一个覆盖，也支撑了咱们国内这个，包括海外做全球化生意的啊，
特别是AI围绕AI做全球化生意的非常多的这个头部客户。
呃，这是我们的一个现在的共同的这个，呃，服务的这个客户和这个这个企业的伙伴。
对，那这是我们的一个快速的介绍。
呃，那我们从向量数据库啊，或者是从database到lakebase的一个非常大的演进的动机呢，就是数据增长，
或者说当然这个过程呢，也伴随着这个AI能力提升之后的这个token的消耗增长啊，这有两张图啊，前面一张图呢，
就是从这个最早啊，最早这个ChatGPT到现在三年多啊，我们现在这个在场小伙伴可能很多大家熟悉是从这个对话开始了解说这轮AI的啊，
但在之前如果说大家去试用过一些早期的产品，或者是读过一些research paper的话呢，其实最早的时候是从这个completion，
就是填词啊，这个阶段做下来的。
那我们从假设填词的话呢，
这个token消耗是这个一单位的话呢，基本上到对话，然后呢，reasoning，
呃，最近的这个，其实agent这个事已也也也这个从research这个这个角度也好几年了，只是现在落地开始爆发，
包括现在有一些这个自演进的一些这个能力之后呢，基本上到每掉一跳，呃，同样的一个任务呢，我们的token消耗就这个上升一个数量级啊，
这个是我们说的模型智能的能力，呃，包括能解决的任务的复杂度，还有这个消耗的这一张图。
那另外一张图呢，是关于数据啊，
这个是我们来自我们的一个观察啊，这个观察大概讲的什么事呢，就是呃，我们从23年，其实再再往前也一直在做啊，
就是我们去跟用户去交流，包括这个观察说每一年单一业务，那最大的这个它的背后业务背后的数据条目大概是什么量级啊，今年的话呢，
就已经到了这个千亿级啊，就是最大的一个业务，它背后呢有千亿条数据啊，这不是1,000亿啊，就是千亿条这个量级，去年呢是百亿，
前年的话呢10亿，呃，每一年都如此，已经持续了这样四五年啊，每年翻这个一个数量级。
那接下来的话呢，呃，从我们的观察来说，到27年到28年，可能这个增长速度还要再加速啊，
因为像从23、24年这个时间段呢，更多的这个数据来自于我们的现有系统啊，或者是我们的人，
那到现在呢，比如说我们呃，最常直观的呃，这个像世界模型也好，这个自动驾驶也好，大家越来越多的就开始引入这个呃，
生成的或者模拟的数据啊，包括我们说这个跟大家聊比较近的这些短句啊，这些那也就是说未来的这些数据呢，
它更多的是伴随着token消耗去积累啊，所以这个过程呢，虽然已经是指数级比较夸张了，但是有可能27年、28年呢，
在这个AI呃，大规模落地的这个这个过程中呢，还还会加速。
啊，是这样一个背景，那呃，
回到说infer这边呢，呃，是这样看的，
就是说我们一倍到十倍的话呢，大家讲的更多的是在做性能优化、成本优化啊，在这样的一个trade-off空间里面呢，
我们是有解的，但是呢，到百倍、千倍之后呢，啊，我们说在一个服务器内，我们这样的一个空间里面去做设计的一些trade-off，
呃，基本上是找不到这样这么大的空间的，所以只能是走到架构重构啊，所以呃，到十倍之前的话呢，
我们更多的是讲如何做好一个database，到百倍、千倍之后呢，这条路呢，其实是比较难以为继的，那我们呢，
也是跟很多头部企业客户啊，伴随他们的业务的这个支撑的这个挑战一起呢，去做了一个非常大的这种架构的重构啊，也就是到这个lakebase啊，这样的一个方式。
啊，这个是呃，一个回顾啊，就是说我们从一倍到十倍啊，我们做了什么事，当年就是23年到24年，
呃，这个一倍到十倍的玩法呢，我们更多的是做服务器内的这样的一些设计trade-off啊，当时我们做了，当然现在也有啊，
就是我们的这个性能型实力、容量型实力，然后成本优化的实力啊，更多的是去这个挖算法本身的红利，然后呢，
包括说去在这个服务器内的你的这个DRAM、NVMe这样的一个架构上面呢，
去做面向不同workload的一些取舍啊，到这个25啊，到今年，包括明年，
就是10倍到100倍的、1,000倍的时候呢，我们是走的这个啊，走到这个这个lakebase啊，
这样的一个架构下面啊，整体上我觉得呃，最大的一个核心的架构的重点呢，
就是围绕着对象存储去重新设计我们的整个的AI数据基础设施啊，当然当然在我们这边呢，就是围绕着对象存储去重新设计，
或者说叫重新定义这个数据库系统啊，那呃，胡库这个事呢，大家听起来好像就是胡和库都比较熟悉啊，就当然我们现在很多这个，
特别是一些大的中台客户，本身自己就有胡，然后呢，胡上面一般呢，就是有这个几种不同的类型的这个数据库，中间呢，
通过这个数据管道去连接，这样一个架构啊，但胡库呢，不是指的这件事啊，那我们给一个呃，通俗易懂的这种产品能量上的定义呢，
就是什么叫这个lakebase，什么叫胡库啊，就是我们的使用呃，使用的体验呢，是一个数据库的体验，然后呢，
它的这个容量，这个数据的容量和扩张能能力，是像胡一样，是可以无限扩张的，整体的这个per per数据的这个成本呢，
是胡的成本，也就是说接近对象存储的成本，然后性能的话呢，是以一个接近啊，甚至达到说数据库的一个性能啊，所以呢，什么叫胡库呢，
就是呃，使用体验和这个性能呢，是一个数据库的这样的一个层面的能力，然后呢，关于规模和成本呢，是一个胡的成本，
我们把这四条做到一个系统里面去啊，这个是一个最直观的，叫什么叫胡库的一个定义。
那呃，无独有偶呢，我们当时在做的时候，呃，因为是看到了很多这个头部企业，他们数据增长的这样的一个挑战，
摸到了摸到这里，呃，当时是24年到25年初吧，然后到那段时间呢，我们正好从这个油管上面看到这个Cursor CTO，
当时在这个Stanford一个一个讲座啊，他们当时也是遇到这个问题啊，就是当时这个应用抛出来之后，
这个编程的这个爆发，那破天的流量来了之后，
到底能不能接住的问题啊，当时的话呢，这个报告里面呃，就是他们是在那个高速增长期的时候，就是再24、24年底、25年初那一段，
呃，几个月内换了四套数据库啊，然后呢，每没有一套是能撑得住他们的增长的啊，就是真的是几个月，然后呃，这个标题的话，
我印象当时是咱们国内的，我忘了哪家媒体了，就是就是exactly这个这个这个字的标题啊，数据库选择这个公司差点凉凉，
就是破天的这个流量来了之后呢，险些没有接住啊，那他们最后呢，在内部的自研系统里面也是走到了同样的一个一个位置啊，
就是说要围绕对象存储去重构我们的整个的AI数据基础设施啊，换了这条路之后呢，呃，一切服务都稳住了啊，
而且到后面到现在的话呢，这个其实后面的增长这个曲线还是持续了很久啊，到现在呢，还是比较稳定的啊，
那当然我们说从这个呃，就是呃，数据库到这个这个胡库的话呢，背后说我为什么数据库就不行，为什么一定要一定要走这个胡库的架构，
为什么像Cursor这样子，他们在数据库层面也也很难解这个问题啊，当然我们今今天这个时间有限，
不会说深入探讨这么多的这个这个大型系统的一些设计的约束啊，这样一些问题啊，那当然我我们在座的，
如果有一些这个比较像我一样偏老登的这种程序员朋友的话呢，大家有可能，
比如说参与过当年的一些这个大型分布式的数据系统构建，或者是分布式的这种高性能系统构建的话，一定是知道我在说什么啊，
就是这个这个维护这种大型分布式系统的这种啊，特别传统那种什么C++啊，这这样的一些代码的这个它的复杂度啊，
特别是我们这样一个系统，如果说要它的规模提高一个数量级，
这个事有多难啊，
那呃，像之前的话，一直没有找到一个比较好的这种直观的例子去讲这个事啊，直到今天的话呢，这个这个飞机路上，
我想到一个很好的这个这个这个比喻，它就呃，在数据库里面，如果是支撑AI的这个指数的增长，大概是什么感觉呢，
就不知道大家有没有有没有看到那种他们像德国啊，北美就是有那种呃，
就是酒吧里面，就是大家会端非常多的那个，就是扎皮那个杯子嘛，
啊，有的可能会一个人端非常多的扎皮杯子啊，甚至后面有一些比赛嘛，就是比大家说这个扎皮杯子你能端多少个，然后呢，走一段距离，
这个这个酒水呢，呃，尽可能不洒，或者是少洒一些啊，那我们在数据库这个架构里面去支撑这个AI数据的指数增长，就非常像这个过程啊，
就是我们手里面，我们的这个工程师，不管是开发设计还是这个运维的同学啊，
就是这个这个端这些扎皮的这个服务生，然后呢，这些扎皮杯子呢，就是我们说的这个服务器上面的这些这个数部署数据库的这个服务器上面的资源，然后呢，
我们这个里面的酒的话呢，
呃，就像是我们在指数增长的数据啊，也就是说这个任务，我们一边要端这个这个这个酒，然后呢，还有这个数据不停的往里面灌，这个酒不停的往里面灌啊，
我们要保证说一直端下去，同时呢，呃，这个酒呢，是不能洒的啊，比赛里我们酒是可以洒，但是实际情呃，这个实际情况下呢，如果洒了，
就意味着说一些非常严重的这个系统的问题啊，一般都是最高级的一些问题，比如说像这个OOM啊，
或者是一些极限水位扩缩容啊，或者是数据一部分数据不可用啊，或者整个系统不可用啊，
都是这样一些级别非常高的这个这个系统问题啊，
本质上来讲呢，就是我们如果是拿数据库架构尝试去承载指数级的我们的AI的数据增长的话呢，
它是一个拿有限容量、有限资源去对抗一个指数增长数据的这样一个问题，而是不匹配的。
那为什么这个我们说到这个Lakebase胡库这个架构可以呢，啊，就是我们最关键的一点，就是把两边拉齐了啊，
就是我们的这个系统，我们的这个数据基础设施的一个假设，
是我拿一个无限容量的这样一个基础设施去对抗指数级增长的AI数据啊，这两边看至少看起来的话，它就匹配了啊，所以呢，
呃，包括我们自己内部，还有我们的很多的头部企业客户，其实大家的这个研发能力不弱的啊，就是换到这个架构之后呢，
大家开始说把这个团队的精力从说解决大规模系统的复杂度问题，包括这些所有的约束都塞到一个杯子里面，这样一些问题呢，
转移到了我们去更好的聚焦的去解决规模和成本的问题啊，这是一个非常非常大的转变。
那到这个阶段之后呢，呃，就到我们说可能很具体的这个胡库了，当然我们胡库并不是很简单的说，就是把一个数据库，
然后脑袋装到一个对象存储身子上结束了啊，这个里面呢，也包括呃，这不是咱们今天报告的内容啊，就是也包括这个整个的，
因为它是一个数据库系统的一个redesign啊，包括这个architecture，然后这个algorithm，
还有一些我们的索引数据分片的围绕这样的一个新的呃，对象存储的一个重新的设计啊，那我们把这些所有的这个胡库的技术的细节抛开，
如果只看数据层面，这这个这个这个显示的不是很好啊，呃，其实是三层啊，就是上面一层呢，还是对应的我们传统的数据库这一层，
就是这个服务器本地的，
我们说叫local cache啊，本地缓存，然后呢，我们中间其实还有一层啊，就是在服务器和对象存储中间呢，
有一个远端缓存remote cache啊，然后呢，
最底下呢，是对象存储啊，就是最冷的这一层，所以呢，就是这个热温冷三层，呃，虽然比较乱啊，但是我幸好这个这个文字上面，
我拿这个颜色区分出来了啊，那这个最底下这一层的话呢，就是以这个AWS为例啊，最底下这一层呢，就是这个接近，非常接近对象存储的成本啊，
像AWS的话呢，应该是0.025，我没记错的话，那就差不多是在这个这个位置，然后呢，
这个remote cache的话呢，是这个三毛啊，然后我们说如果在服务器啊，也就是传统的数据库的话呢，
我们服务每GB每月折算过来，差不多是三块钱的成本啊，都是这个美金单位，那到这个胡库阶段呢，就是等于说给我们的AI应用啊，
这个一个重新审视我们的数据到价值到它如何服务的这么一个新的空间啊，那这一套推出去之后呢，很多客户我们会跟他们坐到一起啊，就去看说，
哎，我们的业务里面到底哪些数据真的值得放到三块这一档去服务啊，哪些呢，可能你就是三分这一档就OK了啊，那每一级的话呢，
是一个十个数量级啊，所以这样的一个呃，一个数量级，不好意思，所以这样一个架构的话呢，是可以很好的去支撑我们说接下来的这个数据的，
至少是到26、27，
呃，我们说乐观一点的话呢，可能到28，呃，这样的一个阶段的数据的这个进一步的增长，然后另外一个呃，我刚才不好意思啊，
就另外一个点的话呢，就是说我们为什么原来的数据库系统是不行的，是因为呃，就我们只只能在最上面这个，
就是我们说这个热缓存，本地缓存这一层提供这个正常的这个数据的访问和写入服务，那现在不一样，就胡库了，
我们告诉在告诉你说在这样一个架构里面，你不管把数据释放到最底下对象存储这一层，还是放到这个远端缓存这一层，
还是放到你本地缓存这一层，它都可以提供这个你的这个这个需要的业务上功能上面的这些查询、读写、分析的任务啊，
那你更关心更多需要关心的是你的tradeoff问题啊，
哪些我可以降低一些成本放在下面，哪些我要服务质量高，我给他加一钱放在上面啊，是这样的一个事情。
那举个例子啊，比如说这个我们说呃，AI和agent应用，那这里的话呢，呃，啊，这个这个这个非常直接啊，
比如说我们说假设有这个100万到200万的注册用户啊，传统的话呢，我们可能把这个用户所有数据全部放到这个数据库上面，
最上面就是三块的这个成本啊，那现在呢，就有很大的变化，我们可以把这个100万、200万的全量注册用户呢，
全部放到对象存储上去服务，然后我只把我的日活啊，比如说3%到15%的用户呢，放到上面，花三块钱的这个成本去支持，然后呢，
可能周活或者月活呢，放到中间remote缓存这一层啊，当然我们这个图看起来是静态的，实际上它是动态的，
就是说如果是用户新上来，最近活跃用户呢，会从这个最底下这层呢，会放到上面啊，那如果说加上一些业务层面的一些信息进来的话呢，
其实甚至有可能做到说，我们的整体成本呢，接近对象存储，但是所有的用户服务质量是接近最上面的这个数据库啊，
那举个例子，比如说呃，我们说有一个前一阵子不怎么活跃用户，他已经落到了这个最底下最冷的这一层，
那他比如说就是打开应用了啊，打开这个APP了，或者是登录了，那在业务侧呢，给到infra一个信息啊，
说你帮我把这个用户的数据呢，从这个下面第三层加载到上面第一层，那这个过程呢，其实呃，是秒级的，很快啊，所以呢，
当用户真的说打开这个应用开始去，他的任务涉及到数据查询的时候呢，绝大多数情况他的数据已经是在最上面最热这一层了啊，所以这样一个架构呢，
呃，就特别是加上一些我们的业务侧的一些非常容易拿到的一些信息，
打到系统侧啊，就能达到，基本能达到，说我们的成本很接近对象存储，然后呢，我的服务质量呢，
而且是全部是用户的服务质量都很接近这个上面的这个这个本地的热的这个数据库，这样的一个级别的服务，那当然了，
就是除了说我们的面向这个线上服务以外呢，这个线下的挖掘啊，也非常类似啊，这种的话呢，
更多的是说我们在不管是从外部数据源或者自己的服务积累了非常多数据啊，典型的场景呢，就是我们要去找哪些，不管是agent trace也好，
或者是一些数据本身啊，就就我的这个模型或者agent呢，其实做的还不够好，我把这些挑出来之后呢，
要去加到我的这个harness的部分，或者是post-training的部分啊，那以往的话呢，
我们可能要全量的去起一些spark或者red job啊，或者是我们说真的成本很高的话，能接受的话，
就是都放到一个数据库里面，那现在呢，就结合刚才那个架构里面呢，就是我们确实所有的这些数据是放到一个对象存储的啊，
但是任何一个时间我们要去对这些数据访问的时候呢，它的这个数据，当然我们不是全量数据，
因为这个里面有很多我们说数据分片和这些加载技术的优化啊，只有一一部分我们说这次查询一定涉及的数据，
它会加载到上面来，然后随着任务结束或者请求结束之后呢，又回到这个上层是零负载，OK，所以整体来说呢，不管是我们啊，
其实AI的话呢，整体我们接触的用户最多的是三大类负载啊，就是这个图里面中间的这一层啊，
就是实时的这个retrieval啊，或者是这个这个real time的这个search啊，
典型的比如说我们就是一些memory啊，或者是IP的这种版权，比如我们生成了一个短句，
我要看看有没有版权的一些侵权问题啊，或者是我要去做一些多模态召回，然后保证我的，比如我是做多级的这种转短句或者其他内容，
保持它的一致性啊，或者是我线上的提供这个用户的搜索，或者是推荐服务啊，这部分呢，
就是实时的这个召回，然后还有一部分呢，是这个interactive discovery，就是这个我们刚才说的，
我可能要去观察我的后台数据，看哪些数据呢，
能够帮助我进一步提升我agent或者模型能力，还有一些呢，就是像一些批量分析任务，呃，比如说像这个我们说的，
我要去采这个这个后训练的一些数据的这个这个多样性，解决多样性的问题，或者是聚类，找一些这个分布中的长尾的这种离群点啊等等，
这样一些问题啊，整体上来说呢，除了刚才我们说的呃，
lakebase能够帮助大家去支撑指数级增长啊，然后提供这个容量和成本的这样一个比较好的方案以外呢，
其实更多的一点是呃，因为我们整个架构是数据都统一的放到这个这个这个呃，最底层，然后上面是计算嘛，
所以它能够很快的去打通我们这样的整个的一个迭代闭环啊，也就是说能够让我们的数据基础设施呢，
提高我们的数据的这种迭代的这个飞轮的效率啊，刚才这个图呢，可能比较复杂，这个就是一个简化的一个形态啊，底下呢，
我们整个的一个呃，业务的数据呢，做统一的积累，然后上面的业务呢，
就是刚才说的这个三大类负载啊，然后整体上的能够去很好的对抗这个规模和成本的这样一个问题啊，
那当然我们也有一些走到特别靠前的用户，呃，会问说那lakebase架构按照这个模式，比如说27年，
我们就看到千大千亿万亿的应用，后面可能更高，是不是够用，那接下来呃，
这个我们说lakebase架构再往后要10倍百倍的空间从哪里要啊，那接下来我们现在看到的一个点，很关键一个点呢，
就是说呃，整个的数据基础设施基础设施，特别是找数据这个环节呢，呃，就有点像这个大模型的，我们说那个那个那个cache一样，
就是我已经查过算过的东西，能不能不要再重新算了啊，这个是有非常多的机会的啊，比如说我们说查这个，等于说这个呃，基础设施系统呢，
要去了解到更多业务侧面，说你去不管是这个多次查询还是多轮查询啊，我希望说能够更快的知道说你可能多轮查询找了好几个地方，
我能更快的告诉你说，其实你的多轮的最后那个地点，那个要查到那个位置呢，我直接给你啊，去避免这个多轮查询，
或者是呃，因为我们不管是比如说写代码也好，这个这个一些日常的任务也好，绝大多数情况呢，
其实大家的查询它是有这种共性的啊，就是把这些共性呢，再去压到这个基础设施里面啊，就是有共性的部分呢，
我们去节省这些呃，或者是移除尽可能移除这些这个重复的查询啊，这里呢，呃，当然到下个阶段，
我们觉得还会至少有一到两个数量级的这个提升空间，对啊，呃，谢谢，这个是我们的这个公众号和这个社区交流群，
如果大家关注我们呃，包括这个AI infra基础设施，或者是lakebase进展的话呢，
就希望大家能够关注我们的这个这个这个交流的渠道啊，谢谢各位。
好的，谢谢仁通，thanks仁通，

## English

And next up is…
From Zelix’s Ren Tong.
Uh, let's welcome, uh, Ren Tong from Zelix.
Please give them a round of applause.
Hi, everyone. I’m Guo Rentong from Zelix.
I think those of you here who’ve used vector databases are probably familiar with us and the Zelix team.
And our open-source vector database project, Muse.
If you’ve been following what we’ve done over the past year to year and a half, you’ll have seen that we’ve made a major architectural shift.
Specifically, this is about AI data—vectors, of course, but now it’s much broader, including text that’s highly relevant to agents.
And JSON.
Okay.
Text, JSON, tags, and vectors.
For this kind of semantic data, we’ve made a major upgrade to the infrastructure layer, moving from a vector database to a lakebase.
It’s an architecture we call a “lakebase”—a combination of a data lake and a database.
So, uh...
As a result, people in our community and many of our enterprise customers often ask us…
So what’s the fundamental difference between a lakebase and a database? And why do we keep saying it’s driven by the growth of AI data?
Why do we ultimately need to move to a lakebase architecture?
We’ve worked with many teams across large language models, video-generating multimodal models, and smart devices.
That includes embodied AI and autonomous driving, as well as many leading customers in specialized industries.
After working through it together, we found that the solution is a lakebase architecture.
And today, at this conference, I’d like to talk a bit about this lakebase architecture.
Including some hard lessons we learned while exploring it together with our customers.
Of course, we’ve also reached some fairly clear conclusions.
So if you’re thinking about how to support the exponential growth of your business and your data in the years ahead, I hope this will be useful.
Or if you’ve already hit a wall as your data has grown,
I hope today’s talk gives you some ideas.
Okay.
Right. Let me start with a quick introduction. At Zelix, we’ve been focused on vector databases, and…
Since the Muse project was open-sourced in 2018, it has remained the world’s most popular vector database.
By measures such as deployments worldwide and GitHub stars and forks, it has consistently held that top spot.
In China, on average, about one in every ten…
Of the companies that use a vector database, roughly nine out of ten use either our open-source or commercial solution.
We began developing our commercial offering in 2023.
And over the past few years, we’ve also been…
iterating quite rapidly.
Throughout that process, we’ve remained in the global leaders’ quadrant for this space.
This shows our global service coverage to date. We’re now available on six major cloud providers across, if I remember correctly, 39 availability zones.
That coverage also supports companies here in China that are expanding their businesses globally.
In particular, we serve many leading companies taking AI businesses global.
These are some of the customers and enterprise partners we currently work with.
Right, so that’s a quick introduction to who we are.
The main driver behind the evolution from vector databases—or databases more broadly—to lakebases is the growth in data.
And of course, as AI capabilities have improved, token consumption has grown too. There are two charts here. The first one...
It’s been more than three years since the first ChatGPT. Many of us here probably first became aware of this wave of AI through conversational chatbots.
But if you tried some of the early products or read the research papers, you’ll know it actually started with text completion.
It was essentially filling in the next word—that’s where it all began.
So, if we think of it as filling in the blanks...
If we take token consumption for text completion as one unit, it rises as we move to conversation and then to reasoning.
Agentic AI has actually been a research topic for several years; it’s only recently that real-world adoption has started to take off.
And now, with capabilities like self-improvement, token consumption for the same task goes up by roughly an order of magnitude at each step.
This chart shows model intelligence, the complexity of tasks it can handle, and the tokens it consumes.
The other chart is about data.
This comes from something we’ve observed. What does it show? We’ve been working on this since 2023—and actually, even before that.
We’ve been talking with users and tracking, year by year, the approximate number of data records behind the largest individual business use case. This year...
It’s already reached the hundreds-of-billions range: the largest single use case has data on that scale behind it. I don’t mean exactly 100 billion records—just that order of magnitude. Last year, it was in the tens of billions.
The year before that, it was around a billion. This pattern has held for four or five years now, with the scale increasing by an order of magnitude each year.
And based on what we’re seeing, that growth could accelerate even further in 2027 and 2028.
Because in 2023 and 2024, most of the data came from our existing systems or from people.
Now, though, take familiar examples like world models and autonomous driving: people are increasingly starting to bring in...
...generated or simulated data, including the short snippets we’ve been discussing. In other words, data in the future...
...will increasingly accumulate as tokens are consumed. So even though the growth is already exponential, it could accelerate further in 2027 and 2028.
As AI is deployed at scale, that growth will accelerate even further.
So that’s the backdrop. Now...
Coming back to inference, here’s how we see it.
When we talk about going from 1× to 10×, it’s mostly about optimizing performance and cost within that trade-off.
We have solutions for that. But at 100× or 1,000×, the design trade-offs within a single server become a different matter.
There’s simply not enough room to achieve gains on that scale, so we have to rethink the architecture. Up to 10×, though...
We’re mostly focused on building a better database. But at 100× or 1,000× scale, that approach becomes hard to sustain. So we...
We’ve worked closely with many leading enterprise customers, tackling the challenges of supporting their growing businesses through a major architectural overhaul—moving to a lakebase approach.
Let me quickly recap what we did to scale from 1× to 10×, back in 2023 and 2024.
To get from 1× to 10×, we focused mainly on design trade-offs within a single server. Back then, we made—and still make—things like...
We offered performance-optimized and capacity-optimized instances, as well as cost-optimized ones, largely by getting more out of the underlying algorithms. And then...
That also meant optimizing how DRAM and NVMe were used within a server’s architecture.
We made trade-offs for different workloads. By 2025, and continuing through this year and next...
To scale from 10× to 100× or even 1,000×, we’re moving to a lakebase architecture.
With this architecture, I think the single most important design principle is...
It’s about redesigning our entire AI data infrastructure around object storage. For us, that means rethinking the architecture from the ground up with object storage at its core.
Or you could say we’re redefining the database system. Now, when we talk about “lakebase,” both data lakes and databases probably sound familiar. And of course, many of our current...
Many customers, especially large enterprises with centralized data platforms, already have a data lake. On top of that lake, they typically run several different types of databases, and in between...
They’re connected through data pipelines. But that’s not what we mean by “lakebase.” To put it in simple product terms...
So what is “lakebase”? It means you get the experience of using a database, while...
Its data capacity scales like a data lake—virtually without limit—while the overall cost per unit of data...
...is comparable to the cost of a data lake, close to object storage. And its performance approaches—or even matches—that of a database. So what exactly is a lakebase?
It gives you the usability and performance of a database, with the scale and cost of a data lake.
Bringing all four of those qualities together in one system—that’s the simplest way to define a lakebase.
And as it happened, when we started building this, we’d seen many leading companies struggling with rapid data growth.
That brings us to around 2024 or early 2025. Around that time, we happened to see a video on YouTube featuring Cursor’s CTO...
...giving a talk at Stanford. They had run into the same problem: after launching their app...
...coding took off and traffic surged through the roof...
...the question was whether their system could handle it. In that talk, they described their rapid-growth period around late 2024 and early 2025...
They switched databases four times in just a few months, and not one of them could keep up with their growth. It really was that fast. And the title of the talk was...
I remember a Chinese media outlet—I forget which one—used almost exactly that headline: “A database choice nearly brought the company down.”
When that massive surge in traffic hit, they nearly couldn’t handle it. In the end, their in-house system arrived at much the same solution.
In other words, we needed to rebuild our entire AI data infrastructure around object storage. Once we took that approach, all the services stabilized.
And that growth continued for quite a while. Even now, things are still fairly stable.
Of course, that raises the question: why couldn’t a database handle it? Why did we need to move to a lakehouse architecture?
Why was this problem so hard to solve at the database layer, even for a company like Cursor? Of course, we have limited time today...
We won’t go too deep into the design constraints of large-scale systems and related issues. But of course, for those of us here...
If there are any fellow programmers here who, like me, are a bit old-school, you might...
For example, if you were involved in building large-scale distributed data systems or high-performance distributed systems back in the day, you’ll know exactly what I mean.
The complexity of maintaining a large distributed system—especially one with a traditional codebase written in C++ and the like—is enormous.
Especially for a system like ours, if we wanted to scale it up by an order of magnitude,
just how hard would that be?
I’d never found a good, intuitive example to explain this—until today, on the flight here...
I came up with a good analogy for what it feels like to make a database keep up with AI’s exponential growth.
I don’t know if you’ve seen those things they have in places like Germany and North America, where...
You know how, in bars, people carry a whole bunch of those big beer mugs?
Some people can carry a huge number of beer mugs at once. They even have competitions to see how many you can carry over a set distance.
The goal is to spill as little beer as possible. Supporting the exponential growth of AI data with a database architecture feels a lot like that.
Our engineers—whether they work in development, design, or operations—have their hands full...
They’re like servers carrying those beer mugs. The mugs represent the resources on the servers where our databases are deployed, and...
And the beer in those mugs...
That’s like our exponentially growing data. The challenge is that, while we’re carrying these mugs, more and more beer keeps being poured into them.
We have to keep carrying those mugs without spilling a drop. In a competition, a little beer can spill, but in the real world, if our data spills...
That means a serious system failure—usually a top-severity incident, such as an out-of-memory error.
Or capacity scaling at its limits, some data becoming unavailable, or the entire system going down.
These are all very high-severity system issues.
Essentially, if we try to use a database architecture to handle the exponential growth of our AI data,
We’re trying to handle exponentially growing data with finite capacity and resources. That’s a fundamental mismatch.
So why do we say the Lakebase architecture can handle this? The key is that it brings the two sides into alignment.
It comes down to a fundamental assumption underlying our system and data infrastructure.
We’re using infrastructure with virtually unlimited capacity to handle exponentially growing AI data. At least on the face of it, the two are a match. So...
Our own engineering teams and those of many of our major enterprise customers are highly capable. But once they switch to this architecture...
Teams can shift their focus away from managing the complexity of large-scale systems and trying to cram everything into a container with limited capacity.
Instead, they can focus on scaling and cost. That’s a major shift.
At this point, we can get into the specifics of Lakebase. Of course, it isn’t simply a matter of taking a database and...
...putting its head on a body made of object storage and calling it a day. There’s much more to it, though that’s beyond the scope of today’s talk. It also involves the entire...
Because it’s a redesign of the database system, including its architecture and algorithms.
It also means redesigning things like indexes and data sharding around object storage. But let’s set aside the technical details of Lakebase.
If we look just at the data layer—this slide isn’t showing it very clearly—there are actually three layers. The top layer corresponds to a traditional database.
That’s the server’s local storage.
We call that the local cache. There’s another layer between the server and object storage.
There’s a remote cache, and then...
At the bottom is object storage, the coldest layer. So we have three tiers—hot, warm, and cold. The diagram’s a bit messy, but fortunately the labels...
I’ve used colors to distinguish the three tiers. Taking AWS as an example, the bottom tier costs about the same as object storage.
For AWS, it should be about $0.025, if I remember correctly. So it’s roughly at this point, and then...
The remote cache costs about $0.30, while storage on the server—in a traditional database—costs...
For our service, that works out to about $3 per GB per month, all in US dollars. By the time we get to the HuKu stage, that means for our AI applications...
This gives us a new way to rethink how data creates value and how we deliver that value. After we rolled this out, we sat down with many customers to look at...
Which data in our business really needs the $3-per-GB tier, and which would be fine on the three-cent tier? And for each tier...
That’s a tenfold difference at each tier—sorry, one order of magnitude. So this architecture can support the data we’ll be dealing with going forward...
At least until 2026 or 2027.
Or, to be optimistic, perhaps until 2028, as data continues to grow. And another thing—sorry, I meant to mention earlier...
Another point is why our original database system doesn’t work: we can only operate at this top tier...
That is, the hot-cache or local-cache tier handles normal data reads and writes. But now, with HuKu, things are different...
What we’re saying is that with this architecture, whether you move your data down to the object storage tier at the bottom or keep it in the remote cache tier...
...or keep it in the local cache tier, you can still run the queries, reads, writes, and analytics your business needs.
So what you really need to focus on is the trade-offs.
Which data can I move to a lower tier to save costs, and which data needs a higher level of service, so I’ll spend a bit more to keep it in the top tier? That’s the trade-off.
For example, take AI and agent applications. Here, the connection is very straightforward.
Say we have one to two million registered users. Traditionally, we might store all their data in the database.
That means paying the cost of keeping everything in the top tier. Now, though, things are very different: we can take the full dataset for those one to two million registered users...
...and serve it all from object storage. Then I’d keep only my daily active users—say, 3% to 15% of the total—in the top tier, paying the higher cost to support them. And then...
I might put weekly or monthly active users in the middle, remote-cache tier. Of course, the diagram looks static, but in practice, data moves between tiers dynamically.
So when a user becomes active, their data moves from the bottom tier up to the top. And if we factor in some business-level information...
We could even get our overall costs close to those of object storage while giving every user a quality of service close to that of the top-tier database.
For example, say a user hasn’t been active for a while, so their data has moved down to the coldest tier at the bottom.
Then, say they open the app or log in. The application can send a signal to the infrastructure layer...
...asking it to load that user’s data from the bottom tier up to the top tier. That takes just a few seconds, so...
By the time the user actually starts using the app and needs to query data, their data will, in most cases, already be in the hottest tier at the top. So with this architecture...
...especially when we add information that’s easy to get from the application side,
and pass it to the system, we can get our costs very close to those of object storage while keeping our quality of service...
...close to that of the hot local database at the top—for every user. Of course...
Besides serving live user requests, offline data mining works in much the same way. In that case...
More often, we’ve accumulated a lot of data, both from external sources and our own services. A typical task is to identify which records—whether they’re agent traces or...
...other data—show where my model or agent isn’t performing well enough. Once I’ve picked those out...
...I can add them to my harness or use them for post-training. In the past...
We might have had to run full-data Spark or Red jobs—or, if we could afford the cost...
...put everything in a database. Now, with the architecture I just described, all of that data is stored in object storage.
But whenever we need to access that data, we’re not accessing the entire dataset, of course...
Because we’ve optimized data sharding and loading, only the portion of data needed for a given query...
...gets loaded into the upper layer. Once the task or request is complete, that layer goes back to zero load. So overall, whether we’re...
For AI, the workloads we see most often from users fall into three main categories—the middle layer in this diagram.
The first is real-time retrieval, or real-time search.
Typical examples include memory and IP or copyright checks. Say we generate a short phrase...
I need to check whether it infringes any copyrights, or run multimodal retrieval to make sure that, say, when I turn longer content into short phrases or other formats...
...the content stays consistent. Or I might be providing users with online search or recommendation services. This category...
...is real-time retrieval. Another category is interactive discovery, which is what we were just talking about...
I might need to examine my backend data to see which records...
...can help me further improve my agent or model. Then there are batch analytics tasks, such as the ones we mentioned...
I need to collect diverse post-training data to address diversity issues, or use clustering to find long-tail outliers in the data distribution, and so on.
These are some of the challenges. Overall, apart from the real-time retrieval we just discussed...
Besides helping you handle exponential growth with a good balance of capacity and cost, Lakebase can also...
More importantly, our architecture puts all the data together in a unified layer at the bottom, with compute on top.
So it can quickly connect the entire iteration loop, allowing our data infrastructure to...
...make the data iteration flywheel more efficient. The previous diagram may have been a bit complex, so this is a simplified version. At the bottom...
We bring all our business data together in one place, and the applications on top...
...are the three main types of workloads I just mentioned. Together, this architecture helps us manage the challenges of scale and cost.
Of course, some of our most forward-thinking customers ask, “If Lakebase follows this architecture, then by 2027...”
...when applications reach scales of billions, hundreds of billions, or even trillions—and perhaps more after that—will it still be enough? Next...
So where will Lakebase get the headroom to scale another tenfold or hundredfold? That brings us to a key point we’re seeing now...
The entire data infrastructure—especially the part where you find the data—is a bit like a cache for a large language model.
If I’ve already queried or calculated something, can we avoid doing it all over again? There’s a lot of potential there. For example, when we query data, the infrastructure...
...needs to understand more of the business context. Whether it’s repeated queries or a multi-step search, I want it to recognize quickly that you may have already looked in several places...
...so I can identify where your multi-step search will ultimately lead and give you the result directly, avoiding all those extra queries.
Or, whether we’re writing code or handling everyday tasks, in the vast majority of cases...
...our queries actually have a lot in common. If we build those shared patterns into the infrastructure, then the common parts...
...can be used to save work—or eliminate as many redundant queries as possible. Of course, as we move into the next phase...
We believe there’s still room for at least a tenfold to hundredfold improvement. Thank you. Here are our official account and community discussion group.
If you’d like to follow our work on AI infrastructure or the progress of Lakebase...
We hope you’ll follow these channels and join the conversation. Thank you, everyone.
Okay, thank you, Rentong. Thanks, Rentong.

## 原文 Original

然后下一位是来
自Zelix的任通。
Uh, let's welcome, uh, Ren Tong from Zelix.
大家掌声欢迎。
呃，大家好，我是Zelix的郭仁通。
啊，就，呃，相信咱们在场这个用过限量数据库的这个小伙伴们应该对我们比较熟悉啊，包括我们的Zelix团队，
还有我们这个开源的Muse的这个限量数据库的项目。
呃，如果大家这个关注我们最近一年到一年半的这个动作呢，呃，大家会看到我们最近做了一个很大的这个架构的演进。
啊，就是针对咱们AI数据的这个，呃，向量，包含现在很泛化了，包括我们说现在这个agent，呃，强相关的这些文本啊，
JSON啊。
Okay.
呃，文本JSON标签向量啊，
这样的一些语义层的数据呢，我们把这个infra这层从向量数据库啊，做了一个很大的升级到这个lakebase啊，
就是这个我们说叫湖库啊，这样一个架构。
那，呃，
结果我们包括我们的这个社区小伙伴，包括我们的很多企业用户也平时也会经常问，说，呃，
那这个lakebase和database到底本质上有什么区别啊，为什么我们总说这个就是AI数据的这样一个增长，
那最终还是要走到lakebase这样一个架构。
呃，那前面的话呢，我们跟非常多的，包括我们这个大语言模型到现在的这个视频的这种多模态生成模型，还有smart devices啊，
这个具身啊，还有这个像自动驾驶啊，非常包括也包括很多这个垂域的头部的这个客户。
啊，大家一起打磨下来呢，就是，呃，找到这个solution呢，就还是这个lakebase啊，这样一个架构。
那当然今天，呃，这个借咱们这个大会的分，呃，这个分享呢，也是希望说去聊一聊我们这个湖库这样一个架构，
包括我们和这个我们这个客户在这个共同的探索过程中呢，一些，呃，苦涩的教训吧。
当然也有一些这个，就是我们拿到的比较明确的一些结论。
那希望说咱们在场如果有一些小伙伴在关注，呃，我们如何去支撑接下来用用这个我们的业务的指数，指数式增长，还有数据的指数增长啊，
或者说我们已经去撞到了这个数据的这种这个增长的这面墙的话呢，
希望我们，呃，今天的这个内容呢，能给大家一些一些启发吧。
Okay.
对，啊，先做一个我们我们的这个快速自我介绍啊，就是我，呃，我们Zelix呢，就在，呃，一直在做这个向量数据库这个方向，然后呢，
Muse这个项目从18年开源到现在，一直是保持着全球最受欢迎的向量数据库这样一个位置。
啊，包括全球的部署，还有包括像GitHub上面Starfolk这样一个数字层面呢，都是，呃，一直在这个最受欢迎这样一个位置。
那从咱们中国区来讲呢，呃，平均下来差不多每10个，
呃，用过向量数据库的企业用户呢，差不多有9家啊，都在用我们的这个开源或者是商业化的这样一个方案。
呃，那我们从23年23年的时候呢，开始做这个商业化的这个布局，呃，
最近几年呢，也是在这个，
呃，迭代的比较快。
在这个过程呢，一直是保持这个这个赛道的这个全球，呃，这个领导者这样一个象限。
这个是我们到目前的全球的服务的覆盖，呃，到现在呢，是覆盖了全球6个主要的供应云，呃，包括没记错应该是39个这个可用区啊，
这样的一个覆盖，也支撑了咱们国内这个，包括海外做全球化生意的啊，
特别是AI围绕AI做全球化生意的非常多的这个头部客户。
呃，这是我们的一个现在的共同的这个，呃，服务的这个客户和这个这个企业的伙伴。
对，那这是我们的一个快速的介绍。
呃，那我们从向量数据库啊，或者是从database到lakebase的一个非常大的演进的动机呢，就是数据增长，
或者说当然这个过程呢，也伴随着这个AI能力提升之后的这个token的消耗增长啊，这有两张图啊，前面一张图呢，
就是从这个最早啊，最早这个ChatGPT到现在三年多啊，我们现在这个在场小伙伴可能很多大家熟悉是从这个对话开始了解说这轮AI的啊，
但在之前如果说大家去试用过一些早期的产品，或者是读过一些research paper的话呢，其实最早的时候是从这个completion，
就是填词啊，这个阶段做下来的。
那我们从假设填词的话呢，
这个token消耗是这个一单位的话呢，基本上到对话，然后呢，reasoning，
呃，最近的这个，其实agent这个事已也也也这个从research这个这个角度也好几年了，只是现在落地开始爆发，
包括现在有一些这个自演进的一些这个能力之后呢，基本上到每掉一跳，呃，同样的一个任务呢，我们的token消耗就这个上升一个数量级啊，
这个是我们说的模型智能的能力，呃，包括能解决的任务的复杂度，还有这个消耗的这一张图。
那另外一张图呢，是关于数据啊，
这个是我们来自我们的一个观察啊，这个观察大概讲的什么事呢，就是呃，我们从23年，其实再再往前也一直在做啊，
就是我们去跟用户去交流，包括这个观察说每一年单一业务，那最大的这个它的背后业务背后的数据条目大概是什么量级啊，今年的话呢，
就已经到了这个千亿级啊，就是最大的一个业务，它背后呢有千亿条数据啊，这不是1,000亿啊，就是千亿条这个量级，去年呢是百亿，
前年的话呢10亿，呃，每一年都如此，已经持续了这样四五年啊，每年翻这个一个数量级。
那接下来的话呢，呃，从我们的观察来说，到27年到28年，可能这个增长速度还要再加速啊，
因为像从23、24年这个时间段呢，更多的这个数据来自于我们的现有系统啊，或者是我们的人，
那到现在呢，比如说我们呃，最常直观的呃，这个像世界模型也好，这个自动驾驶也好，大家越来越多的就开始引入这个呃，
生成的或者模拟的数据啊，包括我们说这个跟大家聊比较近的这些短句啊，这些那也就是说未来的这些数据呢，
它更多的是伴随着token消耗去积累啊，所以这个过程呢，虽然已经是指数级比较夸张了，但是有可能27年、28年呢，
在这个AI呃，大规模落地的这个这个过程中呢，还还会加速。
啊，是这样一个背景，那呃，
回到说infer这边呢，呃，是这样看的，
就是说我们一倍到十倍的话呢，大家讲的更多的是在做性能优化、成本优化啊，在这样的一个trade-off空间里面呢，
我们是有解的，但是呢，到百倍、千倍之后呢，啊，我们说在一个服务器内，我们这样的一个空间里面去做设计的一些trade-off，
呃，基本上是找不到这样这么大的空间的，所以只能是走到架构重构啊，所以呃，到十倍之前的话呢，
我们更多的是讲如何做好一个database，到百倍、千倍之后呢，这条路呢，其实是比较难以为继的，那我们呢，
也是跟很多头部企业客户啊，伴随他们的业务的这个支撑的这个挑战一起呢，去做了一个非常大的这种架构的重构啊，也就是到这个lakebase啊，这样的一个方式。
啊，这个是呃，一个回顾啊，就是说我们从一倍到十倍啊，我们做了什么事，当年就是23年到24年，
呃，这个一倍到十倍的玩法呢，我们更多的是做服务器内的这样的一些设计trade-off啊，当时我们做了，当然现在也有啊，
就是我们的这个性能型实力、容量型实力，然后成本优化的实力啊，更多的是去这个挖算法本身的红利，然后呢，
包括说去在这个服务器内的你的这个DRAM、NVMe这样的一个架构上面呢，
去做面向不同workload的一些取舍啊，到这个25啊，到今年，包括明年，
就是10倍到100倍的、1,000倍的时候呢，我们是走的这个啊，走到这个这个lakebase啊，
这样的一个架构下面啊，整体上我觉得呃，最大的一个核心的架构的重点呢，
就是围绕着对象存储去重新设计我们的整个的AI数据基础设施啊，当然当然在我们这边呢，就是围绕着对象存储去重新设计，
或者说叫重新定义这个数据库系统啊，那呃，胡库这个事呢，大家听起来好像就是胡和库都比较熟悉啊，就当然我们现在很多这个，
特别是一些大的中台客户，本身自己就有胡，然后呢，胡上面一般呢，就是有这个几种不同的类型的这个数据库，中间呢，
通过这个数据管道去连接，这样一个架构啊，但胡库呢，不是指的这件事啊，那我们给一个呃，通俗易懂的这种产品能量上的定义呢，
就是什么叫这个lakebase，什么叫胡库啊，就是我们的使用呃，使用的体验呢，是一个数据库的体验，然后呢，
它的这个容量，这个数据的容量和扩张能能力，是像胡一样，是可以无限扩张的，整体的这个per per数据的这个成本呢，
是胡的成本，也就是说接近对象存储的成本，然后性能的话呢，是以一个接近啊，甚至达到说数据库的一个性能啊，所以呢，什么叫胡库呢，
就是呃，使用体验和这个性能呢，是一个数据库的这样的一个层面的能力，然后呢，关于规模和成本呢，是一个胡的成本，
我们把这四条做到一个系统里面去啊，这个是一个最直观的，叫什么叫胡库的一个定义。
那呃，无独有偶呢，我们当时在做的时候，呃，因为是看到了很多这个头部企业，他们数据增长的这样的一个挑战，
摸到了摸到这里，呃，当时是24年到25年初吧，然后到那段时间呢，我们正好从这个油管上面看到这个Cursor CTO，
当时在这个Stanford一个一个讲座啊，他们当时也是遇到这个问题啊，就是当时这个应用抛出来之后，
这个编程的这个爆发，那破天的流量来了之后，
到底能不能接住的问题啊，当时的话呢，这个报告里面呃，就是他们是在那个高速增长期的时候，就是再24、24年底、25年初那一段，
呃，几个月内换了四套数据库啊，然后呢，每没有一套是能撑得住他们的增长的啊，就是真的是几个月，然后呃，这个标题的话，
我印象当时是咱们国内的，我忘了哪家媒体了，就是就是exactly这个这个这个字的标题啊，数据库选择这个公司差点凉凉，
就是破天的这个流量来了之后呢，险些没有接住啊，那他们最后呢，在内部的自研系统里面也是走到了同样的一个一个位置啊，
就是说要围绕对象存储去重构我们的整个的AI数据基础设施啊，换了这条路之后呢，呃，一切服务都稳住了啊，
而且到后面到现在的话呢，这个其实后面的增长这个曲线还是持续了很久啊，到现在呢，还是比较稳定的啊，
那当然我们说从这个呃，就是呃，数据库到这个这个胡库的话呢，背后说我为什么数据库就不行，为什么一定要一定要走这个胡库的架构，
为什么像Cursor这样子，他们在数据库层面也也很难解这个问题啊，当然我们今今天这个时间有限，
不会说深入探讨这么多的这个这个大型系统的一些设计的约束啊，这样一些问题啊，那当然我我们在座的，
如果有一些这个比较像我一样偏老登的这种程序员朋友的话呢，大家有可能，
比如说参与过当年的一些这个大型分布式的数据系统构建，或者是分布式的这种高性能系统构建的话，一定是知道我在说什么啊，
就是这个这个维护这种大型分布式系统的这种啊，特别传统那种什么C++啊，这这样的一些代码的这个它的复杂度啊，
特别是我们这样一个系统，如果说要它的规模提高一个数量级，
这个事有多难啊，
那呃，像之前的话，一直没有找到一个比较好的这种直观的例子去讲这个事啊，直到今天的话呢，这个这个飞机路上，
我想到一个很好的这个这个这个比喻，它就呃，在数据库里面，如果是支撑AI的这个指数的增长，大概是什么感觉呢，
就不知道大家有没有有没有看到那种他们像德国啊，北美就是有那种呃，
就是酒吧里面，就是大家会端非常多的那个，就是扎皮那个杯子嘛，
啊，有的可能会一个人端非常多的扎皮杯子啊，甚至后面有一些比赛嘛，就是比大家说这个扎皮杯子你能端多少个，然后呢，走一段距离，
这个这个酒水呢，呃，尽可能不洒，或者是少洒一些啊，那我们在数据库这个架构里面去支撑这个AI数据的指数增长，就非常像这个过程啊，
就是我们手里面，我们的这个工程师，不管是开发设计还是这个运维的同学啊，
就是这个这个端这些扎皮的这个服务生，然后呢，这些扎皮杯子呢，就是我们说的这个服务器上面的这些这个数部署数据库的这个服务器上面的资源，然后呢，
我们这个里面的酒的话呢，
呃，就像是我们在指数增长的数据啊，也就是说这个任务，我们一边要端这个这个这个酒，然后呢，还有这个数据不停的往里面灌，这个酒不停的往里面灌啊，
我们要保证说一直端下去，同时呢，呃，这个酒呢，是不能洒的啊，比赛里我们酒是可以洒，但是实际情呃，这个实际情况下呢，如果洒了，
就意味着说一些非常严重的这个系统的问题啊，一般都是最高级的一些问题，比如说像这个OOM啊，
或者是一些极限水位扩缩容啊，或者是数据一部分数据不可用啊，或者整个系统不可用啊，
都是这样一些级别非常高的这个这个系统问题啊，
本质上来讲呢，就是我们如果是拿数据库架构尝试去承载指数级的我们的AI的数据增长的话呢，
它是一个拿有限容量、有限资源去对抗一个指数增长数据的这样一个问题，而是不匹配的。
那为什么这个我们说到这个Lakebase胡库这个架构可以呢，啊，就是我们最关键的一点，就是把两边拉齐了啊，
就是我们的这个系统，我们的这个数据基础设施的一个假设，
是我拿一个无限容量的这样一个基础设施去对抗指数级增长的AI数据啊，这两边看至少看起来的话，它就匹配了啊，所以呢，
呃，包括我们自己内部，还有我们的很多的头部企业客户，其实大家的这个研发能力不弱的啊，就是换到这个架构之后呢，
大家开始说把这个团队的精力从说解决大规模系统的复杂度问题，包括这些所有的约束都塞到一个杯子里面，这样一些问题呢，
转移到了我们去更好的聚焦的去解决规模和成本的问题啊，这是一个非常非常大的转变。
那到这个阶段之后呢，呃，就到我们说可能很具体的这个胡库了，当然我们胡库并不是很简单的说，就是把一个数据库，
然后脑袋装到一个对象存储身子上结束了啊，这个里面呢，也包括呃，这不是咱们今天报告的内容啊，就是也包括这个整个的，
因为它是一个数据库系统的一个redesign啊，包括这个architecture，然后这个algorithm，
还有一些我们的索引数据分片的围绕这样的一个新的呃，对象存储的一个重新的设计啊，那我们把这些所有的这个胡库的技术的细节抛开，
如果只看数据层面，这这个这个这个显示的不是很好啊，呃，其实是三层啊，就是上面一层呢，还是对应的我们传统的数据库这一层，
就是这个服务器本地的，
我们说叫local cache啊，本地缓存，然后呢，我们中间其实还有一层啊，就是在服务器和对象存储中间呢，
有一个远端缓存remote cache啊，然后呢，
最底下呢，是对象存储啊，就是最冷的这一层，所以呢，就是这个热温冷三层，呃，虽然比较乱啊，但是我幸好这个这个文字上面，
我拿这个颜色区分出来了啊，那这个最底下这一层的话呢，就是以这个AWS为例啊，最底下这一层呢，就是这个接近，非常接近对象存储的成本啊，
像AWS的话呢，应该是0.025，我没记错的话，那就差不多是在这个这个位置，然后呢，
这个remote cache的话呢，是这个三毛啊，然后我们说如果在服务器啊，也就是传统的数据库的话呢，
我们服务每GB每月折算过来，差不多是三块钱的成本啊，都是这个美金单位，那到这个胡库阶段呢，就是等于说给我们的AI应用啊，
这个一个重新审视我们的数据到价值到它如何服务的这么一个新的空间啊，那这一套推出去之后呢，很多客户我们会跟他们坐到一起啊，就去看说，
哎，我们的业务里面到底哪些数据真的值得放到三块这一档去服务啊，哪些呢，可能你就是三分这一档就OK了啊，那每一级的话呢，
是一个十个数量级啊，所以这样的一个呃，一个数量级，不好意思，所以这样一个架构的话呢，是可以很好的去支撑我们说接下来的这个数据的，
至少是到26、27，
呃，我们说乐观一点的话呢，可能到28，呃，这样的一个阶段的数据的这个进一步的增长，然后另外一个呃，我刚才不好意思啊，
就另外一个点的话呢，就是说我们为什么原来的数据库系统是不行的，是因为呃，就我们只只能在最上面这个，
就是我们说这个热缓存，本地缓存这一层提供这个正常的这个数据的访问和写入服务，那现在不一样，就胡库了，
我们告诉在告诉你说在这样一个架构里面，你不管把数据释放到最底下对象存储这一层，还是放到这个远端缓存这一层，
还是放到你本地缓存这一层，它都可以提供这个你的这个这个需要的业务上功能上面的这些查询、读写、分析的任务啊，
那你更关心更多需要关心的是你的tradeoff问题啊，
哪些我可以降低一些成本放在下面，哪些我要服务质量高，我给他加一钱放在上面啊，是这样的一个事情。
那举个例子啊，比如说这个我们说呃，AI和agent应用，那这里的话呢，呃，啊，这个这个这个非常直接啊，
比如说我们说假设有这个100万到200万的注册用户啊，传统的话呢，我们可能把这个用户所有数据全部放到这个数据库上面，
最上面就是三块的这个成本啊，那现在呢，就有很大的变化，我们可以把这个100万、200万的全量注册用户呢，
全部放到对象存储上去服务，然后我只把我的日活啊，比如说3%到15%的用户呢，放到上面，花三块钱的这个成本去支持，然后呢，
可能周活或者月活呢，放到中间remote缓存这一层啊，当然我们这个图看起来是静态的，实际上它是动态的，
就是说如果是用户新上来，最近活跃用户呢，会从这个最底下这层呢，会放到上面啊，那如果说加上一些业务层面的一些信息进来的话呢，
其实甚至有可能做到说，我们的整体成本呢，接近对象存储，但是所有的用户服务质量是接近最上面的这个数据库啊，
那举个例子，比如说呃，我们说有一个前一阵子不怎么活跃用户，他已经落到了这个最底下最冷的这一层，
那他比如说就是打开应用了啊，打开这个APP了，或者是登录了，那在业务侧呢，给到infra一个信息啊，
说你帮我把这个用户的数据呢，从这个下面第三层加载到上面第一层，那这个过程呢，其实呃，是秒级的，很快啊，所以呢，
当用户真的说打开这个应用开始去，他的任务涉及到数据查询的时候呢，绝大多数情况他的数据已经是在最上面最热这一层了啊，所以这样一个架构呢，
呃，就特别是加上一些我们的业务侧的一些非常容易拿到的一些信息，
打到系统侧啊，就能达到，基本能达到，说我们的成本很接近对象存储，然后呢，我的服务质量呢，
而且是全部是用户的服务质量都很接近这个上面的这个这个本地的热的这个数据库，这样的一个级别的服务，那当然了，
就是除了说我们的面向这个线上服务以外呢，这个线下的挖掘啊，也非常类似啊，这种的话呢，
更多的是说我们在不管是从外部数据源或者自己的服务积累了非常多数据啊，典型的场景呢，就是我们要去找哪些，不管是agent trace也好，
或者是一些数据本身啊，就就我的这个模型或者agent呢，其实做的还不够好，我把这些挑出来之后呢，
要去加到我的这个harness的部分，或者是post-training的部分啊，那以往的话呢，
我们可能要全量的去起一些spark或者red job啊，或者是我们说真的成本很高的话，能接受的话，
就是都放到一个数据库里面，那现在呢，就结合刚才那个架构里面呢，就是我们确实所有的这些数据是放到一个对象存储的啊，
但是任何一个时间我们要去对这些数据访问的时候呢，它的这个数据，当然我们不是全量数据，
因为这个里面有很多我们说数据分片和这些加载技术的优化啊，只有一一部分我们说这次查询一定涉及的数据，
它会加载到上面来，然后随着任务结束或者请求结束之后呢，又回到这个上层是零负载，OK，所以整体来说呢，不管是我们啊，
其实AI的话呢，整体我们接触的用户最多的是三大类负载啊，就是这个图里面中间的这一层啊，
就是实时的这个retrieval啊，或者是这个这个real time的这个search啊，
典型的比如说我们就是一些memory啊，或者是IP的这种版权，比如我们生成了一个短句，
我要看看有没有版权的一些侵权问题啊，或者是我要去做一些多模态召回，然后保证我的，比如我是做多级的这种转短句或者其他内容，
保持它的一致性啊，或者是我线上的提供这个用户的搜索，或者是推荐服务啊，这部分呢，
就是实时的这个召回，然后还有一部分呢，是这个interactive discovery，就是这个我们刚才说的，
我可能要去观察我的后台数据，看哪些数据呢，
能够帮助我进一步提升我agent或者模型能力，还有一些呢，就是像一些批量分析任务，呃，比如说像这个我们说的，
我要去采这个这个后训练的一些数据的这个这个多样性，解决多样性的问题，或者是聚类，找一些这个分布中的长尾的这种离群点啊等等，
这样一些问题啊，整体上来说呢，除了刚才我们说的呃，
lakebase能够帮助大家去支撑指数级增长啊，然后提供这个容量和成本的这样一个比较好的方案以外呢，
其实更多的一点是呃，因为我们整个架构是数据都统一的放到这个这个这个呃，最底层，然后上面是计算嘛，
所以它能够很快的去打通我们这样的整个的一个迭代闭环啊，也就是说能够让我们的数据基础设施呢，
提高我们的数据的这种迭代的这个飞轮的效率啊，刚才这个图呢，可能比较复杂，这个就是一个简化的一个形态啊，底下呢，
我们整个的一个呃，业务的数据呢，做统一的积累，然后上面的业务呢，
就是刚才说的这个三大类负载啊，然后整体上的能够去很好的对抗这个规模和成本的这样一个问题啊，
那当然我们也有一些走到特别靠前的用户，呃，会问说那lakebase架构按照这个模式，比如说27年，
我们就看到千大千亿万亿的应用，后面可能更高，是不是够用，那接下来呃，
这个我们说lakebase架构再往后要10倍百倍的空间从哪里要啊，那接下来我们现在看到的一个点，很关键一个点呢，
就是说呃，整个的数据基础设施基础设施，特别是找数据这个环节呢，呃，就有点像这个大模型的，我们说那个那个那个cache一样，
就是我已经查过算过的东西，能不能不要再重新算了啊，这个是有非常多的机会的啊，比如说我们说查这个，等于说这个呃，基础设施系统呢，
要去了解到更多业务侧面，说你去不管是这个多次查询还是多轮查询啊，我希望说能够更快的知道说你可能多轮查询找了好几个地方，
我能更快的告诉你说，其实你的多轮的最后那个地点，那个要查到那个位置呢，我直接给你啊，去避免这个多轮查询，
或者是呃，因为我们不管是比如说写代码也好，这个这个一些日常的任务也好，绝大多数情况呢，
其实大家的查询它是有这种共性的啊，就是把这些共性呢，再去压到这个基础设施里面啊，就是有共性的部分呢，
我们去节省这些呃，或者是移除尽可能移除这些这个重复的查询啊，这里呢，呃，当然到下个阶段，
我们觉得还会至少有一到两个数量级的这个提升空间，对啊，呃，谢谢，这个是我们的这个公众号和这个社区交流群，
如果大家关注我们呃，包括这个AI infra基础设施，或者是lakebase进展的话呢，
就希望大家能够关注我们的这个这个这个交流的渠道啊，谢谢各位。
好的，谢谢仁通，thanks仁通，
