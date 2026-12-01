# 构建Agent：昨天、今天与明天
# Building Agents: Yesterday, Today, Tomorrow

讲者 Speaker：Clemens Rawert
时间 Time：2026-11-05 10:06–10:22（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=290151883

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

然后下一位， let's welcome
来自兰德菲尔德的克莱门斯。
由 ClickHouse 提供。
下一位，欢迎ClickHouse的Clemens。
大家大家掌声欢迎。
谢谢你把麦克风递给我。
好的，大家好。
很高兴来到这里。
看到现场座无虚席，后面都站满了人，真让人高兴。
我叫克莱门斯。
我是 Landfield 的联合创始人之一。
Landfield 最近被 ClickHouse 收购了。
这家实时数据库公司在今年年初收购了我们。
Landfield 是一个用于 AI 智能体评估和可观测性的开源平台。
简单来说，我们帮助开发者了解自己的智能体在做什么。
并帮助他们在生产环境中持续改进智能体。
这也正是我今天想讲的内容。
我想谈谈智能体架构。
智能体是如何构建的。
以及如何改进智能体。
以及这些方面在过去几年里是如何演变的。
以及我认为未来这方面会是什么样子。
好。
我想先强调一个核心观点：我们发现，智能体是通过不断迭代来改进的。
这与传统软件工程不太一样：在传统软件工程中，你会先写好验收标准，仔细设计测试，然后才开始构建应用。
但智能体的行为难以预测，你需要从它们的实际表现中学习。
业界和我们的许多用户逐渐形成了共识：采用这张幻灯片顶部展示的改进循环。
你可以在生产环境中运行智能体——也不一定非得在生产环境。总之，先让智能体运行起来。
你自己。
让内部用户使用，也让外部用户使用。
然后观察它在哪里出问题、在哪里失败。
然后深入查看数据，分析智能体的运行轨迹。
上线。
修复问题，编写测试。
如此反复迭代。
所以，基本上就是不断修复智能体上线后发现的问题。
举个我们自己的智能体的例子。
我们在 Landfield 有一个名叫 Halo 的智能体。
它是我们应用内的智能体，主要帮助开发者完成这个持续改进的循环。
它能帮你查看智能体的运行轨迹。
找出出现的问题。
简而言之，它能帮你更清楚地了解智能体有哪些地方需要改进。
我们查看用户使用它的运行轨迹时，发现了一个问题：工具调用频繁报错。
举个很简单的例子。
但我们的智能体在调用工具时，想按 `total_cost_sum` 排序，而工具预期的字段名却是 `sum_total_cost`。
举个非常简单的例子。
但要发现这类问题，唯一的办法就是开始查看运行轨迹。
然后修复应用中的问题。
然后重新部署到生产环境。
这里的关键是，构建智能体更像一门手艺，而不是一门精确的科学。
这不是一个严格的科学过程。
你在自己的电脑上操作。
就是说，你得亲自动手，不断迭代、不断发布。好了。
我们先来简单回顾一下。
过去是怎么构建智能体的？
三四年前，
我们最初其实只是直接调用模型。
你直接调用大语言模型。
然后我们开始把多个步骤串联起来。
也就是把一个模型的输出交给后续环节继续使用。
但这很快就遇到了上下文窗口的限制——当时的窗口还比较小。
毕竟在 2023、2024 年，早期模型的上下文窗口还比较小。
接着，RAG（检索增强生成）开始成为下一种架构。
所以，在调用大语言模型之前，我们会先检索你的文档，再把检索得到的内容片段……
放进大语言模型的上下文窗口，确保内容装得下。
然后以这种方式运行你的应用。
接下来是工具调用和循环。
这种架构如今依然很常见。
而且它其实很早就出现了。
但当时的模型其实还不够好。
也就是一种更灵活的架构：模型不断循环运行，并借助工具访问其他系统。
当时还不太实用。
后来，我们看到智能体工作流图开始出现。
所以，当时模型的能力还不够，我们就把问题拆解成工作流，用流程图把各个步骤串起来。
也就是把问题拆成更小的部分，让模型在当时的能力水平下能够逐一处理。
但问题是，这些工作流都得靠人工设计。
而这需要花不少时间。
而且，你得非常清楚智能体为了得出答案，可能需要走哪些路径。
然后。
我们基本上又回到了我刚才展示的那种架构，只是做得更好了。
随着模型在2025年不断进步，尤其是到了今年，也就是2026年。
如今我们看到越来越多的团队采用这种架构：让模型在循环中反复调用工具。
使用技能，并能在沙箱环境中运行代码。
还可以访问文件系统。
所以，这种架构从去年开始真正奏效，到今年就更成熟了。
而且，你还可以扩展这种架构。
你也可以让同一套架构运行子智能体。
这样一来，最上层就有一个负责统筹协调的智能体。
你可以把任务分配给不同的智能体并行处理。
然后再把各个智能体的工作成果汇总起来。
刚才我上场前的主题演讲，也展示了我们现在看到的这些技术，以及环境智能体。
所以，这些智能体会持续运行。
这些是由你周围发生的事情触发的。
还有电子邮件。
日程安排。
一个由外部发生的事件。
而且，现在这些智能体能够持续运行的时间，比过去长得多得多。
而且通常也能把工作交接给其他智能体。
对。
我想简单聊聊我们内部在用什么。
这或许可以作为一个当前可行的参考架构示例。
如前所述，Halo 是我们的智能体，用来为用户运行持续改进的闭环。
那么，Halo 智能体是什么样的呢？
它其实很像一个编程智能体，会循环运行。
它可以调用很多工具。
其中一个工具是配有文件系统和 Bash 的沙箱环境。
它还会加载一项技能。我们通过这项技能向它提供大量背景信息，说明 Landfield 如何运作，以及这个智能体可以执行哪些操作。
这个循环实际上是在我们的后端工作进程中运行的，这一点可能挺有意思。
而不是在沙箱里运行。
沙箱只是它可以使用的工具之一。
这也是我们通常建议大家采用的做法。
因为这样可以节省大量沙箱计算时间和成本。
只在真正需要时才使用沙箱。
并让智能体一开始在沙箱外运行。
所以，对于智能体架构来说，这并不是我们见过的唯一行之有效的设计。
但我们确实一再看到，用户和我们自己都在采用这种设计。
接下来就要谈到一个问题：这些智能体架构越来越复杂，我们该如何改进它们？
过去，尤其是在智能体架构还比较简单的时候，人们凭肉眼就能检查所有环节。
你可以查看运行轨迹。
它们通常都比较简短。
你可以通读它们，看看哪里出了问题。
修复你的应用程序。
如今，
但随着智能体变得越来越复杂，这就没那么容易了。
这些系统上的流量不断增加。
基本上，我们看到整个行业逐渐形成了一套改进智能体的闭环。
找出应用程序中的故障。
针对这些故障编写评估用例。
然后修改应用程序。
再用这些评估用例回测应用程序。
然后将应用程序部署到生产环境。
然后再从头开始，重复这一流程。
目前，这个流程主要由人工完成。
这意味着其中有很多环节需要人为判断。
你最关注应用程序中的哪些故障？
哪些故障需要转化为评估用例？
这些评估用例具体是什么样的？
什么时候发布这些评估用例？
所以你可以看到，这张图中所有橙色的部分，目前仍然由人工完成。
而目前，整个流程都是如此。
好消息是，这套流程确实有效。
我们也看到，它确实已成为行业内广泛采用的最佳实践。
但坏消息是，这套流程耗时又费钱。
因为它依赖的资源，恰恰是你的组织里最难扩充的：人力。
也就是负责开发智能体的工程师。
还有一个问题。
智能体的运行轨迹数量和数据用量也会大幅增加。
过去，面对左上角那种较简单的智能体架构，你通常能读完整条运行轨迹，弄清智能体的每一步操作。
但随着工具循环型智能体、子智能体等架构越来越普遍，你已经不可能再逐一读完智能体运行过程中发生的所有事情了。
而且，等系统正式上线后，很多人都知道，流量会猛增。
这意味着，已经没人能靠人工读完所有运行轨迹了。那么，面对这么大的流量，该怎么改进智能体呢？
好消息是，到这一步，改进流程中的很多工作已经可以交给智能体了。
智能体已经进步了很多——我是说编程智能体。
编程智能体现在更擅长帮你梳理和分析数据了。
找出失败案例。
针对提示词和评测提出改进建议。
还有数据集。
再用你设定的这些评测，对应用进行回测。
所以好消息是，你可以利用 AI，基本掌握自己的 AI 系统产生的所有数据。
重要的是，你要能把应用中的所有数据关联起来。
通过 MCP、API 或命令行工具，把应用的追踪数据接入编程智能体。
但这里有个问题。
一个。
智能体的上下文窗口通常容纳不了数百万条追踪记录。
所以，随着待分析的数据量激增，你不能把所有数据一股脑儿地塞给编程智能体。
你最多只能让编程智能体分析几十、几百，或几千条追踪记录，具体取决于每条记录的大小。
所以，你得先整理好数据。
这意味着，你基本上得先从手头的全部数据入手，再进行汇总。
然后把数据提炼成你真正关心、需要智能体查看和参考的内容。
而目前业界的做法，基本上就是渐进式地呈现信息。
只不过，这里说的是数据。什么意思呢？
先拿到追踪记录。
然后把这些追踪记录概括成“轨迹”，也就是对追踪过程的简短文字描述。
接着，用规模更小、成本更低的语言模型来总结这些轨迹。
按你关心的维度来总结。
而这些维度，基本上取决于你的领域专业知识，以及你对自己智能体的了解。
比如智能体会在哪些环节出问题、你关注什么、希望如何总结，以及预期哪里可能出错。
你想了解用户是如何使用你的应用的哪些方面。
然后，把这些摘要转换成向量表示，并进行聚类。
这样就可以给这些聚类打标签，再用语言模型对它们进行排序。
所以，举个例子，如果你有……
有一类故障是工具调用陷入循环，或者工具调用失败。
你就可以用模型对这些问题排序，只查看最严重的故障，再把这些故障的完整执行轨迹交回模型。
这样一来，就能从数百万条执行轨迹和日志中筛选出少量真正值得交给编程智能体分析的内容。
好的。
所以，我们认为接下来会由后台智能体接手这个流程。
因为大语言模型应用和持续运行的智能体会不断产生执行轨迹。
而且，由于它们不断产生执行轨迹，也会不断出现新的故障，因此需要持续评估和改进。
所以，我们看到的趋势，也是我们认为整个行业的发展方向，是团队会使用后台智能体。
这些后台智能体会接收导入系统的数据、持续维护，并长期监测故障、提出修复方案。
再对应用中的这些改动进行回测。还剩几分钟。
好，我稍微讲快一点。
好的。
一旦智能体接手了这个闭环，你还需要做什么？
人类还需要做什么？
我们认为，主要还是把控质量。
所以，你需要对最终结果负责。
你的应用做到什么程度才算好？
你会根据哪些反馈信号来判断，什么样的结果才算好？
然后，你还要决定是否真正将修复方案发布到应用中。
这部分我就先略过了。
直接讲到最后吧。我会分享一些预测，以及我们在 Langviews 为推动应用向智能体自主改进转型所做的布局。
总的来说，
在 Langviews，我们认为前沿模型的智能水平已经很接近能够帮你解决许多现有问题了；眼下更大的挑战，通常是智能体的可靠性。
如果你的任务有比较固定的模式，不算特别复杂，也不需要高度定制，那么一旦让智能体参与进来、实现自动化，改进起来就会容易得多。
如果你的问题比较特殊，或者难度远超当前模型的能力边界，你就仍然需要持续迭代：编写评估、修改方案，
重写应用中使用的技能，为智能体提供完成任务所需的操作指南，并对应用进行回测。
好消息是，在持续迭代、编写评估用例和标注数据的过程中，你会积累大量极有价值的数据。
这是一套针对你应用的独有数据集，可以用来持续改进应用。
而我们看到，顶尖团队现在开始迈出的下一步，就是搭建自己的强化学习环境。
因为在改进迭代中获得的这些标签，可以作为信号，用来设计任务、构建验证器，
最终训练出适合自身需求的开源模型，让它们在特定任务上的表现达到最优。好。
最后总结一下，我们发现了什么？
我们观察到，智能体架构正逐渐趋同，向编程智能体的模式靠拢。
这些智能体生成的运行轨迹，数量远远超出了人类能够逐一阅读的范围。
这意味着，我们需要后台智能体和 AI，把如今已成为 AI 智能体开发常态的改进迭代流程自动化。
但重要的是，我们人类要把握住大方向，尤其是质量这一关。
一个好的应用应该是什么样的？
哪些反馈信号是值得信赖的？
比如从产品中收集到的用户反馈，无论是隐性的还是显性的。对。
我想就讲到这里。时间也到了。
非常感谢大家！期待接下来两天在大会上与各位交流。
好的。
谢谢你，克莱门斯，感谢你的分享。
……aring。
谢谢Clemens的分享。
然后

## English

Next, let’s welcome…
Clemens from Landfield.
By ClickHouse.
Next, please welcome Clemens from ClickHouse.
Let’s give them a big round of applause!
Thank you for the mic.
All right. Hi, everyone.
It's great to be here.
And see the room so full with standing room only at the back.
My name is Clemens.
And I'm one of the co-founders of Landfield.
Which was recently acquired by ClickHouse.
The real-time database company at the start of the year.
Landfield is an open-source platform for agent evals and observability.
So basically what we do is we help developers understand what their agents do.
And then improve them in production.
And that's exactly what I want to talk about today.
I want to talk about agent architectures.
How agents are built.
And how agents are improved.
And how that evolved over the past couple of years.
And what I think this is going to look like in the future.
All right.
I think the main message that I want to start with is that we found that agents are improved iteratively.
So it's not like in traditional software engineering where you write down acceptance criteria and you think hard about tests before you start building your application.
But agents are unpredictable and you need to learn from what they do.
And what the industry and many of our users have converged on is the improvement loop that you can see at the top of this slide.
So you run your agent in product— or not necessarily in production. You run your agent.
Yourself.
With internal users. With external users.
And you see where it breaks. You see where it fails.
You go into your data. Look at your traces.
Ship.
A fix. Write a test.
Rinse and repeat.
So basically what you do is you just keep on fixing the issues that you find within your agent in production.
A quick example from one of our own agents.
We have an agent in Landfield that's called Halo.
It's our in-app agent that basically helps developers run this improvement loop.
So it helps you look at your traces.
Find issues that pop up.
And essentially— yeah— get a better view at the things you want to improve in your agent.
One of the bugs that we came across by reading our own traces of how users use this is that we saw a lot of tool call errors.
So very simple example.
But our agent wanted our tool to— our agent wanted to sort total cost underscore sum while the tool in the agent was expecting sum underscore total cost.
Super simple example.
But the only way to figure this out is to start looking at your traces.
And fix the application.
Release it back into production.
The takeaway here is that building agents is much more artisanal than it is scientific.
It's not a scientific process.
You do it your desktop.
It's— you need to get your hands dirty and ship many iterations. All right.
Let's start with a quick walk down memory lane.
How were agents built?
Three, four years ago,
we really started with just direct calls to the model.
You immediately call the LLM.
And then we started chaining.
So using the output of one model to use it further down the line.
This quickly led to problems with context windows that were relatively small when we started.
With early models in 2023, 2024.
And RAG was the next architecture that started happening.
So before actually using any LLM, we would do a search over your documents and then use the output from that search, the chunks,
to feed into the LLM's context that would fit in there.
And then run your application that way.
Next was tools and loops.
This is an architecture that we see again today.
And it was basically— yeah— came up pretty early.
But models were actually not good enough.
So that this more free-form architecture where the model keeps running in a loop with tools that it can use to access other systems.
Was very useful. Yet.
What happened then was that we saw agent graphs pop up.
So basically with models not being good enough yet, we would split the problem up into graphs, into workflows.
Where you split the problem up into smaller individual pieces that the models could handle at a given capability frontier of those models.
The problem is, though, that you would have to design these by hand.
And that takes quite a bit of time.
And you need to understand very well all the path that your agent might need to take to come to an answer.
Then.
We basically got better back to the architecture that I just showed you.
As models got better in 2025 and now especially this year in 2026.
And this is an architecture now that we're seeing lots and lots of teams use is again model with tools in a loop.
Using a skill and having access to sandbox to run code.
Have a file system available to it.
So this is an architecture that really started to work last year and then this year.
And you can extend this architecture.
You can let the same— yeah— architecture run sub-agents as well.
So you have one orchestrator agent at the top.
You fan out tasks to different agents.
And then all bring it back together for the results.
And it was just shown in the keynote before me what we're seeing now as well as ambient agents.
So agents that are always on.
That triggered by things happening in your orbit.
And email.
A schedule.
An event that's happening from outside.
And these agents now run for much, much, much longer than they used to in the past.
And are usually also able to hand off work to other agents.
Yeah.
I want to talk a tiny bit about what we are using internally.
Which might be— an example for reference architecture that works today.
Halo as said is our agent that we use to run the improvement loop for our users.
And what does the Halo agent look like?
It actually looks a lot like a coding agent. It runs in a loop.
It has access to a lot of tools.
And one of those tools being a sandbox with a file system and bash.
It also runs with a skill in which we feed it a lot of context about how Landfield works and the actions that are available to this. Agent.
And this loop actually runs in our backend workers. Which might be interesting.
And not in a sandbox.
The sandbox is just one tool that's available to it.
Which we would usually recommend folks to do.
Because you save on a lot of compute time cost for the sandbox.
If you only use it when you actually need it.
And have the agent run outside it at first.
So this is not the only design that we see working for agent architectures.
But it's one that we really see repeatedly within our user base and then also within ourselves.
And now we come to the question of how do we improve these agent architectures that get more and more difficult over time. More and more complex.
In the past, especially when agent architectures were more simple, humans could eyeball everything.
You could look at your traces.
They were generally pretty short.
You can read them. See where things break.
Fix your application.
Today,
that's a little bit harder as agents get bigger.
Traffic that runs on these systems increases.
And basically what we've seen is that the industry has converged on this improvement loop for agents.
You find failures in the application.
You write evals for these failures.
You change your application.
You backtest the application against these evals.
And then you release to production.
And then you start all over again.
This process is mostly run by humans today.
And that means that there's a lot of judgment calls involved.
Which failures do you care about in your application?
Which do you need to turn into evals?
What do these evals look like?
When do you release these evals?
So you can see that in the diagram here, everything that's orange is still run by humans.
And that's all of it right now.
And there's a good news is, or there's a good news and the good news is that this process works.
And we've seen it really— yeah— take hold as a best practice in the industry.
But the bad news is it's slow and expensive.
Because it uses the one resource that you probably can't scale in your organization.
Which is the engineers that you have that are working on your agents.
And there's another problem.
Agent traces and the amount of data you use also increases a lot.
So while in the past you were able with a simpler agent architecture that you can see at the top left, you were usually able to read the entire trace and just follow everything the agent was doing.
Increasingly, with tool loop agents and sub-agents, et cetera, it's not possible anymore to read everything that's happening in your agent.
And then, I mean, as you go to production, lots of you will know the amount of traffic you get really explodes.
So that means no one can actually read all traces by hand anymore. So how do you improve agents with that much traffic?
The good news is you can at this point already hand off a lot of the improvement loop to agents.
Agents have gotten a lot— or coding agents.
Coding agents have gotten a lot better at helping you traverse your data.
Find failures.
Propose fixes to your prompts. To your evals.
In your datasets.
And backtest your application against these evals that you've set.
So good news is you can use AI to basically get a hold on all the data that is being produced by your AI systems.
It's important that you're able to connect all of your application data.
Your traces to coding agents via MCP, API, or CLI.
But there is a catch.
An.
Agent's context usually doesn't fit millions of traces.
So as the data explodes that you want to analyze, you can't just feed everything into a coding agent.
At most, you need maybe hundreds, dozens, thousands of traces depending on how large they are that you can actually analyze within your coding agent.
So you need to shape your data first.
And what that means is you are basically have to summarize— you need to start from all the data that you have.
And then summarize it down to the things that you really care about that your agent should look at and should reference.
And how we see this play out in the industry right now is basically progressive disclosure.
But for data. What does that mean?
You take traces.
You summarize these traces as trajectories which are basically short textual representations of your traces.
And then you use smaller language models, less expensive language models to summarize these trajectories.
A long dimensions that you care about.
And that's basically coming from your domain expertise, what you know about your agents,
where they break, what things you care about, how do you want them to be summarized, where do you expect things to fail,
what do you want to know about how your users use your application.
And then you take these summaries and you embed them and cluster them.
So you can take these clusters label them and then again use language models to rank these clusters.
So if you have, for example,
a class of failures where tool loops are tool calls fail,
you can then use a model to rank these issues only look at the failures that are most egregious and then pass the full traces for these failures back to your model.
And this is how you go from— yeah— millions of rows of traces and logs to a smaller amount that you can actually send back to your coding agent.
All right.
So what we see happening next is that background agents take over this process.
Because LLM applications, agents that are running constantly produce traces.
And because they constantly produce traces, constantly come up with new failures and need to constantly evaluate and improve them.
So what we see happening and what we think where the industry is going is that teams will use background agents.
Background agents that take the data that you ingest into the systems, maintain this data, and basically long running find failures, propose fixes,
backtest these changes to your applications. A couple of minutes left.
Okay. I'll speed up a bit.
Okay.
Once agents take over this loop, what remains for you?
Humans to do.
In our view, that's mostly quality.
So you need to own the outcome.
What is good look like for your application?
What are the feedback signals you use to determine what a good applic— what a good outcome is?
And then the decision to actually release fixes to your application.
I think I'll just skip over this here.
To basically get to the end where I will share some of my predictions and bets that we're making at Langviews as we are building for this transition into agentic improvement of applications.
In general,
at Langviews we think frontier intelligence is already very close to helping you solve many of the problems that are there and that reliability of your agents is generally the bigger issues.
If your task has a default shape and it's not necessarily incredibly complex or custom, improvement will get a lot easier as you can get agents in the loop to automate it.
If you have a custom shape of a problem or something that's way above the current intelligence frontier of models, you will need to continue running the loop, write evals, rewrite,
rewrite the skills that you use for your application to give them the manual for the things they need to do and run backtests against your application.
The good news is that when you run this loop, and you write evals, you label data, you collect a lot of data that's incredibly valuable.
It's a unique application specific dataset that you can use to improve your application going forward.
And the next step that we see the best teams starting to do right now is to basically build their own reinforcement learning environments.
Because these labels that you get from running the improvement loop are signals that you can use to build tasks, build verifiers,
and in the end train your own open source models that saturate on task quality for what you need. All right.
To wrap up, what do we find?
Agent architectures are very much converging on a coding agent pattern is what we see.
The traces these generate really outpace anything that humans can read.
Which means that we need background agents and AI to automate the improvement loop that we've seen take hold for AI agents.
But it's important that we as humans keep the big pieces to ourselves and that's mostly quality.
What does a good application look like?
What are the feedback signals you can trust?
Like user feedback, implicit or explicit you can collect from your product. Yeah.
I think that's it. And I'm out of time.
Thank you so much, everyone. And looking forward to spending the next two days with you here at the conference.
All right.
Thank you, Clemens, for your sh
aring.
Thank you, Clemens, for your presentation.
And then…

## 原文 Original

然后下一位， let's welcome
Clemens from Landfield.
By ClickHouse.
下一位，欢迎ClickHouse的Clemens。
大家大家掌声欢迎。
Thank you for the mic.
All right. Hi, everyone.
It's great to be here.
And see the room so full with standing room only at the back.
My name is Clemens.
And I'm one of the co-founders of Landfield.
Which was recently acquired by ClickHouse.
The real-time database company at the start of the year.
Landfield is an open-source platform for agent evals and observability.
So basically what we do is we help developers understand what their agents do.
And then improve them in production.
And that's exactly what I want to talk about today.
I want to talk about agent architectures.
How agents are built.
And how agents are improved.
And how that evolved over the past couple of years.
And what I think this is going to look like in the future.
All right.
I think the main message that I want to start with is that we found that agents are improved iteratively.
So it's not like in traditional software engineering where you write down acceptance criteria and you think hard about tests before you start building your application.
But agents are unpredictable and you need to learn from what they do.
And what the industry and many of our users have converged on is the improvement loop that you can see at the top of this slide.
So you run your agent in product— or not necessarily in production. You run your agent.
Yourself.
With internal users. With external users.
And you see where it breaks. You see where it fails.
You go into your data. Look at your traces.
Ship.
A fix. Write a test.
Rinse and repeat.
So basically what you do is you just keep on fixing the issues that you find within your agent in production.
A quick example from one of our own agents.
We have an agent in Landfield that's called Halo.
It's our in-app agent that basically helps developers run this improvement loop.
So it helps you look at your traces.
Find issues that pop up.
And essentially— yeah— get a better view at the things you want to improve in your agent.
One of the bugs that we came across by reading our own traces of how users use this is that we saw a lot of tool call errors.
So very simple example.
But our agent wanted our tool to— our agent wanted to sort total cost underscore sum while the tool in the agent was expecting sum underscore total cost.
Super simple example.
But the only way to figure this out is to start looking at your traces.
And fix the application.
Release it back into production.
The takeaway here is that building agents is much more artisanal than it is scientific.
It's not a scientific process.
You do it your desktop.
It's— you need to get your hands dirty and ship many iterations. All right.
Let's start with a quick walk down memory lane.
How were agents built?
Three, four years ago,
we really started with just direct calls to the model.
You immediately call the LLM.
And then we started chaining.
So using the output of one model to use it further down the line.
This quickly led to problems with context windows that were relatively small when we started.
With early models in 2023, 2024.
And RAG was the next architecture that started happening.
So before actually using any LLM, we would do a search over your documents and then use the output from that search, the chunks,
to feed into the LLM's context that would fit in there.
And then run your application that way.
Next was tools and loops.
This is an architecture that we see again today.
And it was basically— yeah— came up pretty early.
But models were actually not good enough.
So that this more free-form architecture where the model keeps running in a loop with tools that it can use to access other systems.
Was very useful. Yet.
What happened then was that we saw agent graphs pop up.
So basically with models not being good enough yet, we would split the problem up into graphs, into workflows.
Where you split the problem up into smaller individual pieces that the models could handle at a given capability frontier of those models.
The problem is, though, that you would have to design these by hand.
And that takes quite a bit of time.
And you need to understand very well all the path that your agent might need to take to come to an answer.
Then.
We basically got better back to the architecture that I just showed you.
As models got better in 2025 and now especially this year in 2026.
And this is an architecture now that we're seeing lots and lots of teams use is again model with tools in a loop.
Using a skill and having access to sandbox to run code.
Have a file system available to it.
So this is an architecture that really started to work last year and then this year.
And you can extend this architecture.
You can let the same— yeah— architecture run sub-agents as well.
So you have one orchestrator agent at the top.
You fan out tasks to different agents.
And then all bring it back together for the results.
And it was just shown in the keynote before me what we're seeing now as well as ambient agents.
So agents that are always on.
That triggered by things happening in your orbit.
And email.
A schedule.
An event that's happening from outside.
And these agents now run for much, much, much longer than they used to in the past.
And are usually also able to hand off work to other agents.
Yeah.
I want to talk a tiny bit about what we are using internally.
Which might be— an example for reference architecture that works today.
Halo as said is our agent that we use to run the improvement loop for our users.
And what does the Halo agent look like?
It actually looks a lot like a coding agent. It runs in a loop.
It has access to a lot of tools.
And one of those tools being a sandbox with a file system and bash.
It also runs with a skill in which we feed it a lot of context about how Landfield works and the actions that are available to this. Agent.
And this loop actually runs in our backend workers. Which might be interesting.
And not in a sandbox.
The sandbox is just one tool that's available to it.
Which we would usually recommend folks to do.
Because you save on a lot of compute time cost for the sandbox.
If you only use it when you actually need it.
And have the agent run outside it at first.
So this is not the only design that we see working for agent architectures.
But it's one that we really see repeatedly within our user base and then also within ourselves.
And now we come to the question of how do we improve these agent architectures that get more and more difficult over time. More and more complex.
In the past, especially when agent architectures were more simple, humans could eyeball everything.
You could look at your traces.
They were generally pretty short.
You can read them. See where things break.
Fix your application.
Today,
that's a little bit harder as agents get bigger.
Traffic that runs on these systems increases.
And basically what we've seen is that the industry has converged on this improvement loop for agents.
You find failures in the application.
You write evals for these failures.
You change your application.
You backtest the application against these evals.
And then you release to production.
And then you start all over again.
This process is mostly run by humans today.
And that means that there's a lot of judgment calls involved.
Which failures do you care about in your application?
Which do you need to turn into evals?
What do these evals look like?
When do you release these evals?
So you can see that in the diagram here, everything that's orange is still run by humans.
And that's all of it right now.
And there's a good news is, or there's a good news and the good news is that this process works.
And we've seen it really— yeah— take hold as a best practice in the industry.
But the bad news is it's slow and expensive.
Because it uses the one resource that you probably can't scale in your organization.
Which is the engineers that you have that are working on your agents.
And there's another problem.
Agent traces and the amount of data you use also increases a lot.
So while in the past you were able with a simpler agent architecture that you can see at the top left, you were usually able to read the entire trace and just follow everything the agent was doing.
Increasingly, with tool loop agents and sub-agents, et cetera, it's not possible anymore to read everything that's happening in your agent.
And then, I mean, as you go to production, lots of you will know the amount of traffic you get really explodes.
So that means no one can actually read all traces by hand anymore. So how do you improve agents with that much traffic?
The good news is you can at this point already hand off a lot of the improvement loop to agents.
Agents have gotten a lot— or coding agents.
Coding agents have gotten a lot better at helping you traverse your data.
Find failures.
Propose fixes to your prompts. To your evals.
In your datasets.
And backtest your application against these evals that you've set.
So good news is you can use AI to basically get a hold on all the data that is being produced by your AI systems.
It's important that you're able to connect all of your application data.
Your traces to coding agents via MCP, API, or CLI.
But there is a catch.
An.
Agent's context usually doesn't fit millions of traces.
So as the data explodes that you want to analyze, you can't just feed everything into a coding agent.
At most, you need maybe hundreds, dozens, thousands of traces depending on how large they are that you can actually analyze within your coding agent.
So you need to shape your data first.
And what that means is you are basically have to summarize— you need to start from all the data that you have.
And then summarize it down to the things that you really care about that your agent should look at and should reference.
And how we see this play out in the industry right now is basically progressive disclosure.
But for data. What does that mean?
You take traces.
You summarize these traces as trajectories which are basically short textual representations of your traces.
And then you use smaller language models, less expensive language models to summarize these trajectories.
A long dimensions that you care about.
And that's basically coming from your domain expertise, what you know about your agents,
where they break, what things you care about, how do you want them to be summarized, where do you expect things to fail,
what do you want to know about how your users use your application.
And then you take these summaries and you embed them and cluster them.
So you can take these clusters label them and then again use language models to rank these clusters.
So if you have, for example,
a class of failures where tool loops are tool calls fail,
you can then use a model to rank these issues only look at the failures that are most egregious and then pass the full traces for these failures back to your model.
And this is how you go from— yeah— millions of rows of traces and logs to a smaller amount that you can actually send back to your coding agent.
All right.
So what we see happening next is that background agents take over this process.
Because LLM applications, agents that are running constantly produce traces.
And because they constantly produce traces, constantly come up with new failures and need to constantly evaluate and improve them.
So what we see happening and what we think where the industry is going is that teams will use background agents.
Background agents that take the data that you ingest into the systems, maintain this data, and basically long running find failures, propose fixes,
backtest these changes to your applications. A couple of minutes left.
Okay. I'll speed up a bit.
Okay.
Once agents take over this loop, what remains for you?
Humans to do.
In our view, that's mostly quality.
So you need to own the outcome.
What is good look like for your application?
What are the feedback signals you use to determine what a good applic— what a good outcome is?
And then the decision to actually release fixes to your application.
I think I'll just skip over this here.
To basically get to the end where I will share some of my predictions and bets that we're making at Langviews as we are building for this transition into agentic improvement of applications.
In general,
at Langviews we think frontier intelligence is already very close to helping you solve many of the problems that are there and that reliability of your agents is generally the bigger issues.
If your task has a default shape and it's not necessarily incredibly complex or custom, improvement will get a lot easier as you can get agents in the loop to automate it.
If you have a custom shape of a problem or something that's way above the current intelligence frontier of models, you will need to continue running the loop, write evals, rewrite,
rewrite the skills that you use for your application to give them the manual for the things they need to do and run backtests against your application.
The good news is that when you run this loop, and you write evals, you label data, you collect a lot of data that's incredibly valuable.
It's a unique application specific dataset that you can use to improve your application going forward.
And the next step that we see the best teams starting to do right now is to basically build their own reinforcement learning environments.
Because these labels that you get from running the improvement loop are signals that you can use to build tasks, build verifiers,
and in the end train your own open source models that saturate on task quality for what you need. All right.
To wrap up, what do we find?
Agent architectures are very much converging on a coding agent pattern is what we see.
The traces these generate really outpace anything that humans can read.
Which means that we need background agents and AI to automate the improvement loop that we've seen take hold for AI agents.
But it's important that we as humans keep the big pieces to ourselves and that's mostly quality.
What does a good application look like?
What are the feedback signals you can trust?
Like user feedback, implicit or explicit you can collect from your product. Yeah.
I think that's it. And I'm out of time.
Thank you so much, everyone. And looking forward to spending the next two days with you here at the conference.
All right.
Thank you, Clemens, for your sh
aring.
谢谢Clemens的分享。
然后
