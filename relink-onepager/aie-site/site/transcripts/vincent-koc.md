# 从Dark Factory到Lobsterville：持续运行的多人协作Agent的意图工程
# Dark Factory to Lobsterville: Intent Engineering for Persistent Multiplayer Agents

讲者 Speaker：Vincent Koc
时间 Time：2026-11-05 14:03–14:23（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

en for sharing 然后谢谢呃艾琳，然后呃下一位嘉宾呃我们欢迎呃Vincent from呃在Open Cloud Foundation，
呃
让我们欢迎来自开放云基金会的文森特。
谢谢。
大家好。
大家好。
大家好，Vincent，呃我是Vincent，呃Open Cloud Foundation。
我是开放云基金会的首席架构师文森特·科赫。
今天我要讲的是，我们如何从“黑灯工厂”走向我们所说的“龙虾城”。
呃，我之前在伦敦的 AIE 大会上做过一场演讲，讲的是工程师如何逐渐成为工厂管理者。
我们的角色正在发生变化：从开发者转变为运营“工厂”的人。
在 Open Claw，我们采用“黑灯工厂”的理念。这个概念在中国很常见：机器人制造机器人，或者生产用于组装自身的零部件。
而我们当时在开发 Open Claw：一边搭建支撑开发的框架，一边用这套框架继续完善它，并将整个流程扩展到极大的规模。
但当时我在演讲中说，最大的瓶颈在于我们所说的“品味”：工程师能否引导模型朝正确的方向推进，产出符合预期的结果。
但我觉得，从那以后大家逐渐意识到了这一点。现在，各种各样的智能体运行框架层出不穷：每家模型公司、每家科技公司都有自己的框架，所有人都在搭建框架。
每天早上醒来，我面对的都是这样的场景。早在运营“黑灯工厂”时，我就不断碰到各种限制：令牌被限流、内存或算力耗尽，或者 CI 持续集成出现瓶颈。问题从来不是我能让智能体跑多快。我起初并行运行 10 到 15 个智能体，后来增加到 60 个。昨天我看了一眼，自己的“工厂”里已经有 300 多个智能体在并行工作。我昨天大概提交了 1000 到 1500 个 PR，前一天接近 2000 个。顺便说一句，当时我人在中国，只是在酒店房间里用笔记本电脑工作，其中一半操作还是通过手机上的 Telegram 完成的。这仍然是在用框架构建框架。

但无论我们跑得多快，总会遇到某个瓶颈。在我这里，瓶颈已经不是能否自动合并 PR、能否让框架包办所有工作，而是**如何证明成果有效**：我们怎么知道它真的能运行、真的达到了预期？当然，我们可以写单元测试，有些情况也能由人来验证，但人工验证的吞吐量很低。我们的发布流程已经高度自动化，AI 就像一座工厂，但瓶颈始终存在。有时瓶颈甚至不在测试本身，而在测试容量：我的机器能同时验证多少个 PR，并将它们合入代码库？这里存在理论上的上限。Open Claw 是 GitHub 上迭代最快的开源代码库之一，我们很快就发现了这一点——能想到的各家公司、各家服务商的限流，我们几乎都碰过。

于是，我想合并一个 PR，智能体也已经完成了工作，但我们都在等验证结果。它们可能在写测试，也可能把功能放进 Telegram 或虚拟环境里，实际操作并确认它能运行。等待的时候，我会再启动一个智能体，但这有代价。我希望尽快合入改动，因为改动合入得越快，其他智能体就越早能用上它。我们是在用 Open Claw 构建 Open Claw，等于一边飞一边造飞机。飞机升级得越快，大家受益就越快；但这个过程会产生滚雪球效应，也会遇到瓶颈。

举个例子，Peter 大概在九月发过一条推文，展示了我们称为 Open Claw 2 的新版本。它是一个多人协作环境，具备完全开源的电脑操作能力、虚拟化等很多功能。我们想改进电脑操作功能，于是把《毁灭战士》放了进去，让智能体玩游戏，再让它反复优化自己的速度：每发现一个拖慢自己的环节，就设法加速。游戏运行和智能体操作得越快，它完成游戏的表现就越好。智能体已经了解这个游戏；如果它能获胜，又能进一步加速，延迟就会下降，能力也会提升。而这种延迟优化最终会改善产品，让 Open Claw 成为更快的框架，也让我们这些使用 Open Claw 构建 Open Claw 的工程师受益。

这里有两类工作。一类是**后台工作**：目标明确，我们检查结果、做出改进，再不断重复。这就是我们熟悉的传统循环式工程。另一类是**前台工作**：比如需要大量人工关注的功能开发。即使在这些工作中，我现在也越来越倾向于先问：能否在动手之前，就定义好什么算有效、期望的结果是什么？我的前台工程工作正朝这个方向转移，而后台工作则持续自动进行。如果你现在去看 Open Claw 仓库的 Git 提交记录，很可能此刻就有代码正在提交。我这里有笔记本，手机也带在身上；那些能够自动验证的具体修复和问题，后台流程会自行测试、验证并合并。

变化在于：过去我们做的是“循环式工程”。后来我开始谈“意图工程”——循环虽然有效，但产出不一定符合我的意图。于是问题变成：如何把我的意图、行为方式、理解和目标，注入框架或模型？比如我们有一个叫 Claw Sweeper 的系统，其中的审查智能体会检查每一个 PR 和议题，它也是开源的。顺便说一句，我们的整个基础设施都是开源的。意图工程会尝试主动检查、验证，并做合理性判断，但即便如此，功能发布后仍可能退化、出错。

所以我现在认为，我们正在从“意图工程”走向**“验证工程”**：能否把验证条件写成代码？能否告诉机器什么是理想结果，以及如何核实？我发现自己越来越多地在做这件事：教会机器判断自己的工作是否有效。一旦能够证明有效，我们就能更好地围绕这个结果持续迭代。换句话说，我从“工厂经理”变成了我所说的“验证工程师”，或者通俗点说，成了一个凭直觉设计评测的人。验证工程很大一部分就是评测，稍后我会展开讲。

我们的目标是先选定一座要攀登的山，再让登山的成本降下来。一旦我们能清楚地定义验证标准、奖励机制或任务目标，让智能体理解什么是成功，接下来的问题就是：怎样让它以最快、最低的成本达到目标。今天很多人都在讨论框架工程，也能看到大量相关实践。但我不想只停留在某个编程基准测试的分数上，而是想弄清它在实际工作中意味着什么。

拿《毁灭战士》的例子来说，真正要问的是：智能体能不能玩这个游戏？能不能越玩越快？再比如稍后我要讲的 CI/CD：为了让持续集成更便宜、更快，我们会关闭某些测试，采取一些更智能的做法。但代价是跳过了部分检查，只能希望不会引入回归。因此关键问题是：我们有没有抓住那些回归问题？我们是在运用常识判断，觉得自己知道会发生什么……
我们现在能不能利用电脑操作能力等手段，让模型像真实用户一样进入产品、实际使用，并判断它到底能不能正常工作？
从而生成这类验证依据。
然后，它能否从这些验证结果中学习，把它们保存下来并加以理解，以便下次遇到类似情况时也能据此采取行动？
所以，这种经验不一定非得来自某一个特定的 PR；它可能在另一个 PR 中见过类似情况，并从中学到了东西。
所以，我们实际上是在改进这种反馈机制，尽量缩小故障发生与发现故障之间的时间差。
我们还希望建立一套机制，让模型能够持续迭代、逐步改进。
你可以称之为递归学习，也可以叫循环，怎么叫都行；但关键是，一旦智能体理解了这种奖励机制，
它就能理解我的意图，并通过可验证的方式判断任务是否完成、是否达到了预期结果。这样一来，我们就可以放手让这些智能体自主运行了。
当然，这还是有一些限制的，对吧？
其中有些任务可能是……
全新的任务，或者涉及我们尚不了解、模型也从未接触过的领域。
但如果是改善用户体验，或者提升产品在某些方面的速度，也许我们能很快取得一些成效。
比如，我们的持续集成（CI）系统就是一个例子。
以开支最高的一个月为例，光测试就花了我们约127万美元。
对有些人来说，这笔钱也许不算多；但对我们这样一个只有五六名工程师的非营利基金会来说，简直是天文数字。
当然，其中大部分费用都由赞助和补贴承担。
这些计算资源来自不同公司的赞助，我们对此非常感激。但免费的资金和算力终究不会一直持续，对吧？
但终究不能一直这样烧钱。
于是，这件事就交给了我。我担心的其实不是算力成本，而是智能体在写代码的过程中不断添加越来越多的测试。
这里很多人可能会说：“那就把测试删掉吧。”
可如果把测试删了，我们就没办法验证智能体到底有没有把活干好。
所以这条路行不通。
当然，我们可以删掉一部分测试，我们也确实这么做了。
这样确实让速度快了一些。
但我们究竟怎样才能真正提速呢？
因为在这里，
如果测试跑得太慢，就算运行成本很低，每次可能也要跑半小时，那我每提交一个 PR 都得等半小时。
这就开始拖慢整个工厂的运转了。
我想让这个工厂高效运转起来。
这里有个我接下来要讲的概念，叫“周期时间”，它来自智能体——抱歉，
不是智能体领域的，而是像 DORA 这样的工程指标，用来衡量工程团队的表现。
这些指标同样可以用来衡量智能体的表现。
智能体的周期时间，指的是从创建 PR 到合并 PR 所花的时间。
我们会持续跟踪这个指标。
所以我们希望这个时间不断缩短。智能体交付代码越快，我就能让更多智能体交付更多代码，形成复利效应。
如果工厂运转慢下来，它就无法自行修复。
所以慢到一定程度，这套系统就没法用了。
所以，降低 CI 成本只是其中一方面，我们还得提升速度。而这两件事通常很难兼顾。
左边展示的是 CI 作业的数量。
可以看到，经过这一系列调整，现在运行的 CI 作业确实少了，但单个作业的成本也在上升。
因为我们增加了系统复杂度，或者投入更多算力来提升速度。所以，降低成本和提升速度这两个目标并不对等，通常很难兼顾。
我们还面临一个问题：给自己增加更多工作，并不等于能得到更多验证。
情况实际上会变得更糟。
我们发现，随着我们发布的代码越来越多，
大约一个月前，提交量已经增长到超过 CI 的处理能力，开始成为我们真正的瓶颈。
回头看这些数据，我们发现整个流程开始有点放慢了。
所以，为了解决这个速度变慢的问题，我们采取的一项主要措施，就是彻底关闭了主分支上的 CI 检查。
现在的流程是：PR 上只会运行有限的检查，然后由智能体完成代码审查。
它还有一套智能机制，会判断多久审查一次，以及什么时候不需要审查。
然后，PR 一旦合并，主分支就不会再运行 CI 检查。
这类检查大约每 30 分钟到一小时运行一次；发布流程中还会进行更全面的测试。
不过，更有意思的部分我稍后再讲。
大家可以看到，左侧显示的运行总成本已经开始下降。
也就是说，原来跑 100 次 CI 要花一千多美元，现在我们已经把成本降到了两百多美元，效果不错。
再看右边，你会发现——算了，我还是接着往下讲。
可以看到 CI 运行所花的时间。
对，我们做了优化。图中那些耗时高峰，比如以前一个 PR 跑完 CI 检查要 20 到 30 分钟，现在已经不需要那么久了。
在最慢的时候，一个 PR 从提交到合并总共要一两个小时，因为我们还会运行其他代理，做安全检查之类的工作。所以，缩短这个时间对我们至关重要。
但同时，控制成本也至关重要。
那么，
真正的问题其实变成了如何验证：如果我们能用更系统的方法来理解这些验证依据，
理论上，我们就不用测试所有东西了，对吧？
我们就不必每次都把所有东西从头到尾测试一遍。
我们可以更有针对性地判断哪些部分受到了影响，只测试这些部分。
这个概念叫作自适应测试，也就是让测试根据被测环境的变化进行调整。
这跟单纯地……还是有些不同。
比如说，“看看改了哪些代码，只测试那些代码就行了。”
这项功能前几天才合并到我们的主代码库，还没有完全启用。
因为我的算力账单下周就要到了。
所以我还有几天时间解决这个问题，不然算力开销就要成问题了。
但本质上，我们是在利用分类器和基于树的分类器构建一个验证模型，根据改动了哪些代码、执行了哪些代码来判断……
我们能否比较准确地判断哪些部分有较高的回归风险，
然后只测试那部分组件？
这样一来，我们只需运行极少一部分测试，就能达到同样的故障检出率。
所以，这还是在那次大规模检查变更发生之前。
所以按我的理解，我希望能把我们的 CI 总成本降低约 90.5% 到 98%。
这样一来，我们也能在其他多个方面持续迭代优化。
另外，正如我刚才提到的，我们还需要弄清楚具体改动了什么，并在此基础上更智能地判断该测哪些部分。
这样就能大幅加快整个流程。
还有测试的执行顺序。
接下来，我想进一步谈谈刚才提到的持续迭代优化。
CI 就是其中一个例子。
但实际上，过去两三个月里，我们一直在与多家合作伙伴一起，默默构建一套自己的个人 AI 智能体评测基准。
这套基准叫 Shellbench，希望能在未来几天发布。
这话我一直都挂在嘴边。
它包含 135 项任务，其中一小部分会公开。
这样一来，我们就有办法衡量实际成效。
这些任务由人设计，涵盖报税，以及两个人对某个结果意见不一致时该如何处理等情境。
这些任务的要求没那么明确，而这种模糊性让我们能够测试智能体的运行框架、记忆和消息处理等能力。
这样一来，我们就能从整体上判断，产品究竟是在进步还是退步。
而且，我们可以在更短的时间内跑完这些测试，不用每天甚至每小时都做那些没什么价值的单元测试。
我们能不能跑一些真正有代表性的基准测试？
所以，我们看到现在很多公司都在开发自己的内部基准测试。
尽量少用合成数据；如果条件允许，多花些时间构建真实数据集。
但作为一个团队，我们会继续完善这套基准测试。
我们也会公开这套基准测试，涵盖编程智能体和个人用途的非编程智能体所采用的多种运行框架与模型组合。
我们聊了计算机操作，也聊了持续集成（CI）和用户体验（UX）方面的改进。
所以，我们可以通过这些方式改进现有的工作循环，提供更有效的反馈，并逐步把验证机制融入系统。
举个例子，看看接下来可能会有什么进展。这是我正在做的一些实验，截图是两三天前截的。
我们先用传统方式为代码库建立索引。
这是 OpenClaw 的代码库。
但我们实际上已经开始梳理验证环节，并找出持续集成（CI）引擎所用的一些组件中，哪些地方质量不稳定、容易出现回归问题。
所以，那些小模型，比如……
这些小模型能帮我们编写更好的测试，并优化哪些测试该运行、哪些不用运行。我们还可以回溯过去两三个月进行模拟，从中不断改进。
我们还可以把这些分析结果映射到代码库中。
所以，我现在正在做的一个实验是：能不能利用这些数据，让智能体回过头来清理代码库中那些粗糙、低质量的代码。
并修改其中的部分代码。
所以，等这套方案稳定下来并经过验证后，我们也会将其开源，回馈社区。
最后，我想再跟大家强调一下，
你要解决的是反复出现的痛点，而不只是某一次遇到的问题。
就我们而言，之前搭建的那套流程一开始运转得很好，但最终还是慢了下来。
那套流程也不再能达到我的预期。
那套流程无法复制出更多同样的流程，而这正是我们最大的痛点。
所以，你要把它改造成一套更高效的体系。
所以对我们来说，从“工厂”走向“Lobsterville”，本质上就是构建更深层次的智能体工程体系。
我们现在正逐步进入“证明工程”这一领域。
我们怎样才能让模型和智能体运行框架更清楚地认识到，它们的行为会对现实世界产生影响，而且这种影响在一定程度上是可以验证的？谢谢。
好的。
感谢各位的精彩分享。

## English

Thanks for sharing, and thank you, Irene. Next, please welcome Vincent from the Open Cloud Foundation.
Uh.
let's welcome Vincent from Open Cloud Foundation
Thank you.
Hi.
Everyone.
Hello, everyone. I’m Vincent from the Open Cloud Foundation.
I'm Vincent Koch from the Open Cloud Foundation Chief Architect.
I'm going to be talking about how we've gone from dark factory to lobsterville, what we call lobsterville.
呃 I was at AIE London and gave this talk about how engineers are essentially becoming factory managers.
Our roles are essentially changing from becoming developers to actually moving into the space of running factories.
At Open Claw we run the concept of a dark factory, uh a concept that's very familiar in China where robots are essentially building robots or building the parts to build themselves.
But here we were building Open Claw, we were building the the harness to build the harness, and scaling this up to enormous scale.
But at the time I was making this what did I say the bottleneck was very much around what we call taste you know the engineer having the ability to steer the the the model in the direction of what needs to happen and what needs to come out.
But I think since then people have kind of realized this and now we've seen many other versions of harnesses every model company has a harness every technology company has a harness everyone is building harnesses.
In my world every morning I wake up and this kind of concept was happening so even before when I was running the dark factory I'd either get rate limited on tokens I would run out of memory or I'll run out of compute or there'll be some bottleneck on CI the the the issue was never how fast the I could go at some point I went from running 10 to 15 agents to 60 I think last I checked yesterday I was running over 300 agents in parallel uh in my own personal sort of factory and I think yesterday I shipped one and a half thousand to 1,000 PRs and the day before I think I shipped close to 2,000 PRs and this is whilst I was in China by the way for for reference so uh working from a hotel room in a laptop half of those were from my phone on Telegram so again using the harness to build a harness but there's always some bottleneck right we can go as fast as we want but we're always going to be limited by something and in my world the the limitation wasn't around can we get the the PRs automatically merged can we get the harness to do all the work but actually the limitation was around proof how do we know that this thing is working or ideal yes we can write unit tests in some cases humans can verify it but that's very low and our release process is very much like heavily uh automated around AI being a factory but there's always going to be this bottleneck and in some cases that bottleneck isn't always around testing it's just like the capacity to actually test how many PRs can my machines all at once verify and land onto the code base at once there is like a theoretical limit to this and being one of the the fastest moving open source code bases on GitHub we realized this pretty quickly we we hit every single rate limit with every single company and provider you can possibly imagine so I'm still waiting for proof I'm trying to merge this PR my agents are working but they're waiting for proof they're waiting to validate this this thing actually works in in some ways they're writing a test or they're putting it into Telegram or into some virtual environment clicking and verifying it works I'm waiting so while I'm waiting I'm spinning up another agent but there's a cost to this right like I'm trying to land a change so the faster I can land these changes the faster the other agents can make use of these changes because the harness has been used to build the harness at the same time we're essentially building the plane whilst we're flying it so the quicker we can make the plane faster the better it's going to benefit everyone but there is a snowball there is a bottleneck to this so a good example of this is Peter tweeted this I think back in September um this is a new version of Open Claw we call version two uh it's a multiplayer environment and we have things like computer use fully open source um we have virtualization many cool features but we wanted to improve the computer use feature so what do we do we put doom inside of it we got the agent to play doom and then we sped that agent up in a loop every time it found something that made it slow make it faster if the game moves faster it's able to complete the game in a much better way because the agent is aware of this game already if it can win if it can scale it can move faster the latency goes down the agent's going to improve but that latency improvement that we're trying to drive is going to drive a better product outcome it's ultimately going to make Open Claw a faster harness which is going to make it better for us as engineers using Open Claw to build Open Claw to reap the benefits so we have these kind of two concepts we have background work where there's a clear attempt of something we're trying to do we check it we make an improvement and we continue doing this this is traditional like loop engineering as we know it but we also have this concept of foreground work so these might be features or things that you're working on that require a lot of human attention so even in these cases more and more I'm starting to get to a point that like how can I define the proof or the outcome before the the actual work happens so a lot of my engineering uh efforts in foreground work has shifted and the background work just happens to be happening right right now if you look on the Open Claw repository into the Git commits uh it's probably shipping code as we speak I've got a laptop down here and I've got my phone on me now and it's probably shipping code as we speak in terms of background work this particular fixes and issues that could be validated it's going to automatically test validate and merge but the the shift here has been like in the past we did what we known as like loop engineering I started speaking about this concept of intent engineering where the loops were good but it just didn't quite deliver what I wanted it didn't match my intent so the question became how do I inject my intent my behavior my understanding my outcomes into the harness or into the model and a lot of this is things like uh one of the systems we have Claw Sweeper has uh essentially our review agent that runs across every PR and issue which is also open source our entire infrastructure is open source by the way um the intent engineering part would go out and try to do things to try and validate and sense check but even then things would regress things would break after release things would go wrong and what I'm actually saying is we're moving from like this concept of intent engineering which I was speaking about and others have spoken about earlier on this year to concepts around proof engineering we're seeing things around how can we create uh proof uh as code how can we tell machines that this is an ideal outcome and it's verifiable and this concept of proof engineering is essentially what I've realized that I'm actually doing more of how can I teach the machine that what it's done is valid and if we can prove that validity then we can har we can we can start to loop on this much better so essentially I've gone from factory manager to to what I'm calling proof engineer or essentially like a vibe eval guy like a lot of the proof engineering work is around evals which I'm going to speak to in a minute so what we're trying to do here is choose a hill and we want to make the climbing to that hill cheaper because once we can define the proof or the reward or there's a mechanism for us to create the task or whatever that outcome is in a very clear manner that agents can understand the question then becomes how can I get the agent to get to that outcome as quickly as possible and make that as cheap and as fast as possible as well and I think a lot of you have been speaking about the harness engineering today we're seeing a lot of this sort of work in here but I want to go beyond just like let's look at sweep bench or code bench or whatever this benchmark is but actually understand like what this means in practice so uh take the doom example really is did did it was it able to play the game was it able to get faster um with the C CI/CD and stuff which I'm going to speak to in a little bit you know did we catch the regressions because what we're trying to do here is make the CI cheaper and faster by turning off certain tests and doing some smart stuff but we're doing it at the cost that we're hoping that it's not going to cause a regression we're skipping stuff we're using common sense we're like well I I know what's going.
Can we teach models now using computer use and other factors to actually go in and behave like a user, and use the product, and see if it actually works?
To kind of generate that proof.
And then can it learn from that proof, and cache that proof, and understand that so the next time it encounters something similar, it's able to act on it as well?
So it doesn't have to necessarily come from one particular PR; it might have seen something in another PR and sort of learned from that.
So essentially we're going from this sort of feedback where we want to sort of close the gap when it comes to failure,
and what we also want to be able to do is create this mechanism for hill climbing.
You can call it recursive learning, you can call it looping, you can call it whatever you want, but essentially once the agent can understand this reward mechanism,
it can understand my intent and it has a way of verifiably understanding if the task or the outcome that you wanted has happened, then we can just let these things run wild.
Obviously there is some limitation, right?
Some of these tasks might be.
Novel, or areas that we don't understand yet, or the models have not been exposed to.
But if it's something about, like, making the UX better, or making the product faster in some areas, maybe there's some, like, real quick gains that we can make.
So an example of this was our CI.
This is one month at the peak, we were spending about 1.27 million dollars US on just testing.
So for some of you this might be tiny, but for a team of, what, 5 or 6 engineers, as a foundation that is nonprofit, this is astronomical.
Obviously the majority of this is compensated and sponsored,
compute that we receive by various companies, which we're grateful for, but free money and free compute never lasts as long, right?
Eventually the lights have to go out.
So I was tasked with this concept, and my concern, and the reason was, like, not the cost of the compute, but actually more and more tests were being added by agents. As they were coding.
Many people here have gone, like, let's just delete the tests.
Well, if we delete the tests then we have no way of verifying the agents have actually done any work.
So that's not an option.
Well, we can get rid of some tests. We did that.
That made things faster.
But how can we actually speed things up?
Because here,
if the tests take too slow, yes, they're cheap, they might run for 30 minutes, but then I'm waiting 30 minutes on every single PR.
This starts to slow down the whole entire factory.
I want to make the move factory move fast.
And there is this concept which I'm going to talk about of cycle time, which comes from agentic—sorry,
not agentic, like engineering metrics like Dora, which is used for, like, measuring engineering performance.
And these can be applied to agents as well.
So agent cycle time looks at, you know, the first PR was opened to when the PR was merged,
we track this over time.
So we want to see that number go down, because if agents can ship code faster, it means I can ship more agents with more code, and that becomes a compounding effect.
If the factory slows down, the factory can't fix itself.
So there is this point where it becomes unusable.
So bringing the CI cost down was one component, but we also had to bring the speed up. And usually those two things don't go hand in hand.
So on the left we have the number of jobs of CIs.
And we see that, yes, we're now running less jobs because of all the changes we've done, but also at the same time the price of the jobs do go up at the same time,
because we're adding more complexity, or we're doing things like spending more compute to make things faster. So those two things are like asymmetrical, and they don't tend to go well together.
We also have this problem where if we create more work for ourselves, it doesn't equal more proof.
It actually becomes more worse.
And what we've noticed is that the more and more and more and more code we were shipping,
it actually reached a point, I believe, about a month or so ago, where the volume of commits actually eclipsed and started to become a real bottleneck for us.
And when we look at that, we started seeing that things started to kind of slow down a little bit.
So one of the main factors of slowing—fixing this—was actually we turned off CI checks on main entirely.
So what happens now is you have, like, a limited check that happens on a PR, the agent will go through the review process,
there's some smart smarts in there about how often it reviews and when it doesn't.
And then once that PR is merged, the main doesn't do a CI check.
That happens every, say, 30 minutes to an hour, and we have some more extensive testing that happens as part of our release process.
Now, the more interesting thing that I'm going to get to is a little bit later.
You see on the left-hand side, the total cost of the runs has started to go down.
So 100 CI runs was costing us about 1,000-something US dollars, and we've been able to get that down to 200-something dollars which is good.
And on the right-hand side you'll see—actually I'm going to keep going—
You can see the time taken for CI.
So yes, we've made the optimizations, it does the big spikes that we're seeing, like where it was taking 20 to 30 minutes to run a PR through CI checks, no longer takes that long.
The actual total time for a PR to get merged was something like an hour or two hours in the peak of it, because we've run other agents doing other security checks and things like that. So bringing the time down was, like, critical for us.
But also keeping it cheap was critical.
Now,
the real question actually became proof, because if we knew there was a more systematic way for us to understand the proof,
we wouldn't have to test everything in theory, right?
We wouldn't have to test entire everything every single time.
We can be a little bit smarter and actually understand what was affected and only test that part.
This concept is known as adaptive testing, where your tests are adapting to the environment that it's testing.
It's a little bit more different than just,
like, hey, see what code changed and let's just test that.
This was merged into our main codebase as of, like, the last few days, and hasn't been fully activated yet.
Because my compute bill is about to arrive next week.
So I've got a few more days to solve this problem before the compute becomes a problem.
But essentially what we're doing here is building a model of proof using classifiers and tree-based classifiers to essentially see based on the code that was changed and what was executed,
can we kind of have a good understanding of what's going to have a likelihood of regression,
and then just test that component?
And then by doing that, we're able to actually get the same hit rate of finding failures with just a very, very limited subset.
So this was before even this huge check changed and happened.
So my understanding, I'm hoping for, is something close to a 90.5 to 98 percent reduction in our total CI cost.
And that's going to enable us to continue to hill climb across a number of other factors as well.
So the other component to this as well is, like I mentioned, is, like, understanding what was changed and getting a little bit more smarter around this as well.
So that's going to drastically speed up what's going to happen.
But also the order in which we put the tests as well.
So going beyond this, I talked about hill climbing.
CI was one example.
But actually what we've been doing in the background and working on for the last two or three months with a number of partners is we've been building our own benchmark for personal AI agents.
And this is called Shellbench, and it's going to be released hopefully in the next few days.
I keep putting my words on that.
And it's 135 tasks and a small subset will be public.
And this was our way of ensuring that we had a way of measuring the proof.
And this was designed by humans and carried out a number of tasks, like tax returns or, like, what happens when two different people disagree on an outcome.
And these were a little bit more ambiguous and that level of ambiguity enabled us to test things like the harness, the memory, the messaging,
and then by doing so we could see at a grander scale were we getting worse or better as a product,
and we could run these tests maybe in a more shorter space of time rather than every day or every hour, you know, doing crappy unit tests that don't add any value.
Can we run like real benchmarks?
So one thing that we're seeing a lot of companies now doing is developing their own internal benchmarks.
Try to stay away from synthetics and try to spend time to build real datasets if you can,
but as a team we're going to continue to develop this.
And this benchmark will be made public and cover a range of harness and model combinations when it comes to coding agents and non-coding agents for, like, personal use.
So we talked about, like, computer use, we talked about CI, we talked about UX changes.
So these are some of the ways that we can take an existing loop and provide much better feedback and in which by doing so start to engineer the proof into the system.
An example of, like, what's to come, and these are some of my experiments that are working on, this is a screenshot from, like, two or three days ago,
where we take a traditional index of a codebase.
This is the Open Claw codebase.
But what we've done is essentially started to map out the proof components or the areas of slop of high regression around some of the stuff that we're using for our CI engine.
So the little models that are, like,
helping us create better tests and improve which tests run and don't run, we can actually learn from that over a simulation going back, say, the last two or three months.
And we can map this out into our codebase.
So one of the experiments I'm now running is, like, can this data be used to then drive agents to go back and essentially de-slop the codebase.
And change parts of it.
So again, once this is stable, and has been verified, we'll also become an open source contribution to the community as well.
So lastly, just to kind of iterate to people,
you want to turn recurring pain, not just a single pain that you have.
In our case, the factory that we'd built was working really well, but eventually that factory slowed down.
And the factory was no longer working to my expectations.
The factory couldn't build other factories, which was our biggest pain.
So you want to create that into a better machine.
So for us, going from the factory to Lobsterville was essentially kind of creating these, like, deeper levels of agentic engineering.
That we're now sort of going into sort of the space of proof engineering.
How do we get models and harnesses to better understand what they're doing is having a real-world impact. And is verifiable to some extent. Thank you.
All right.
Thank you all for the great sharing.

## 原文 Original

en for sharing 然后谢谢呃艾琳，然后呃下一位嘉宾呃我们欢迎呃Vincent from呃在Open Cloud Foundation，
呃
let's welcome Vincent from Open Cloud Foundation
谢谢。
Hi.
Everyone.
大家好，Vincent，呃我是Vincent，呃Open Cloud Foundation。
I'm Vincent Koch from the Open Cloud Foundation Chief Architect.
I'm going to be talking about how we've gone from dark factory to lobsterville, what we call lobsterville.
呃 I was at AIE London and gave this talk about how engineers are essentially becoming factory managers.
Our roles are essentially changing from becoming developers to actually moving into the space of running factories.
At Open Claw we run the concept of a dark factory, uh a concept that's very familiar in China where robots are essentially building robots or building the parts to build themselves.
But here we were building Open Claw, we were building the the harness to build the harness, and scaling this up to enormous scale.
But at the time I was making this what did I say the bottleneck was very much around what we call taste you know the engineer having the ability to steer the the the model in the direction of what needs to happen and what needs to come out.
But I think since then people have kind of realized this and now we've seen many other versions of harnesses every model company has a harness every technology company has a harness everyone is building harnesses.
In my world every morning I wake up and this kind of concept was happening so even before when I was running the dark factory I'd either get rate limited on tokens I would run out of memory or I'll run out of compute or there'll be some bottleneck on CI the the the issue was never how fast the I could go at some point I went from running 10 to 15 agents to 60 I think last I checked yesterday I was running over 300 agents in parallel uh in my own personal sort of factory and I think yesterday I shipped one and a half thousand to 1,000 PRs and the day before I think I shipped close to 2,000 PRs and this is whilst I was in China by the way for for reference so uh working from a hotel room in a laptop half of those were from my phone on Telegram so again using the harness to build a harness but there's always some bottleneck right we can go as fast as we want but we're always going to be limited by something and in my world the the limitation wasn't around can we get the the PRs automatically merged can we get the harness to do all the work but actually the limitation was around proof how do we know that this thing is working or ideal yes we can write unit tests in some cases humans can verify it but that's very low and our release process is very much like heavily uh automated around AI being a factory but there's always going to be this bottleneck and in some cases that bottleneck isn't always around testing it's just like the capacity to actually test how many PRs can my machines all at once verify and land onto the code base at once there is like a theoretical limit to this and being one of the the fastest moving open source code bases on GitHub we realized this pretty quickly we we hit every single rate limit with every single company and provider you can possibly imagine so I'm still waiting for proof I'm trying to merge this PR my agents are working but they're waiting for proof they're waiting to validate this this thing actually works in in some ways they're writing a test or they're putting it into Telegram or into some virtual environment clicking and verifying it works I'm waiting so while I'm waiting I'm spinning up another agent but there's a cost to this right like I'm trying to land a change so the faster I can land these changes the faster the other agents can make use of these changes because the harness has been used to build the harness at the same time we're essentially building the plane whilst we're flying it so the quicker we can make the plane faster the better it's going to benefit everyone but there is a snowball there is a bottleneck to this so a good example of this is Peter tweeted this I think back in September um this is a new version of Open Claw we call version two uh it's a multiplayer environment and we have things like computer use fully open source um we have virtualization many cool features but we wanted to improve the computer use feature so what do we do we put doom inside of it we got the agent to play doom and then we sped that agent up in a loop every time it found something that made it slow make it faster if the game moves faster it's able to complete the game in a much better way because the agent is aware of this game already if it can win if it can scale it can move faster the latency goes down the agent's going to improve but that latency improvement that we're trying to drive is going to drive a better product outcome it's ultimately going to make Open Claw a faster harness which is going to make it better for us as engineers using Open Claw to build Open Claw to reap the benefits so we have these kind of two concepts we have background work where there's a clear attempt of something we're trying to do we check it we make an improvement and we continue doing this this is traditional like loop engineering as we know it but we also have this concept of foreground work so these might be features or things that you're working on that require a lot of human attention so even in these cases more and more I'm starting to get to a point that like how can I define the proof or the outcome before the the actual work happens so a lot of my engineering uh efforts in foreground work has shifted and the background work just happens to be happening right right now if you look on the Open Claw repository into the Git commits uh it's probably shipping code as we speak I've got a laptop down here and I've got my phone on me now and it's probably shipping code as we speak in terms of background work this particular fixes and issues that could be validated it's going to automatically test validate and merge but the the shift here has been like in the past we did what we known as like loop engineering I started speaking about this concept of intent engineering where the loops were good but it just didn't quite deliver what I wanted it didn't match my intent so the question became how do I inject my intent my behavior my understanding my outcomes into the harness or into the model and a lot of this is things like uh one of the systems we have Claw Sweeper has uh essentially our review agent that runs across every PR and issue which is also open source our entire infrastructure is open source by the way um the intent engineering part would go out and try to do things to try and validate and sense check but even then things would regress things would break after release things would go wrong and what I'm actually saying is we're moving from like this concept of intent engineering which I was speaking about and others have spoken about earlier on this year to concepts around proof engineering we're seeing things around how can we create uh proof uh as code how can we tell machines that this is an ideal outcome and it's verifiable and this concept of proof engineering is essentially what I've realized that I'm actually doing more of how can I teach the machine that what it's done is valid and if we can prove that validity then we can har we can we can start to loop on this much better so essentially I've gone from factory manager to to what I'm calling proof engineer or essentially like a vibe eval guy like a lot of the proof engineering work is around evals which I'm going to speak to in a minute so what we're trying to do here is choose a hill and we want to make the climbing to that hill cheaper because once we can define the proof or the reward or there's a mechanism for us to create the task or whatever that outcome is in a very clear manner that agents can understand the question then becomes how can I get the agent to get to that outcome as quickly as possible and make that as cheap and as fast as possible as well and I think a lot of you have been speaking about the harness engineering today we're seeing a lot of this sort of work in here but I want to go beyond just like let's look at sweep bench or code bench or whatever this benchmark is but actually understand like what this means in practice so uh take the doom example really is did did it was it able to play the game was it able to get faster um with the C CI/CD and stuff which I'm going to speak to in a little bit you know did we catch the regressions because what we're trying to do here is make the CI cheaper and faster by turning off certain tests and doing some smart stuff but we're doing it at the cost that we're hoping that it's not going to cause a regression we're skipping stuff we're using common sense we're like well I I know what's going.
Can we teach models now using computer use and other factors to actually go in and behave like a user, and use the product, and see if it actually works?
To kind of generate that proof.
And then can it learn from that proof, and cache that proof, and understand that so the next time it encounters something similar, it's able to act on it as well?
So it doesn't have to necessarily come from one particular PR; it might have seen something in another PR and sort of learned from that.
So essentially we're going from this sort of feedback where we want to sort of close the gap when it comes to failure,
and what we also want to be able to do is create this mechanism for hill climbing.
You can call it recursive learning, you can call it looping, you can call it whatever you want, but essentially once the agent can understand this reward mechanism,
it can understand my intent and it has a way of verifiably understanding if the task or the outcome that you wanted has happened, then we can just let these things run wild.
Obviously there is some limitation, right?
Some of these tasks might be.
Novel, or areas that we don't understand yet, or the models have not been exposed to.
But if it's something about, like, making the UX better, or making the product faster in some areas, maybe there's some, like, real quick gains that we can make.
So an example of this was our CI.
This is one month at the peak, we were spending about 1.27 million dollars US on just testing.
So for some of you this might be tiny, but for a team of, what, 5 or 6 engineers, as a foundation that is nonprofit, this is astronomical.
Obviously the majority of this is compensated and sponsored,
compute that we receive by various companies, which we're grateful for, but free money and free compute never lasts as long, right?
Eventually the lights have to go out.
So I was tasked with this concept, and my concern, and the reason was, like, not the cost of the compute, but actually more and more tests were being added by agents. As they were coding.
Many people here have gone, like, let's just delete the tests.
Well, if we delete the tests then we have no way of verifying the agents have actually done any work.
So that's not an option.
Well, we can get rid of some tests. We did that.
That made things faster.
But how can we actually speed things up?
Because here,
if the tests take too slow, yes, they're cheap, they might run for 30 minutes, but then I'm waiting 30 minutes on every single PR.
This starts to slow down the whole entire factory.
I want to make the move factory move fast.
And there is this concept which I'm going to talk about of cycle time, which comes from agentic—sorry,
not agentic, like engineering metrics like Dora, which is used for, like, measuring engineering performance.
And these can be applied to agents as well.
So agent cycle time looks at, you know, the first PR was opened to when the PR was merged,
we track this over time.
So we want to see that number go down, because if agents can ship code faster, it means I can ship more agents with more code, and that becomes a compounding effect.
If the factory slows down, the factory can't fix itself.
So there is this point where it becomes unusable.
So bringing the CI cost down was one component, but we also had to bring the speed up. And usually those two things don't go hand in hand.
So on the left we have the number of jobs of CIs.
And we see that, yes, we're now running less jobs because of all the changes we've done, but also at the same time the price of the jobs do go up at the same time,
because we're adding more complexity, or we're doing things like spending more compute to make things faster. So those two things are like asymmetrical, and they don't tend to go well together.
We also have this problem where if we create more work for ourselves, it doesn't equal more proof.
It actually becomes more worse.
And what we've noticed is that the more and more and more and more code we were shipping,
it actually reached a point, I believe, about a month or so ago, where the volume of commits actually eclipsed and started to become a real bottleneck for us.
And when we look at that, we started seeing that things started to kind of slow down a little bit.
So one of the main factors of slowing—fixing this—was actually we turned off CI checks on main entirely.
So what happens now is you have, like, a limited check that happens on a PR, the agent will go through the review process,
there's some smart smarts in there about how often it reviews and when it doesn't.
And then once that PR is merged, the main doesn't do a CI check.
That happens every, say, 30 minutes to an hour, and we have some more extensive testing that happens as part of our release process.
Now, the more interesting thing that I'm going to get to is a little bit later.
You see on the left-hand side, the total cost of the runs has started to go down.
So 100 CI runs was costing us about 1,000-something US dollars, and we've been able to get that down to 200-something dollars which is good.
And on the right-hand side you'll see—actually I'm going to keep going—
You can see the time taken for CI.
So yes, we've made the optimizations, it does the big spikes that we're seeing, like where it was taking 20 to 30 minutes to run a PR through CI checks, no longer takes that long.
The actual total time for a PR to get merged was something like an hour or two hours in the peak of it, because we've run other agents doing other security checks and things like that. So bringing the time down was, like, critical for us.
But also keeping it cheap was critical.
Now,
the real question actually became proof, because if we knew there was a more systematic way for us to understand the proof,
we wouldn't have to test everything in theory, right?
We wouldn't have to test entire everything every single time.
We can be a little bit smarter and actually understand what was affected and only test that part.
This concept is known as adaptive testing, where your tests are adapting to the environment that it's testing.
It's a little bit more different than just,
like, hey, see what code changed and let's just test that.
This was merged into our main codebase as of, like, the last few days, and hasn't been fully activated yet.
Because my compute bill is about to arrive next week.
So I've got a few more days to solve this problem before the compute becomes a problem.
But essentially what we're doing here is building a model of proof using classifiers and tree-based classifiers to essentially see based on the code that was changed and what was executed,
can we kind of have a good understanding of what's going to have a likelihood of regression,
and then just test that component?
And then by doing that, we're able to actually get the same hit rate of finding failures with just a very, very limited subset.
So this was before even this huge check changed and happened.
So my understanding, I'm hoping for, is something close to a 90.5 to 98 percent reduction in our total CI cost.
And that's going to enable us to continue to hill climb across a number of other factors as well.
So the other component to this as well is, like I mentioned, is, like, understanding what was changed and getting a little bit more smarter around this as well.
So that's going to drastically speed up what's going to happen.
But also the order in which we put the tests as well.
So going beyond this, I talked about hill climbing.
CI was one example.
But actually what we've been doing in the background and working on for the last two or three months with a number of partners is we've been building our own benchmark for personal AI agents.
And this is called Shellbench, and it's going to be released hopefully in the next few days.
I keep putting my words on that.
And it's 135 tasks and a small subset will be public.
And this was our way of ensuring that we had a way of measuring the proof.
And this was designed by humans and carried out a number of tasks, like tax returns or, like, what happens when two different people disagree on an outcome.
And these were a little bit more ambiguous and that level of ambiguity enabled us to test things like the harness, the memory, the messaging,
and then by doing so we could see at a grander scale were we getting worse or better as a product,
and we could run these tests maybe in a more shorter space of time rather than every day or every hour, you know, doing crappy unit tests that don't add any value.
Can we run like real benchmarks?
So one thing that we're seeing a lot of companies now doing is developing their own internal benchmarks.
Try to stay away from synthetics and try to spend time to build real datasets if you can,
but as a team we're going to continue to develop this.
And this benchmark will be made public and cover a range of harness and model combinations when it comes to coding agents and non-coding agents for, like, personal use.
So we talked about, like, computer use, we talked about CI, we talked about UX changes.
So these are some of the ways that we can take an existing loop and provide much better feedback and in which by doing so start to engineer the proof into the system.
An example of, like, what's to come, and these are some of my experiments that are working on, this is a screenshot from, like, two or three days ago,
where we take a traditional index of a codebase.
This is the Open Claw codebase.
But what we've done is essentially started to map out the proof components or the areas of slop of high regression around some of the stuff that we're using for our CI engine.
So the little models that are, like,
helping us create better tests and improve which tests run and don't run, we can actually learn from that over a simulation going back, say, the last two or three months.
And we can map this out into our codebase.
So one of the experiments I'm now running is, like, can this data be used to then drive agents to go back and essentially de-slop the codebase.
And change parts of it.
So again, once this is stable, and has been verified, we'll also become an open source contribution to the community as well.
So lastly, just to kind of iterate to people,
you want to turn recurring pain, not just a single pain that you have.
In our case, the factory that we'd built was working really well, but eventually that factory slowed down.
And the factory was no longer working to my expectations.
The factory couldn't build other factories, which was our biggest pain.
So you want to create that into a better machine.
So for us, going from the factory to Lobsterville was essentially kind of creating these, like, deeper levels of agentic engineering.
That we're now sort of going into sort of the space of proof engineering.
How do we get models and harnesses to better understand what they're doing is having a real-world impact. And is verifiable to some extent. Thank you.
All right.
Thank you all for the great sharing.
