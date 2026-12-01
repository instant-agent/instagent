# Manus 的 AI 原生工作方式：一个 Monorepo，任务全公开
# AI-Native Work at Manus: One Monorepo, Open Tasks

讲者 Speaker：Fan Bin
时间 Time：2026-11-05 15:06–15:35（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

下面有请来自 Manus 的范斌。
好的。
Uh, hello 大家好，我是范斌。
呃，网名是青年李大猫。
呃，我在Manus主要做agent harness的研发工作。
呃，感谢主办方邀请。
呃，很高兴来到这里为大家分享一些呃Manus团队内部对于AI呃native工作方式的探索和思考。
呃，前几天我们的一位联合创始人涛哥在他的公众号上也写了一篇文章。
呃，讲我们AI native呃组织实践。
呃，在座应该有朋友已经读过了。
呃，没读过也没关系，我会提到他讲的一些内容，也会分享一些我自己啊比较个人的心得。
涛哥的文章一开头就提到了这样一个场景。
他说他非常的呃震撼。
呃，这是一个现在在Manus办公室里很常见的呃呃情况，就是产品提了一个需求，
然后呃研发同学把这个需求原文一一字不动的转发给了他的AI。
可能是Manus可能是Codex，然后AI就会端到端的把这个需求给做完。
而且这个工程师同时可能接了十几二十个这样的需求。
呃，但其实在AI native化的早期，我们要做到端到端的呃需求研发是相对比较困难的。
呃，我们梳理了其中的难点。
呃，发现组织内的上下文其实是分散在不同的个人代码仓库，还有内部系统中的。
呃，当我们要让AI干活的时候，还是得有人先去收集这些上下文。
呃，比如一个功能迭代过几次，
它横跨了哪几个仓库，呃，开发完怎么测试，上线的时候是先上哪个服务，还是后上哪个服务。
呃，如果你把一个需求交给一个同事，他中间卡住了怎么办。
呃，他最后做出的方案跟你想的完全不一样又怎么办。
呃，这些上下文的缺失，还有过程中的摩擦，还是在拖累每一个人的效率，导致整个组织的效率依然是上不去的。
呃，这里时间有限，呃，没办法跟大家详细的分享我们的尝试和摸索。我们可以直接上答案。
我们把上下文工具，还有任务全都放到了所有人都看得到的地方。
呃，这里其实主要就是两个事情，一个是Manus mono repo，呃，
它里面包含了公司所有的代码仓库、知识库、内部工具。
我们一般内部就都叫它mono。
第二个事情是任务权公开化，就是呃，
公司里的每一个人都可以看到其他人的agent的任务是什么。你也可以直接加进去进行协作。
呃，那我们先来看看mono里面具体有什么吧。
这里其实整合了开发Manus系统所需要的所有的东西。
呃，所有的东西指的是什么？
呃，举个最简单的例子，有一个新同事入职，他只需要让Manus帮他配好这个mono repo，他就可以直接上手开发。
不管他是做前端、后端，还是移动端，亦或者他是产品还是设计。
除了开发组件以外呢，这里还集成了debug、查日志、数据分析等等的工具。
所以现在经常是一个产品同学觉得线上哪里有问题，他会自己先去mono里面做查询和分析。
如果确认真的是一个bug，简单的bug，他可能就自己修了。
如果是非常复杂的bug，他再转交给研发，而且他转交的东西里面有bug的分析，可能的原因，甚至还有解决方案。
呃，除了代码仓库以外呢，打通Slack和Notion对于我们来说也是很重要的一环。
因为我们的产品决策讨论，我们的用户反馈都集中在Slack的各个呃频道里面。
而我们的需求文档，我们的bug呃任务追踪都在Notion里面。
那你配置mono的时候，它就会帮你配好这两个连接器。
呃，这样就实现了一开始的那个场景。
呃，一个产品的同学在Slack里面提了一个需求，
呃，研发同学直接把这个Slack链接发给Manus，Manus用Slack连接器先去读了你们的会话，
然后去Notion里面搜索可能存在的产品文档，然后又去读了当前最新的代码。
他充分了解需求之后，就可以直接开始开发。
而且他做到可以上测试环境之后，
它还会再去那个Slack频道下面@那个产品同学，啊，你现在可以测试了。
如果有哪里不对，你告诉我。那么这么几次来回之后，这个功能就可以直接上线了。
呃，哦，sorry，呃，这个，哎，怎么上一页啊。
哦，呃。
哎，好像缺了一页。
呃，
哦，没没没事没事。
呃，呃，另外一个东西就是一个全链路的otel日志追踪系统。
呃，这个东西则是加速AI debug的一个关键。
呃，因为AI可以用同一个trace ID，
呃，一路查到底。
它最后可以直接定位到，呃，这个bug是由哪个仓库哪个代码是谁在哪一次改动引起的。
呃，这个过程通常可以在20分钟内完成。
对于那些比较紧急的线上故障，呃，我们还可以开启极速模式，
它可以在5分钟之内完成故障的定位和修复方法的建议。
呃，这一页在涛哥的文章里也提到过，就是有了mono以后，我们很快就享受到了mono的好处，
因为产品同学和设计师同学也开始积极的参与研发的工作。
大家可以看到这里有一位最积极的产品同学，合了160多个PR。
其实以前，呃，我们会有很多的体验优化和UI优化的小需求，积压在研发管道上，因为各种各样的原因无法被推进。
呃，但现在产品同学和设计师同学可以自己研发自己体验，然后自己上线。
这里有一个典型的例子就是，呃，一位产品同学要做一个语音输入的优化功能，
于是他让Manus给他做了一个prototype，测试了市面上十几款主流的语音模型，确定好了最适合的那个以后，
它又让Manus基于我们的前端代码仓库写了一个动态的交互展示视频。
然后他把这个视频发到了我们的产品讨论群里，大家看完之后立马就get到了这个功能，好用在哪里，
为什么要做这样的优化。
这个功能后来很快就上线了，而且我每天都会用，因为我比较喜欢用语音功能。
那这里衍生出一个问题就是，呃，code review的问题。
呃，大家一开始可能会觉得产品同学自己提代码会不会有问题，但其实后来我们发现，呃，
如果他们用的coding agent已经是旗舰模型，我们的code review系统也是旗舰模型，
再加上mono里面有很多的架构设计、研发的准则，其实他们提上的代码质量是完全OK的。
而且我们还建立了领域负责人的审核机制，
像是支付系统，呃，付费模块，或者是核心的prompt，呃，都必须由对应的负责人呃，同意之后这个PR才可以合。
呃，我们实践下来，目前，呃，没有发生过在线上因为代码质量而导致的事故。
呃，那为了让公司更多人来参与这个AI native研发呢，我们做了，呃，组织架构和技术架构的双重升级。
在技术架构上，我们把Manus完全变成了插件化的系统，呃，由一个精简的内核加周围的外围的这些功能模块，呃，
架构这个插件化对于架构升级是，呃，一个硬仗，但我们，我们花了相当长的时间和精力，但好处也非常明显，因为内核通常是精简的，
不变的，而外围的这些插件，它的功能是非常内聚的。
这样AI在开发的时候，它可以更少的去做跨仓库的工作。
呃，一方面提高了AI写代码的效率，另一方面也降低了整体系统的风险，
不会由于一个单点的功能故障而导致整个系统都出问题。
而在组织架构上，我们采取，呃，扁平化的原则，呃，
按照事情去分人，而不是按照人去分事情。
通常一个人或者两三个人的，呃，小组就可以维护一整个大模块。
呃，大家会对自己负责的模块有非常强的这个责任感，而且其他人也会非常积极的给你这个模块提交代码。
呃，以至于有时候我会感觉自己在维护一个开源项目，呃，我记得有一个后端同学，他自己，呃，
在我不知道的情况下端到端的给Manus Studio做了一个远程电脑终端控制功能，因为他要操作自己家里的电脑来工作。
这个功能现在也在线上， 而且一直是他来负责维护和，呃，优化。
呃，那说完了mono，呃，再来看一下任务公开化。
这个是我们对于AI native写作的更进一步的探索。
起初它其实只是为了解决一个问题，就是我们不知道同事们是怎么用AI的。
呃，对于那些，呃，我们觉得他用AI方式有问题的同学，我们应该怎么去帮助他们。
但是这个系统做出来之后，我们发现它还有很多别的好处。
比如说，一个任务可以很多个人接力完成。
再比如说，你想知道一个事情的进展，你不用去问那个人，
你直接去看他的agent的任务，你就可以知道他现在到底，呃，是什么进展。
呃，比如这就是一个非常典型的，呃，接力任务。
我自己也帮同事接力过好几个，呃，需求。
就是很多时候你的，呃，任务只是卡在某一个关键的决策点上，可能是一个技术决策，也可能是一个产品决策。
那以前你就要去找那个能做决策的人，啊，跟他交代上下文，然后讨论完之后你又要把结论，
呃，发给AI。呃，来回折腾半天。
现在你可以直接把任务链接发给那个人，呃，
发给那个能去做决策的人，他就像自己的Manus任务一样，他看完上下文，他可以选择直接追问，啊，
也可以选择当场就把决策做了，然后agent就会又会自己继续跑。
呃，写作中间的这些摩擦相当于被抹除了。
呃，可以这样理解，呃，mono是解决了AI看不全上下文的问题，而任务公开化其实是解决人看不全上下文的问题。
呃，更进一步呢，我们还探索了数字分身，或者说数字员工吧，还有自动化接单系统。
呃，我们现在Slack里面其实活跃着很多的基于mono的数字分身。
比如有个agent的同事的，呃，分身就是每次，呃，服务发版之后，去检查一下服务的健康状态，
然后他还会提醒这次发版带上的那些功能，找到对应的负责人，然后@他们去线上去体验这个功能。
呃，他有一次比我们自己的监控系统更好，更早的发现了一个线上的故障。
呃，而自动化接单系统，这个灵感其实来源于Loop Engineering。
呃，我们搭了一个boat，这个boat每天都会自动去git hub里面看有哪些issue，然后自己去，呃，写代码，
自己去做测试，然后自己去提PR。
然后，呃，运行了一段时间，我们发现它提PR的速度，呃，远远大于我们合PR的速度。
呃，就是几天下来有几十个PR没人管，没人合。
呃，而且你并不知道这些PR优先级是什么。
呃，这个事情给我们的启发是，嗯，其实人在系统中的关键决策变得更重要。
因为如果没有人去定优先级的话，
呃，AI的自动化研发很可能，呃，只是在浪费token而已。
呃，最后呢，我，我想再简单分享一下，
呃，我们在过程中踩过的一些坑。
呃，时间有限，我觉得，呃，我也只能大概说一说。
第一条就是，嗯，
人的重要性会变得更高。
因为当AI足够强大之后，
瓶颈其实又回到了人的身上。
呃，我们会发现一个有产品sense的研发同学，他写出来的功能会更好用。
呃，一个懂一点代码的产品同学，他提交的PR可能是一遍就过的。
那这意味着我们可能需要更多复合型的人才。
呃，这和过去对于人才的需求其实是一个很大的区别。
那怎么去识别这些人才，怎么给他们分配适合的事情，呃，其实是相当有挑战的。我们也在不断的探索。
呃，第二个问题，呃，相信，呃，大家都有感触啊，就是，呃，就就就看不懂。
就AI刚给你一个决策，你刚做完，下一个又来了，然后它在说什么，就你看了如看。
呃，我，我觉得本质上是你的注意力消耗光了。
因为现在AI时代，token是一个可再生资源，而人的注意力变成了一个不可再生资源。
呃，所以我们的感受是，在适当的时候还是要放慢速度，呃，把关键的决策给做对。
呃，我个人的一些做法是，嗯，你不要去平均的分配你的注意力。
呃，
你，你想象你的注意力是一个，呃，用来投资出去的资产。
那它应该被投在那些价值更高、杠杆率更高的地方，而那些很常规的决策其实应该想办法把它们沉淀成skill，沉淀成，呃，
agent的memory，还是让AI去，呃，帮你去解决这些事情。
呃，第三个问题是贵的问题，或者说，呃，在AI上怎么花钱才值得的一个问题。
呃，我们有一位同事一个月花了10万美金的token，然后我们后来，呃，review这个事情，就发现，
嗯，其实对于很多复杂的需求来说，你不能完全让AI去做自动驾驶。
呃，所谓自动驾驶是什么意思？
就是，呃，你，你给AI一个事情，然后呢，呃，
让就让它一直做，一直做。
不管AI说什么，你都说，说得对，继续。
呃，我自己也自动就自动驾驶过一段时间。
呃，那现在我们的感觉是，呃，对于复杂的事情你还是要做好，
呃，方案设计。
呃，做好任务的拆分，做好阶段性的验证。
因为，呃，AI和人协作的过程中，
呃，该由人控制的质量还是要由人来控制，让AI做自己擅长的事情。
呃，我们的目标是做到质量上有保障，但工程上不返工。
因为你花出去的钱是可以再赚回来的，但你浪费掉的时间成本很可能，呃，是无价的。
呃，呃，好像还有一点时间。
呃，我可以，呃，分享一下我，我或者说一些同事是怎么用AI工作的吧。
呃，我们有一位，呃，agent研发同事，呃，他，他现在，呃，呃，工作方式可以说是赛博朋克。
呃，他自己有一个Manus的主任务，呃，那个任务每天会去Slack、Notion、邮件里面去找到需要他做的事情，
然后把它们分门别类，哪些是你现在就可以拍板的，哪些可能是要，呃，新建一个任务的，哪些是，呃，还需要别人的输入的，全部都给他罗列好。
然后他每天来公司，
第一件事情就是打开Manus，问一下说，我现在要干嘛。
然后Manus就会跟他说，哦，你现在有这几个事情要快速决策，这几个事情是不是要新建一个任务，呃，这几个事情在等着别人的输入。
呃，然后他，他同时可以做非常非常多的事情，就是他的并行化是我们整个公司里面最高的。
呃，我经常惊讶于，他都在这么饱和的情况下居然还能再接一个需求。
然后我自己，呃，也有一个用Manus工作的例子，就是，呃，前几天我发现我们的内部的权限系统特别乱。
因为这个系统已经存在很久了，呃，大家没有空去管它。
我就让Manus去梳理，说现在大家的角色都是什么样的，以及大家平时用怎么用这个内部系统呢？
是不是有些人他身上的角色其实他从来没有用过。
因为Mono里面对接了我们所有的内部系统，所以Manus很快它就梳理出了，
呃，哪些人的权限可以简化，哪些人，
呃，要保留。
然后我让他把那些能简化的权限挨个发Slack私信，
呃，去，去挨个问大家说，呃，你现在角色是这样的，但你平时只用这几个功能，
我给你简化行不行？
呃，你还有没有别的需求？
呃，然后我其实两天之后我，我就把这个结果回收了，然后他就Manus就帮我把这些角色的权限做了调整。
有一个很有意思的地方是，我这个私信是Manus发出去的，所以那个私信下面会带一个，呃，
from Manus。
我，我偷偷，我，我去看了一些那个同事的回信，
发现里面有30%也是Manus回复的。
就是现在大家就是这样一个，呃，很赛博朋克的一个，一个工作，工作的情况。
对，因为，因为我同时是会有很多的事情在并发，所以像这样的事情以前可能我还真得专门抽时间来做，但现在我就完全，呃，就是delegate给Manus，
因为它可以一步步做。
我只要偶尔去查看一下，或者说等它提醒我的，我要看的时候我就看一下就行了。
对，呃，好，今天的话分享大概就是这些内容。
呃，时间有限，有些内容只能就是提到一点。
呃，再次感谢主办方的邀请。
呃，我也希望可以抛砖引玉，如果让大家对于AI Native协作有了一些想法或者说想讨论的话，呃，非常欢迎大家跟我们交流。谢谢。
谢谢。
好的，谢谢Man
us的范斌。
谢谢来自 Manus 的范斌。
我们再休息五分钟，然后……
五分钟后回来。
我们再休息五分钟的时间，然后三点三十五分回来。谢谢。
好，我。
我可以买麦克风吗？
你能看到HDR效果吗？
呃，不行。
也许下次再进入下一个阶段。
我觉得麦克风已经开了。
还不是全屏显示。
应该是全屏显示。
我觉得这样可以。
嗯，可以。
可能是字体太小了。
好，好。
好的。
哦，就这样的是吧？
那就这样的。
现在是全屏了。
那就对的，应该对的。
那应该对的，上面都是对的。
好，好。没错。
好。
好，好。
然后它那个字就不那么，就是有点我估计。
他们在一些边框区都会有点，那这个。
一会儿讲，一会儿讲的。
你大吗？
你大吗？
啊。
不是，Mary，你就插这儿就行，插这儿就行。
还有一分钟。
没问题。
呃，大家好，然后我们还有一分钟开始，所以大家尽快入座。
呃，我们还有一分钟就开始。
好的，我们尽快入座，谢谢。
好，呃，我们开始吧。

## English

Uh, let's welcome uh Fanbin from Manus.
Okay.
Uh, hello, everyone. I’m Fan Bin.
My online handle is Young Li the Big Cat.
I mainly work on agent harness development at Manus.
Uh, thank you to the organizers for inviting me.
I’m delighted to be here to share some of the Manus team’s explorations and thoughts on AI-native ways of working.
A few days ago, one of our co-founders, Tao, also published an article on his WeChat account.
It was about how we’re putting AI-native ways of working into practice across the organization.
Some of you here have probably already read it.
If you haven’t read it, that’s fine. I’ll touch on some of his points and share a few personal takeaways of my own.
Tao opens his article with a scenario like this.
He said he was really struck by it.
This is something you see all the time in the Manus office now: the product team raises a request,
And then the engineer forwards the request to their AI, word for word, without changing a thing.
It might be Manus or Codex, and the AI handles the request from start to finish.
And that engineer might be handling ten or twenty requests like this at the same time.
But in the early stages of becoming AI-native, it was relatively difficult to have AI handle a development request from start to finish.
We identified the main challenges.
We found that the organization’s context was scattered across individuals, code repositories, and internal systems.
When we wanted AI to do the work, someone still had to gather all that context first.
For example, if a feature has gone through several iterations,
Which repositories does it span? How do you test it once development is done? And when you deploy it, which service goes first and which comes later?
If you hand a request to a colleague and they get stuck halfway through, what do you do?
And what if the solution they come up with is completely different from what you had in mind?
These gaps in context and the friction along the way were still slowing everyone down, so the organization as a whole couldn’t become more efficient.
We’re short on time, so I can’t walk you through all our experiments and what we learned. Let’s jump straight to the answer.
We put all the context, tools, and tasks in one place where everyone could see them.
There are really two main things here. One is the Manus monorepo, and…
It contains all the company’s code repositories, knowledge bases, and internal tools.
Internally, we usually just call it “mono.”
The second is making all tasks visible to everyone, so…
Everyone in the company can see what tasks other people’s agents are working on, and they can jump in and collaborate directly.
So, let’s take a look at what’s actually in mono.
It brings together everything we need to develop the Manus system.
What exactly do we mean by “everything”?
For example, when someone new joins the company, they can simply ask Manus to set up the mono repo for them, and they’re ready to start developing.
Whether they work on the frontend, backend, or mobile app—or in product or design.
Besides development components, it also includes tools for debugging, checking logs, data analysis, and more.
So now, when someone on the product team spots a potential issue in production, they often go into the mono repo to investigate and analyze it themselves first.
If they confirm it’s a bug, they might fix it themselves if it’s a simple one.
If it’s a particularly complex bug, they’ll pass it on to the engineering team, along with their analysis, possible causes, and even a proposed fix.
Beyond the code repository, integrating Slack and Notion is also an important part of this for us.
Because our product decisions and user feedback are all discussed across various Slack channels.
And our requirements documents, bug reports, and task tracking all live in Notion.
So when you set up Mono, it automatically configures both connectors for you.
That’s how we make the scenario I described at the beginning possible.
Say someone on the product team posts a feature request in Slack.
Then an engineer sends the Slack link straight to Manus, which uses the Slack connector to read the conversation first.
Then it searches Notion for any relevant product documents and reads the latest version of the code.
Once it fully understands the requirements, it can start developing right away.
And once it’s ready to deploy to the test environment,
It’ll also go back to that Slack channel and tag the product team member: “You can test it now.”
“If anything isn’t right, let me know.” After a few rounds of back-and-forth, the feature can go live.
Uh, oh, sorry—how do I go back to the previous slide?
Oh, uh.
Oh, looks like a slide is missing.
Uh...
Oh, no, no, it’s fine.
Uh, another thing is an end-to-end log tracing system built on OpenTelemetry.
This is key to speeding up AI debugging.
Because the AI can use the same trace ID,
Uh, to trace it all the way through.
Ultimately, it can pinpoint which repository and code the bug came from, who changed it, and which commit introduced it.
This process can usually be completed within 20 minutes.
For more urgent production incidents, we can also switch to fast-track mode,
It can identify the cause of the incident and suggest a fix within five minutes.
This was also mentioned in Tao’s article: once we had the monorepo, we quickly started seeing its benefits.
Because product managers and designers also started actively participating in development.
As you can see, one particularly active product manager merged more than 160 PRs.
In the past, a lot of small UX and UI improvements would pile up in the development pipeline and couldn’t move forward for one reason or another.
But now, product managers and designers can build these improvements themselves, try them out, and ship them.
A typical example is a product manager who wanted to improve the voice input feature.
So he asked Manus to build a prototype, tested more than a dozen popular speech models, and chose the one that worked best.
Then he asked Manus to use our frontend codebase to create a video demonstrating the interaction.
He then shared the video in our product discussion group, and everyone immediately understood what made the feature useful.
Why we needed to make this improvement.
The feature launched soon after, and I use it every day because I prefer voice input.
That raises a related question: what about code review?
At first, people might worry that having product managers submit code themselves could cause problems. But we later found that...
If they’re using a coding agent powered by a flagship model, and our code review system is also powered by a flagship model,
And with all the architectural guidelines and development standards built into our monorepo, the quality of the code they submit is actually perfectly fine.
We also put a review process in place where the person responsible for each domain signs off on the code.
For things like the payment system, paid features, or core prompts, the PR can only be merged after the person responsible for that area approves it.
In practice, we haven’t had any production incidents caused by code quality so far.
To get more people across the company involved in AI-native development, we upgraded both our organizational structure and our technical architecture.
On the technical side, we made Manus fully modular, with a lean core surrounded by plug-in feature modules.
Making the architecture modular was a major undertaking. We spent a lot of time and effort on it, but the benefits are clear: the core stays lean,
and relatively stable, while each of the surrounding plugins has a tightly focused purpose.
That way, when AI is developing features, it needs to do less work across repositories.
This makes AI more efficient at writing code while also reducing the risk to the system as a whole.
A failure in one feature won’t bring down the entire system.
On the organizational side, we adopted a flat structure.
We assign people to the work, rather than dividing the work among people.
Typically, one person—or a small team of two or three—can maintain an entire major module.
People take strong ownership of the modules they’re responsible for, while others are also eager to contribute code to those modules.
Sometimes it even feels like I’m maintaining an open-source project. I remember one backend engineer who...
Without me knowing, he built an end-to-end remote desktop control feature for Manus Studio because he needed to access his home computer for work.
That feature is still live, and he’s continued to maintain and improve it.
Having covered mono, let’s turn to making tasks public.
This is another step in our exploration of AI-native writing.
At first, it was simply meant to solve one problem: we didn’t know how our colleagues were using AI.
And how could we help colleagues whose approach to using AI we thought could be improved?
But after we built the system, we discovered it had many other benefits too.
For example, multiple people can take turns working on the same task.
Or if you want to check on something’s progress, you don’t have to ask the person working on it.
You can just check their agent’s task to see exactly how far along they are.
For example, this is a typical task that gets passed from one person to another.
I’ve also taken over several requests from colleagues myself.
Often, a task is stuck at just one key decision point—it might be a technical decision or a product decision.
In the past, you’d have to find the person who could make that decision, bring them up to speed, and then, after discussing it, take the conclusion back…
…send it to the AI. The whole back-and-forth would take ages.
Now you can just send that person a link to the task, and…
Send it to the decision-maker. They can treat it like one of their own Manus tasks: review the context and ask follow-up questions directly.
Or they can make the decision right then and there, and the agent will carry on with the task on its own.
That essentially removes all the friction along the way.
You could think of it this way: Mono solves the problem of AI not having the full context, while making tasks public solves the problem of people not having the full context.
Going a step further, we’ve also explored digital avatars—or digital employees, if you will—and an automated system for taking on tasks.
We actually have a lot of Mono-based digital avatars active in our Slack workspace right now.
For example, one colleague has an agent-based digital twin that checks the service’s health after every release.
It also identifies the features included in the release, finds their owners, and tags them to try those features in production.
Once, it caught a production incident before our own monitoring system did.
The idea for the automated task intake system actually came from Loop Engineering.
We built a bot that checks GitHub for issues every day and then writes the code to address them.
It runs the tests and opens a pull request on its own.
After it had been running for a while, we found it was opening PRs much faster than we could merge them.
Within just a few days, dozens of PRs were sitting there with no one reviewing or merging them.
And we didn’t even know how to prioritize those PRs.
What this taught us is that the key decisions people make within the system are becoming even more important.
Because if no one sets the priorities,
AI-driven development automation may just end up wasting tokens.
Finally, I’d like to briefly share one more thing.
some of the pitfalls we encountered along the way.
Time is limited, so I can only give a brief overview.
The first one is...
People will become even more important.
Because once AI becomes powerful enough,
the bottleneck shifts back to people.
We’ve found that developers with a good sense of the product build features that are easier to use.
A product manager who knows a bit of code might submit a PR that gets approved on the first try.
That means we may need more people with a mix of skills.
That’s actually a big shift from the kinds of talent we needed in the past.
So identifying these people and assigning them the right work is quite challenging. We’re still figuring it out.
The second challenge, I think, is something we’ve all experienced: you just can’t make sense of it.
AI gives you a decision to make, and as soon as you’ve acted on it, another one comes in. You read what it says, but it doesn’t really sink in.
I think, at its core, you’ve simply run out of mental bandwidth.
Because in the AI era, tokens are a renewable resource, but human attention is not.
So we’ve found that sometimes we need to slow down and make sure we get the key decisions right.
Personally, I try not to spread my attention evenly across everything.
Uh...
Think of your attention as an asset you can invest.
So you should invest it where it creates the most value and has the greatest leverage. For routine decisions, you should find ways to turn them into reusable skills, into, uh...
Let the agent’s memory—or AI more broadly—handle those things for you.
The third question is about cost—or rather, how to spend money on AI in a way that’s worth it.
One of our colleagues spent $100,000 on tokens in a month. When we later reviewed it, we found that...
For many complex tasks, you can’t just put AI on autopilot.
What do I mean by “autopilot”?
It’s when you give AI a task, and then, uh...
You just let it keep working on it and working on it.
Whatever the AI says, you just say, “That’s right. Keep going.”
I’ve gone on autopilot with AI myself for a while, too.
So what we’ve found is that, for complex tasks, you still need to do a good job of...
...planning out the approach.
Break the task down properly and check the results at each stage.
Because, uh, when people and AI work together,
People still need to oversee the quality of the work, while letting AI do what it does best.
Our goal is to ensure quality without having to redo the engineering work.
You can earn back the money you spend, but the time you waste may well be priceless.
Uh, it looks like we still have a little time.
I can share how I—and some of my colleagues—use AI in our work.
We have a colleague who develops AI agents, and his workflow these days is, well, pretty cyberpunk.
He has a main task running in Manus that checks Slack, Notion, and his email every day for things he needs to do.
Then it sorts everything into categories: what he can decide right away, what might need a new task, and what still needs input from others. It lays it all out for him.
Then, when he comes into the office each day,
the first thing he does is open Manus and ask, “What should I work on now?”
And Manus tells him, “Here are a few things you need to make quick decisions on, a few that may need new tasks, and a few that are waiting on input from other people.”
And he can work on a huge number of things at once. He has the highest level of parallelization of anyone in the company.
I’m often amazed that, even with so much on his plate, he can still take on another request.
I have an example of using Manus for my own work, too. A few days ago, I realized our internal permissions system was a mess.
The system had been around for a long time, and no one had had time to maintain it.
So I asked Manus to review everyone’s current roles and how they actually use the internal system day to day.
Are there any roles assigned to people that they’ve never actually used?
Because Manus is connected to all our internal systems, it quickly mapped everything out.
Whose permissions could be simplified, and whose…
…needed to be kept.
Then I asked it to send each person whose permissions could be simplified a Slack DM.
I had it ask them one by one: “These are your current permissions, but you only use these few features day to day…”
“Would it be okay if I simplified your permissions?”
“Is there anything else you need?”
Then, two days later, I collected the responses, and Manus helped me adjust those people’s permissions.
One interesting detail is that Manus sent those DMs, so each message had a, uh…
From Manus.
I, uh, snuck a look at some of my coworkers’ replies.
I found that about 30% of the replies were from Manus too.
That’s what work is like now for everyone—kind of cyberpunk.
Right, because I have a lot of things going on at once. In the past, I would’ve had to set aside time for something like this, but now I can just delegate it to Manus.
Because it can handle it step by step.
I just need to check in occasionally, or wait for it to notify me when there’s something I need to look at.
Right, well, that’s about all I wanted to share today.
Time is limited, so I could only touch on some of these topics briefly.
And thanks again to the organizers for inviting me.
I hope this has sparked some ideas. If you have thoughts about AI-native collaboration or would like to discuss it further, we’d love to hear from you. Thank you.
Thank you.
Okay, thank you, Man.
Fan Bin from Manus.
Thank you, uh, Fanbin from Manus.
And we're gonna take another five-minute break, and we'll
be back in five minutes.
Let’s take another five-minute break and come back at 3:35. Thank you.
Okay, I…
Can I purchase mics?
Can you see the HDR?
Uh, no.
Next time to the next stage, maybe.
I think it's on.
It's not a full, full screen.
It should be the full screen.
I think it's okay.
Yeah, it's okay.
It's maybe the font is small.
Okay, okay.
Okay.
Oh, so that’s how it works?
That’s it, then.
It's full screen.
Yes, that’s right. It should be.
That should be right. Everything above is correct.
Okay, okay. That's correct.
Okay.
Okay, okay.
And then the text isn’t quite as… I guess it’s a bit…
There are some dots around the edges, so this…
I’ll talk about it in a moment.
Are you big?
Are you big?
Ah.
No, Mary, just plug it in here. Right here.
One more minute.
It's fine.
Hi, everyone. We’ll be starting in one minute, so please take your seats.
呃， we are about to start in one minute.
Okay, let’s take our seats as soon as possible. Thank you.
Alright, uh, let's get started.

## 原文 Original

Uh, let's welcome uh Fanbin from Manus.
好的。
Uh, hello 大家好，我是范斌。
呃，网名是青年李大猫。
呃，我在Manus主要做agent harness的研发工作。
呃，感谢主办方邀请。
呃，很高兴来到这里为大家分享一些呃Manus团队内部对于AI呃native工作方式的探索和思考。
呃，前几天我们的一位联合创始人涛哥在他的公众号上也写了一篇文章。
呃，讲我们AI native呃组织实践。
呃，在座应该有朋友已经读过了。
呃，没读过也没关系，我会提到他讲的一些内容，也会分享一些我自己啊比较个人的心得。
涛哥的文章一开头就提到了这样一个场景。
他说他非常的呃震撼。
呃，这是一个现在在Manus办公室里很常见的呃呃情况，就是产品提了一个需求，
然后呃研发同学把这个需求原文一一字不动的转发给了他的AI。
可能是Manus可能是Codex，然后AI就会端到端的把这个需求给做完。
而且这个工程师同时可能接了十几二十个这样的需求。
呃，但其实在AI native化的早期，我们要做到端到端的呃需求研发是相对比较困难的。
呃，我们梳理了其中的难点。
呃，发现组织内的上下文其实是分散在不同的个人代码仓库，还有内部系统中的。
呃，当我们要让AI干活的时候，还是得有人先去收集这些上下文。
呃，比如一个功能迭代过几次，
它横跨了哪几个仓库，呃，开发完怎么测试，上线的时候是先上哪个服务，还是后上哪个服务。
呃，如果你把一个需求交给一个同事，他中间卡住了怎么办。
呃，他最后做出的方案跟你想的完全不一样又怎么办。
呃，这些上下文的缺失，还有过程中的摩擦，还是在拖累每一个人的效率，导致整个组织的效率依然是上不去的。
呃，这里时间有限，呃，没办法跟大家详细的分享我们的尝试和摸索。我们可以直接上答案。
我们把上下文工具，还有任务全都放到了所有人都看得到的地方。
呃，这里其实主要就是两个事情，一个是Manus mono repo，呃，
它里面包含了公司所有的代码仓库、知识库、内部工具。
我们一般内部就都叫它mono。
第二个事情是任务权公开化，就是呃，
公司里的每一个人都可以看到其他人的agent的任务是什么。你也可以直接加进去进行协作。
呃，那我们先来看看mono里面具体有什么吧。
这里其实整合了开发Manus系统所需要的所有的东西。
呃，所有的东西指的是什么？
呃，举个最简单的例子，有一个新同事入职，他只需要让Manus帮他配好这个mono repo，他就可以直接上手开发。
不管他是做前端、后端，还是移动端，亦或者他是产品还是设计。
除了开发组件以外呢，这里还集成了debug、查日志、数据分析等等的工具。
所以现在经常是一个产品同学觉得线上哪里有问题，他会自己先去mono里面做查询和分析。
如果确认真的是一个bug，简单的bug，他可能就自己修了。
如果是非常复杂的bug，他再转交给研发，而且他转交的东西里面有bug的分析，可能的原因，甚至还有解决方案。
呃，除了代码仓库以外呢，打通Slack和Notion对于我们来说也是很重要的一环。
因为我们的产品决策讨论，我们的用户反馈都集中在Slack的各个呃频道里面。
而我们的需求文档，我们的bug呃任务追踪都在Notion里面。
那你配置mono的时候，它就会帮你配好这两个连接器。
呃，这样就实现了一开始的那个场景。
呃，一个产品的同学在Slack里面提了一个需求，
呃，研发同学直接把这个Slack链接发给Manus，Manus用Slack连接器先去读了你们的会话，
然后去Notion里面搜索可能存在的产品文档，然后又去读了当前最新的代码。
他充分了解需求之后，就可以直接开始开发。
而且他做到可以上测试环境之后，
它还会再去那个Slack频道下面@那个产品同学，啊，你现在可以测试了。
如果有哪里不对，你告诉我。那么这么几次来回之后，这个功能就可以直接上线了。
呃，哦，sorry，呃，这个，哎，怎么上一页啊。
哦，呃。
哎，好像缺了一页。
呃，
哦，没没没事没事。
呃，呃，另外一个东西就是一个全链路的otel日志追踪系统。
呃，这个东西则是加速AI debug的一个关键。
呃，因为AI可以用同一个trace ID，
呃，一路查到底。
它最后可以直接定位到，呃，这个bug是由哪个仓库哪个代码是谁在哪一次改动引起的。
呃，这个过程通常可以在20分钟内完成。
对于那些比较紧急的线上故障，呃，我们还可以开启极速模式，
它可以在5分钟之内完成故障的定位和修复方法的建议。
呃，这一页在涛哥的文章里也提到过，就是有了mono以后，我们很快就享受到了mono的好处，
因为产品同学和设计师同学也开始积极的参与研发的工作。
大家可以看到这里有一位最积极的产品同学，合了160多个PR。
其实以前，呃，我们会有很多的体验优化和UI优化的小需求，积压在研发管道上，因为各种各样的原因无法被推进。
呃，但现在产品同学和设计师同学可以自己研发自己体验，然后自己上线。
这里有一个典型的例子就是，呃，一位产品同学要做一个语音输入的优化功能，
于是他让Manus给他做了一个prototype，测试了市面上十几款主流的语音模型，确定好了最适合的那个以后，
它又让Manus基于我们的前端代码仓库写了一个动态的交互展示视频。
然后他把这个视频发到了我们的产品讨论群里，大家看完之后立马就get到了这个功能，好用在哪里，
为什么要做这样的优化。
这个功能后来很快就上线了，而且我每天都会用，因为我比较喜欢用语音功能。
那这里衍生出一个问题就是，呃，code review的问题。
呃，大家一开始可能会觉得产品同学自己提代码会不会有问题，但其实后来我们发现，呃，
如果他们用的coding agent已经是旗舰模型，我们的code review系统也是旗舰模型，
再加上mono里面有很多的架构设计、研发的准则，其实他们提上的代码质量是完全OK的。
而且我们还建立了领域负责人的审核机制，
像是支付系统，呃，付费模块，或者是核心的prompt，呃，都必须由对应的负责人呃，同意之后这个PR才可以合。
呃，我们实践下来，目前，呃，没有发生过在线上因为代码质量而导致的事故。
呃，那为了让公司更多人来参与这个AI native研发呢，我们做了，呃，组织架构和技术架构的双重升级。
在技术架构上，我们把Manus完全变成了插件化的系统，呃，由一个精简的内核加周围的外围的这些功能模块，呃，
架构这个插件化对于架构升级是，呃，一个硬仗，但我们，我们花了相当长的时间和精力，但好处也非常明显，因为内核通常是精简的，
不变的，而外围的这些插件，它的功能是非常内聚的。
这样AI在开发的时候，它可以更少的去做跨仓库的工作。
呃，一方面提高了AI写代码的效率，另一方面也降低了整体系统的风险，
不会由于一个单点的功能故障而导致整个系统都出问题。
而在组织架构上，我们采取，呃，扁平化的原则，呃，
按照事情去分人，而不是按照人去分事情。
通常一个人或者两三个人的，呃，小组就可以维护一整个大模块。
呃，大家会对自己负责的模块有非常强的这个责任感，而且其他人也会非常积极的给你这个模块提交代码。
呃，以至于有时候我会感觉自己在维护一个开源项目，呃，我记得有一个后端同学，他自己，呃，
在我不知道的情况下端到端的给Manus Studio做了一个远程电脑终端控制功能，因为他要操作自己家里的电脑来工作。
这个功能现在也在线上， 而且一直是他来负责维护和，呃，优化。
呃，那说完了mono，呃，再来看一下任务公开化。
这个是我们对于AI native写作的更进一步的探索。
起初它其实只是为了解决一个问题，就是我们不知道同事们是怎么用AI的。
呃，对于那些，呃，我们觉得他用AI方式有问题的同学，我们应该怎么去帮助他们。
但是这个系统做出来之后，我们发现它还有很多别的好处。
比如说，一个任务可以很多个人接力完成。
再比如说，你想知道一个事情的进展，你不用去问那个人，
你直接去看他的agent的任务，你就可以知道他现在到底，呃，是什么进展。
呃，比如这就是一个非常典型的，呃，接力任务。
我自己也帮同事接力过好几个，呃，需求。
就是很多时候你的，呃，任务只是卡在某一个关键的决策点上，可能是一个技术决策，也可能是一个产品决策。
那以前你就要去找那个能做决策的人，啊，跟他交代上下文，然后讨论完之后你又要把结论，
呃，发给AI。呃，来回折腾半天。
现在你可以直接把任务链接发给那个人，呃，
发给那个能去做决策的人，他就像自己的Manus任务一样，他看完上下文，他可以选择直接追问，啊，
也可以选择当场就把决策做了，然后agent就会又会自己继续跑。
呃，写作中间的这些摩擦相当于被抹除了。
呃，可以这样理解，呃，mono是解决了AI看不全上下文的问题，而任务公开化其实是解决人看不全上下文的问题。
呃，更进一步呢，我们还探索了数字分身，或者说数字员工吧，还有自动化接单系统。
呃，我们现在Slack里面其实活跃着很多的基于mono的数字分身。
比如有个agent的同事的，呃，分身就是每次，呃，服务发版之后，去检查一下服务的健康状态，
然后他还会提醒这次发版带上的那些功能，找到对应的负责人，然后@他们去线上去体验这个功能。
呃，他有一次比我们自己的监控系统更好，更早的发现了一个线上的故障。
呃，而自动化接单系统，这个灵感其实来源于Loop Engineering。
呃，我们搭了一个boat，这个boat每天都会自动去git hub里面看有哪些issue，然后自己去，呃，写代码，
自己去做测试，然后自己去提PR。
然后，呃，运行了一段时间，我们发现它提PR的速度，呃，远远大于我们合PR的速度。
呃，就是几天下来有几十个PR没人管，没人合。
呃，而且你并不知道这些PR优先级是什么。
呃，这个事情给我们的启发是，嗯，其实人在系统中的关键决策变得更重要。
因为如果没有人去定优先级的话，
呃，AI的自动化研发很可能，呃，只是在浪费token而已。
呃，最后呢，我，我想再简单分享一下，
呃，我们在过程中踩过的一些坑。
呃，时间有限，我觉得，呃，我也只能大概说一说。
第一条就是，嗯，
人的重要性会变得更高。
因为当AI足够强大之后，
瓶颈其实又回到了人的身上。
呃，我们会发现一个有产品sense的研发同学，他写出来的功能会更好用。
呃，一个懂一点代码的产品同学，他提交的PR可能是一遍就过的。
那这意味着我们可能需要更多复合型的人才。
呃，这和过去对于人才的需求其实是一个很大的区别。
那怎么去识别这些人才，怎么给他们分配适合的事情，呃，其实是相当有挑战的。我们也在不断的探索。
呃，第二个问题，呃，相信，呃，大家都有感触啊，就是，呃，就就就看不懂。
就AI刚给你一个决策，你刚做完，下一个又来了，然后它在说什么，就你看了如看。
呃，我，我觉得本质上是你的注意力消耗光了。
因为现在AI时代，token是一个可再生资源，而人的注意力变成了一个不可再生资源。
呃，所以我们的感受是，在适当的时候还是要放慢速度，呃，把关键的决策给做对。
呃，我个人的一些做法是，嗯，你不要去平均的分配你的注意力。
呃，
你，你想象你的注意力是一个，呃，用来投资出去的资产。
那它应该被投在那些价值更高、杠杆率更高的地方，而那些很常规的决策其实应该想办法把它们沉淀成skill，沉淀成，呃，
agent的memory，还是让AI去，呃，帮你去解决这些事情。
呃，第三个问题是贵的问题，或者说，呃，在AI上怎么花钱才值得的一个问题。
呃，我们有一位同事一个月花了10万美金的token，然后我们后来，呃，review这个事情，就发现，
嗯，其实对于很多复杂的需求来说，你不能完全让AI去做自动驾驶。
呃，所谓自动驾驶是什么意思？
就是，呃，你，你给AI一个事情，然后呢，呃，
让就让它一直做，一直做。
不管AI说什么，你都说，说得对，继续。
呃，我自己也自动就自动驾驶过一段时间。
呃，那现在我们的感觉是，呃，对于复杂的事情你还是要做好，
呃，方案设计。
呃，做好任务的拆分，做好阶段性的验证。
因为，呃，AI和人协作的过程中，
呃，该由人控制的质量还是要由人来控制，让AI做自己擅长的事情。
呃，我们的目标是做到质量上有保障，但工程上不返工。
因为你花出去的钱是可以再赚回来的，但你浪费掉的时间成本很可能，呃，是无价的。
呃，呃，好像还有一点时间。
呃，我可以，呃，分享一下我，我或者说一些同事是怎么用AI工作的吧。
呃，我们有一位，呃，agent研发同事，呃，他，他现在，呃，呃，工作方式可以说是赛博朋克。
呃，他自己有一个Manus的主任务，呃，那个任务每天会去Slack、Notion、邮件里面去找到需要他做的事情，
然后把它们分门别类，哪些是你现在就可以拍板的，哪些可能是要，呃，新建一个任务的，哪些是，呃，还需要别人的输入的，全部都给他罗列好。
然后他每天来公司，
第一件事情就是打开Manus，问一下说，我现在要干嘛。
然后Manus就会跟他说，哦，你现在有这几个事情要快速决策，这几个事情是不是要新建一个任务，呃，这几个事情在等着别人的输入。
呃，然后他，他同时可以做非常非常多的事情，就是他的并行化是我们整个公司里面最高的。
呃，我经常惊讶于，他都在这么饱和的情况下居然还能再接一个需求。
然后我自己，呃，也有一个用Manus工作的例子，就是，呃，前几天我发现我们的内部的权限系统特别乱。
因为这个系统已经存在很久了，呃，大家没有空去管它。
我就让Manus去梳理，说现在大家的角色都是什么样的，以及大家平时用怎么用这个内部系统呢？
是不是有些人他身上的角色其实他从来没有用过。
因为Mono里面对接了我们所有的内部系统，所以Manus很快它就梳理出了，
呃，哪些人的权限可以简化，哪些人，
呃，要保留。
然后我让他把那些能简化的权限挨个发Slack私信，
呃，去，去挨个问大家说，呃，你现在角色是这样的，但你平时只用这几个功能，
我给你简化行不行？
呃，你还有没有别的需求？
呃，然后我其实两天之后我，我就把这个结果回收了，然后他就Manus就帮我把这些角色的权限做了调整。
有一个很有意思的地方是，我这个私信是Manus发出去的，所以那个私信下面会带一个，呃，
from Manus。
我，我偷偷，我，我去看了一些那个同事的回信，
发现里面有30%也是Manus回复的。
就是现在大家就是这样一个，呃，很赛博朋克的一个，一个工作，工作的情况。
对，因为，因为我同时是会有很多的事情在并发，所以像这样的事情以前可能我还真得专门抽时间来做，但现在我就完全，呃，就是delegate给Manus，
因为它可以一步步做。
我只要偶尔去查看一下，或者说等它提醒我的，我要看的时候我就看一下就行了。
对，呃，好，今天的话分享大概就是这些内容。
呃，时间有限，有些内容只能就是提到一点。
呃，再次感谢主办方的邀请。
呃，我也希望可以抛砖引玉，如果让大家对于AI Native协作有了一些想法或者说想讨论的话，呃，非常欢迎大家跟我们交流。谢谢。
谢谢。
好的，谢谢Man
us的范斌。
Thank you, uh, Fanbin from Manus.
And we're gonna take another five-minute break, and we'll
be back in five minutes.
我们再休息五分钟的时间，然后三点三十五分回来。谢谢。
好，我。
Can I purchase mics?
Can you see the HDR?
Uh, no.
Next time to the next stage, maybe.
I think it's on.
It's not a full, full screen.
It should be the full screen.
I think it's okay.
Yeah, it's okay.
It's maybe the font is small.
Okay, okay.
Okay.
哦，就这样的是吧？
那就这样的。
It's full screen.
那就对的，应该对的。
那应该对的，上面都是对的。
Okay, okay. That's correct.
好。
Okay, okay.
然后它那个字就不那么，就是有点我估计。
他们在一些边框区都会有点，那这个。
一会儿讲，一会儿讲的。
你大吗？
你大吗？
啊。
不是，Mary，你就插这儿就行，插这儿就行。
还有一分钟。
It's fine.
呃，大家好，然后我们还有一分钟开始，所以大家尽快入座。
呃， we are about to start in one minute.
好的，我们尽快入座，谢谢。
Alright, uh, let's get started.
