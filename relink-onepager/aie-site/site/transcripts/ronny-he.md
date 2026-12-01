# 模型越来越强，Harness该管什么，又该放手什么？
# Stronger Models, Leaner Harnesses: What to Control and What to Let Go

讲者 Speaker：Ronny He
时间 Time：2026-11-06 13:58–14:18（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

那聊到研发呢，我们下面请到了 MiniMax Code 的研发负责人 Roni He 来给我们深度探讨一下 Coding Agent Harness 工程的取舍。请大家欢迎 Roni。
呃，大家好，我叫 Roni，我现在在 MiniMax 负责 MiniMax Code 的研发工作，
非常高兴能够来到 AIE 的现场，见到各位同行，然后我今天带来的一个报告题目非常有意思。
昨天晚上我看到玉博发了一个帖子，说 AIE 的 PPT 我准备又改一版，我说坏了，那我要不我也改一版吧。
所以昨天晚上我紧急又改了一版。
对，所以今天给大家带来一些我们技术上的一些思考，
回顾一下从 2025 年到 2026 年 MiniMax Code 做了什么，还有我们现在正在做什么，和我们想做什么，
还有就是我个人在做 AI 的这几年里面我的一些观察和思考，还有觉得我们应该去注重什么样的东西，
还有我们有什么样的科学素养是需要继续保持的。
我今天带来的报告题目叫做"当模型变得越来越强，我们的 harness 应该怎么办？"
呃，今天我会带来五个 part，第一个 part 就是我们的 question，还有第二，
还有后面就是我们做的一些 decision，还有我会带来一些 case study 和我觉得在现在 AI 越来越强的当下，什么东西还是非常重要的。
呃，好，那我先带来一些帮大家 recap 一些 Anthropic 在最近做的一些事情。
为什么我们要谈 Anthropic 呢？
因为我想看一下现场大家可以举一下手，今天有多少个人用的 Claude Code。
OK，已经证明了很多事情，基本上 80% 以上人今天都用过 Claude Code。
那我们来看一下 Anthropic 在 Claude Code 上，它因为模型变得越来越强，Opus 55 出了，
Fable 5.5 也马上要出了，那他们做了哪些事情在 harness 上？
第一件事情，Anthropic 曾经非常荣幸的宣布他们砍掉了 harness 里面 80% 的系统提示词，
曾经有很多系统提示词被我们这个行业的人奉诺归早。
有这个提示词，你的 agent 就能运行得更加稳定；有这个提示词，它就能够更加和你更好的沟通。
然后明白在工具调用之前，我应该跟你说什么，但是这些能力慢慢的都已经被模型所内化，我们的提示词变得越来越简单，
越来越少。
还有第二个是一个最近的非常重要的一个观察，就是 Anthropic 发了一个博客，叫做"呃，
一个单一的非常强大的 single agent 就能够比你原来设计的非常精巧的 sub-agent system 可能要强非常多"。
这是一个非常值得深思的问题，因为拆 sub-agent 的这个事情也是 Anthropic 先告诉我们的，
说拆 sub-agent 可以让你的 context 更好，更宝贵的东西留下来。
那为什么会到今天这个推论又被推翻呢？
就是因为模型变得越来越强了，模型能够明白在什么样的情况下做什么样的事情，我们的一些工程上的手段是可以完全可以去除掉。
然后第三件事情就是 Anthropic 在一开始的时候推出 Claude Code，它有一个叫做 to-do list，
这也是当时大家就说 OK，你做一个 harness 怎么能没有 to-do 呢？
后来它自己把 to-do 给去除了，加了一个名词叫 plan mode。
然后它最近又做了一个事情，我们 plan mode 也不要了，没必要做 plan。
为什么呢？
是因为我们的模型已经
学会了规划和执行。
ute and verify 这样的一个 loop。
那在这样的情况下，你就不需要再给用户提供一个叫做 plan mode 的一个命令，模型已经可以自己做。
那我们在 MiniMax 内部，然后我们推演，
我们发现我们觉得到后面可能会再被从 harness 当中去除的一个高频使用功能是什么，就是 go 这个命令。
因为在我们模型训练的整个过程当中，
我们是要去训练我们的模型，它要明白我们要去完成这个任务，一直直到能够把这个任务的最终结果交付到用户手上。
所以不需要你后面再去 snatch go 去告诉它说你就是要去完成这个目标，你的每一个任务就应该是一个目标。
这是我们觉得的一个技术趋势。
随着模型变得越来越强，你的 harness 应该是一个动态的，而且是慢慢的要去审视你原来的一些奉诺归早，
觉得非常宝贵的一些工程或者是 prompt 上的 trick，是不是就应该做减法，做一些删减。
呃，所以在这里我想跟大家说一个我个人的一个技术理念，我觉得一个 harness 要决定四件事情，
也在每一个 part 上你都需要去看一下我们需要去保留什么，什么事情其实它是可以不断的要随着模型能力的变化去不断迭代的。
第一个叫做，呃，harness 要让模型看到什么， what it sees.
在 harness 的设计过程当中，最重要的事情就是 context。
然后在 context 里面，我们还会区分说 OK，那我要约束模型的行为，我要告诉模型什么时候你应该做什么，
什么时候不应该做什么。
我的工作流长什么样子，你应该先做什么，
再做什么。
在某些情况下，
这个事情是对的，但是随着模型能力变得越来越强，它的知识吸收的越来越多了之后，它的强化学习做的越来越好了之后，
很多的事情可能就没有必要了。
这里我举一个例子，在应该是下半年以后开始慢慢出现一个技术浪潮，叫做 w
没有技能反而比有技能更好。
技能。
就是为什么很多人开始说你应该对你的 skill 做一些必要的减法，那你很多我们可能日常都在用的 skill，
如果你呃用它的时候，你会发现消耗的 token 更多，但它并没有给你带来更多的更好的效果，反而没有它会变更。
这就是在 harness 层面你需要考虑的，你的 context 需要怎么样不断的随着模型能力变化去做。
还有
第二个是它能做什么。
那我们随着模型能力的不断的变强，那我们的 harness 作为整个的模型连通数字和物理世界的手和脚，
那它就决定了我们的 agent 能够干什么， what it can do 。
这个事情随着模型能力不断变强，我们跟物理世界的交换的一种方式也应该不断的发生变化。
还有第三个叫做 how it continues 。
这个命题的原因是来自于，因为我们现在的 LLM 本身的 transformer 架构没有办法实现真正的无限上下文，
然后你和一个 agent 不断的去呃聊天，不断的去执行任务，其实本质上 harness 承担了一个非常重要的职责，
就是怎么样让人有一个无限上下文的一个体验。
那在这个过程当中，我们做过非常多的工作，就是怎么样去拆 sub-agent，
怎么样让你的 context 的 isolation 能够真正有意义。
还有一件事情就是我怎么去做到一个非常好的 compassion，然后我通过 compassion 的话，我去呃留下必要的信息，
然后让我的会话能够不断的进行。
但慢慢的我们发现了一些趋势，现在的模型开始倾向于明白 OK，只要你告诉它你的 context 快满了，
然后模型会自己说好，我现在开始 hand off 这个任务，我要去写到我的一个本地的一个文件里面去。
那可能通过这种 hand off 的效果，会比你之前所有的设计的巧妙的 compassion 都要好。
然后还有第四件事
叫作“它是如何证明自己的”。
，就是我们的 harness 不仅仅要帮 agent 去做事情，或者说它是 agent 的一部分去做事情，
还要能够去验证这个事情到底做的怎么样。这是 harness 非常重要的一部分，而且我认为是最重要的一部分。
呃，所以在这里的话，我的一个想法就是说，我们应该把我们所有的 judgment，我们就要认为这个东西是可变的。
有一些东西是不变的，我认为不变的东西是两件事，一件事情就是对 token 效率孜孜不倦的追寻，
和对工作效率或者叫任务完成率的孜孜不倦的追寻。
我们永远都需要去保留那些能够让 token 消耗的更少，但是能够让任务完成的更好的这些魔法。
呃，所以我觉得我们应该对于每一个功能都需要去问四个问题。
如果你把它删掉的话，你现在会把这个事情变得更坏吗？
还有，你做的这个功能对于模型本身来说，它是否有意义？
然后你如果这个功能出错了之后，你怎么样能够去 undo 或者 redo 它？
然后你的这个产品功能，你是怎么去设计它的整个的 evaluation？
如果在我们 MinMaxCode 的团队，没有人能够回答清楚这个问题，一般都会被我 push back。首先你需要给我一个你的 evaluation 的一个 process，不然的话我们这个事情可能还需要下来想想。
呃，OK，那我因为时间关系，所以我就快速给大家带来一些我们内部的一些 case study。
这可能会比较偏 tech 的部分，但是我希望大家可以跟着我一起呃过一下这个一些 case。
首先我们在 2025 年的时候有一个非常大的一个技术浪潮，就是我们开始大家都开始广泛使用 MCP，
或者说广泛的去把一些外部的一些 SaaS 或者这样的服务接入给我们的 agent。
那这也可能会带来一个问题，我们注入的 MCP 越来越多，就会让我们的整个的 tools 越来越多。
那 MCP 会有个问题，就是你在 agent 的运行过程当中，它是动态加载的话，如果你直接全部给你放到 agent 的列表里面去，
这个因为网络，那你的工具列表可能会产生变化，还有你也可能会增加新的 MCP 进去。
那你的前缀的缓存是没有办法严格保证的。
那这样的话，可能你的 agent 就会变得非常贵，跑起来。
所以我们做的一件事情叫做
在工具调用中发现的
我们把所有的这样的 MCP 的一些工具，全都放到了呃一个 connector 的一个 CLI 里面去。
我们通过在这个 CLI 里面做渐进式披露的方式，然后让你的 agent 去发现工具，并且去调用工具，去执行工具。
通过这样的方式去保证你整个的呃前缀缓存是能够严格保证的。
那这是我们的一个思考，因为我们发现了这个问题，我们想保证整个的 token 效率变得更高，
这是一个 case study。其实业界很多同事也做。
那第二个 case study 叫做简而言之有三个呃字母，叫做 PTC，是
编程工具调用。
这也是现在我认为是 harness 的这个圈子里面大家讨论的特别火热的一个词。
它大概是在呃上个 Q，然后 Codex 它完成了一次升级，
就是它把它所有的 harness 的一个 default 的行为变成了一个
叫作“编程工具调用”的。
PTC 的行为。
我给大家简单介绍一下，就是随着 coding agent 本身写代码越来越厉害，那我们如果还要循环往复，
不断让呃 LLM 去输出应该调用什么工具，
好像显得有一些笨，有一些呃不讨巧。
那最讨巧的方式是什么？
让 LLM 一次性输出一段代码的脚本，这个代码脚本可以把我所有的呃在这个时候我要去执行这个任务的 tool call 全都放在里面，
这样的话我的效率更高。
我节省了我呃和 LLM 之间循环往复的沟通，我还节省了呃中间的不必要的 tool 呃 tool result，它占用的 token。
那这样的话就叫做 PTC，它就是通过去写一些调用呃工具的一些脚本，然后把它放在一些沙箱里面执行，
然后可以更好的去让我们的 token 效率提高，而且可以通过本身我们的代码本身的一些并发，还有一些异步的一些能力，
可以执行到更快，然后更强，还有更高并发的一些特性吧。
大家可能都看过 Codex 一个非常有意思的例子，就是 Codex 的 browser use 浏览器操纵可以弹钢琴，
但如果你用其他的一些没有非 PTC 的一些 agent，你想让它去复刻弹钢琴，你就觉得这不是钢琴，
这是在很慢的才弹出来。
这就是为什么当时业界都开始聊 PTC 的一个原因。
我们怎么样的让用户有个更心流的体验，让他觉得 agent 做事情可以做得更快、更强，而且 token 消耗更好，还是在围绕这个命题。这是第二个 case study。
然后第三个 case study 是说，还很容易犯一个错误，在我们这个圈子里，就是你的用户很有可能会做一件事，
叫做帮我复刻这个 GitHub 的仓库，或者说帮我把它给跑起来。
那他很多时候要做两件事，一件事情是 git clone 这个仓库，第二件事情是说我需要去安装依赖。
那在第二件事情的时候，很有可能你安装这个依赖，就是要超过 5 分钟，或者说甚至有可能要十几分钟时间的事情。
那在这样的情况下的话，你怎么样能保证你的前缀缓存？
那就要用到一些后台的一些任务，然后把它转到后台。
那你怎么样把这种长的前台命令可以自动转后台，并且还可以非常好的让 agent 感知到它转后台，
以及最后它的结果又能再回给你的 agent？
这也是我们在这中间发现的一个非常有收益且非常有意思的一个点。
呃，然后还有就刚刚也提到，就是这个更多的 sub agents 也不一定是更好的，因为你需要有一个非常呃清晰的一个上下文，
还有一个非常好的一个 evaluation 的一个 benchmark。
然后我们通过最近的 benchmark 发现，确实在我们呃的模型上面的表现也是，
更多的 sub agent 很多时候反而会造成 token 无意义的消耗。
所以我们觉得 sub agent 的开启应该是克制的，并且随着模型能力的变强，这个事情是需要不断的去重新思考的。
呃，OK，然后最后我想说，我们对待嗯 LLM 的 context，或者说 agent 的 context 的对待态度，
应该像我当时去学习计算机原理老师说那句话一样，就在我们北大计算机的时候，
老师会说一句话："你对待你的内存要非常的珍惜。"
所以我想跟大家说，对待你 agent 的 context 得非常的珍惜。
你放进去的所有东西，你都需要考虑它的信噪比，都需要考虑它这个东西是否应该被放进去。
它如果不放进去的话，是不是还可以达到这样的效果？
要实实在在的不断的去思考和问自己这些问题，只有这样的话，你才能够让你的 context 变得更加的凝练，变得更加的呃呃 efficient 一点。
然后在这里的话，
就放了一些就是 context 的四层 layer，这里我也不赘述了，这也是说我们怎么样去做我们的 global memory，还有我们的 project memory，以及我们怎么去和我们的 working context 做一些协作。
呃，OK，所以最后我想说呀，
就是呃 harness 的 engineering 从来都不是一个说我们直接把我们的 idea 给到我们的 agent，
让我们的 agent 去实现这样一个呃简单的流程。
它是一个非常复杂的实验科学。
什么呃，这也我非常想说一件事情，是我非常感谢我们当代的 AI 的 agent，
让我们真正的把 computer science 变成了一门 science，而不是一门 engineering。
因为 science 跟 engineering 的区别是，science 需要先提出假设，然后去验证问题，
然后最后再去回答问题。
呃，在这里我想最后花最后的时间，然后重点讲的两页 slide 是这两页，是我昨天晚上想了很久之后这两页。
就是在现在，
既然我们做实验，或者说是去实现一个东西变得越来越 free 的情况下，
什么东西非常珍贵。
我昨天想了很久，我总结了三个。
第一个事情是好奇心，你在 AI 这个行业必须得保持十足的好奇心，只有当你有好奇心，
你才会愿意去体验更好的产品、更优秀的设计，还有以及去探索你的 agent 可以做得怎么样，越来越好。
第二件事情叫执行力。
我见过太多的朋友跟我说过，
OK，这个 idea 不就是我三个月前跟你说过的吗？
我一般都会反驳他一句："为什么三个月前做的人是他，而不是你呢？"
所以我想说，执行力很重要，但执行力并不是说你做一个 0 到 1 的事情，执行力是说你做完 0 到 1 之后，还愿意把 1 到 100 给做。
因为 agent 做 0 到 1 真的太快了，但 agent 做 1 到 100 是需要人做非常多的 decision。
第三件事情就是要真正用一些科学的方法跟科学的素养去做事情。
在科学的方法跟科学的素养，无论是做对照的实验、做消融的实验，还是做假说演绎的方法，用这样最质朴的科学的方法去做事情，
就能够引导无论是你的模型的迭代，还是你的 harness 的迭代，还是你 agent 的产品的设计，
只要你能 scale up 你的实验的数量，你就能 scale up 上去你整个产品、整个模型、整个迭代的呃整个体的效率，还有它的效果。
呃，
所以我想跟大家说的事情是，在我们真正的产品研发，还有模型研发，还有整个 AI 的旅程里面，
最重要的事情是带着你的好奇心去提出你对这个世界的那一份假设。
而且在没有和 AI 交换之前，就开始去想我怎么样去解决我这个假设，或者说去验证这个假设，
然后让 AI 去充当你假设验证的一个执行者呃和一个调度者，
最后带着这样一个 loop 去看看，OK，我想做的这样一个实验到底哎，在和 AI 一起有没有达成我的目的。
如果没有达成我的目的，可能是我的假设有问题，有可能是我本身想解决这个问题就不存在。
那通过这样不断的 loop，会加深你的 critical thinking 的能力。
我现在越来越觉得，如果 AI 的 agent 只是让人变得更累了，那不是我们创造 AI agent 的本质。
AI agent 的本质是要让我们把时间花在更值得花时间的东西上。
我个人觉得更值得花时间的东西，就应该是让你有好奇心，
让你有欲望去不断探索，
让你觉得这个东西能让你孜孜不倦，而且这个就是我们这个世界最重要的命题。
呃，所以我想说一句话，如果你真的对 AI 充满热情，你就应该先去提出你现在这个产品上你最想去做的呃事情哪一些，
你的用户可能会对什么东西非常的需要，而不是说这个世界上某一个和我相似的产品做了什么，所以我要去做。
然后感谢大家，这就是我今天所有的分享，谢谢。

## English

Speaking of R&D, next we have Roni He, head of R&D at MiniMax Code, to take a deep dive into the trade-offs involved in building a coding agent harness. Please welcome Roni.
Hi, everyone. I’m Roni, and I lead R&D for MiniMax Code at MiniMax.
I’m delighted to be here at AIE and meet so many fellow practitioners. The topic of my talk today is a really interesting one.
Last night, I saw a post from Yubo saying, “I think I’ll revise my AIE slides one more time.” I thought, “Oh no—maybe I should revise mine too.”
So I made another last-minute revision last night.
So today, I’d like to share some of our technical thinking with you.
I’ll look back at what MiniMax Code has done from 2025 to 2026, what we’re working on now, and what we hope to do next.
I’ll also share some observations from my years working in AI, along with my thoughts on what we should be focusing on.
And what kind of scientific rigor we need to maintain.
The title of my talk today is “As Models Get Stronger, What Should We Do with Our Harnesses?”
Today, I’ll cover five parts. The first is the question we’re asking, and the second...
Then I’ll go through some of the decisions we’ve made and share a few case studies. Finally, I’ll talk about what I think still really matters as AI grows more powerful.
Okay, let me start with a quick recap of some things Anthropic has done recently.
Why are we talking about Anthropic?
Just to get a sense of the room, could you raise your hand if you’ve used Claude Code today?
Okay, that tells us a lot. More than 80% of you have used Claude Code today.
So let’s look at what Anthropic has been doing with Claude Code as the models have grown stronger, with the release of Opus 5.5...
And Fable 5.5 is coming soon too. So what changes have they made to the harness?
First, Anthropic was very proud to announce that they’d cut 80% of the system prompt from the harness.
For a long time, people in our industry treated many of those system prompts as gospel.
With this prompt, your agent will run more reliably; with that prompt, it’ll communicate with you better.
It’ll know what to tell you before calling a tool. But the model has gradually internalized these abilities, so our prompts have become simpler and simpler.
And shorter and shorter.
The second is a very important recent observation: Anthropic published a blog post called, uh...
“A single, very powerful agent can be far more capable than an intricately designed sub-agent system.”
This is really worth thinking about, because Anthropic was the one that first told us to split things into sub-agents.
They said splitting tasks across sub-agents would help manage your context, keeping the most valuable information.
So why has that conclusion now been overturned?
It’s because models have become increasingly capable. They can figure out what to do in different situations, so some of the engineering workarounds we built can be removed altogether.
And the third thing is that when Anthropic first launched Claude Code, it had a feature called a to-do list.
Back then, everyone was saying, “Okay, how can you build a harness without a to-do list?”
Later, Anthropic removed the to-do list and introduced something called Plan Mode.
And recently, it went a step further: “We don’t need Plan Mode either. There’s no need to make a plan.”
Why is that?
Because our models have already…
学会了 plan and exec
…reached the point where they can handle the execute-and-verify loop themselves.
In that case, you no longer need to give users a Plan Mode command. The model can handle it on its own.
So internally at MiniMax, we thought through what might come next.
We asked ourselves: what other frequently used feature might eventually be removed from the harness? We think it could be the “go” command.
Because throughout the process of training our models,
We want to train our model to understand that it needs to keep working on a task until it can deliver the final result to the user.
So there’s no need to prompt it with “go” afterward to tell it to finish the job. Every task should already be a goal in itself.
That’s the technological trend we see.
As models get stronger, your harness should evolve too. You need to gradually revisit some of the assumptions you built into it early on.
Some engineering or prompting tricks that once seemed invaluable—should we start simplifying and removing them?
So here, I’d like to share a technical principle I personally believe in: a harness needs to determine four things.
And for each part, you need to ask what’s worth keeping and what should keep evolving as the model’s capabilities improve.
The first is what the harness lets the model see—“what it sees.”
In designing a harness, the most important thing is context.
Within that context, we also distinguish between different needs: if I want to constrain the model’s behavior, I need to tell it what to do and when.
And what not to do, and when.
What does my workflow look like, and what should you do first?
And what should you do next?
In some cases,
That’s the right approach, but as models become more capable, absorb more knowledge, and improve through reinforcement learning,
A lot of that may no longer be necessary.
Let me give you an example. Around the second half of the year, a new technology trend gradually began to emerge, called “W…”
ithout skills is better than with
skills 。
That’s why a lot of people are saying you should trim your skills down to what’s essential. Many of the skills we use every day…
When you use it, you may find that it consumes more tokens without producing better results. In fact, the results might be better without it.
That’s what you need to consider at the harness level: how to keep adapting your context as the model’s capabilities evolve.
And also…
第二个叫做 what it can do
As models continue to grow more capable, our harness serves as their hands and feet, connecting them to both the digital and physical worlds.
That determines what our agent is capable of doing.
As models become more capable, the way we interact with the physical world should evolve too.
And the third is how it continues.
This question arises because the transformer architecture behind today’s LLMs can’t support a truly unlimited context window.
So as you keep chatting with an agent and having it carry out tasks, the harness is actually taking on a very important responsibility.
It’s about giving users the experience of an unlimited context window.
Along the way, we’ve done a lot of work on how to split tasks among sub-agents.
How do you make context isolation genuinely useful?
Another challenge is how to handle context compaction well, so that we retain the essential information.
And keep the conversation going.
But over time, we noticed a trend: newer models are starting to understand that if you tell them their context window is almost full,
the model will say, “Okay, I’ll hand off the task now and write down what’s needed in a local file.”
That kind of handoff might work better than any of the sophisticated context-compaction strategies you designed before.
And then there’s a fourth thing.
，叫 how it's proving
Our harness doesn’t just help the agent get things done—or rather, act as part of the agent in getting things done.
It also needs to verify how well the work was done. That’s a crucial part of the harness—and, I think, the most important part.
So my thinking is that we should treat all of our judgments as provisional.
Some things don’t change. I think there are two of them. One is the relentless pursuit of token efficiency,
and the relentless pursuit of productivity—or, more precisely, task completion rates.
We should always preserve the tricks that use fewer tokens while getting the job done better.
So I think we should ask four questions about every feature.
If you removed it, would that make things worse?
And is the feature you’ve built actually useful to the model itself?
And if the feature goes wrong, how can you undo or redo it?
And how do you design the overall evaluation for this product feature?
If no one on the MinMaxCode team can answer these questions clearly, I generally push back. First, you need to show me your evaluation process; otherwise, we may need to step back and think this through some more.
Okay, since we’re short on time, I’ll quickly walk you through a few internal case studies.
This part may get a bit technical, but I hope you’ll follow along as I walk through a few cases.
First, in 2025, we saw a major technology wave: everyone started using MCP widely.
In other words, people started widely connecting external SaaS products and other services to our agents.
But that can create a problem: the more MCP integrations we add, the more tools our agents have to work with.
The issue with MCP is that tools are loaded dynamically while the agent is running. If you put all of them directly into the agent’s tool list,
Because these tools are accessed over the network, your tool list may change, and you might add new MCP integrations as well.
So you can’t reliably maintain your prefix cache.
That could make your agent very expensive to run.
So one thing we did was…
discovered inside a tool call
We put all those MCP tools into a connector CLI.
We use progressive disclosure in the CLI so the agent can discover, call, and run tools as needed.
This way, we can reliably preserve the entire prefix cache.
That was our thinking: we identified this problem and wanted to improve overall token efficiency.
This is a case study. A lot of others in the industry are doing something similar.
The second case study is called PTC—three letters, in short—which stands for…
programming tool call 。
This is also a term that I think is getting a lot of attention in the harness community right now.
Around last quarter, Codex underwent an upgrade.
It changed the default behavior of its entire harness to…
叫做 programming tool call 的
PTC behavior.
Let me briefly explain. As coding agents get better and better at writing code, if we still have to keep going back and forth…
…continually asking the LLM to decide which tool to call,
…it starts to feel a bit clumsy and inefficient.
So what’s the smarter way to do it?
Have the LLM generate a script in one go that includes all the tool calls needed to complete the task.
That way, it’s more efficient.
I save on the back-and-forth with the LLM, as well as the tokens consumed by unnecessary intermediate tool results.
That’s called PTC: it writes scripts that call tools, then runs those scripts in a sandbox.
This improves token efficiency and lets us take advantage of the code’s built-in concurrency and asynchronous capabilities.
So it can run faster, handle more complex tasks, and support higher concurrency.
You may have seen that fascinating Codex demo where it uses a browser to play the piano.
But if you try to recreate that with an agent that doesn’t use PTC, it won’t sound anything like a piano.
It plays the notes really slowly.
That’s one reason why everyone in the industry started talking about PTC at the time.
The question is still how to give users a smoother, more immersive experience—so the agent feels faster and more capable while using tokens more efficiently. That’s our second case study.
The third case study is about a common mistake in our field: your users are very likely to do something.
They’ll ask, “Can you recreate this GitHub repo for me?” or “Can you help me get it running?”
That usually involves two steps: cloning the Git repository and installing the dependencies.
And that second step—installing the dependencies—can easily take more than five minutes, sometimes even ten or fifteen.
So in that situation, how do you preserve your prefix cache?
That’s where background tasks come in: you move the installation process to the background.
So how do you automatically move a long-running foreground command to the background while making sure the agent knows it’s been moved?
And how do you make sure the final result gets back to the agent?
This was another particularly interesting insight we uncovered, and one that delivered substantial benefits.
And, as I mentioned earlier, more subagents aren’t necessarily better, because you need a very clear understanding of the context.
You also need a solid evaluation benchmark.
And our recent benchmarks have shown that this holds true for our models as well.
Adding more subagents often just wastes tokens.
So we think subagents should be used sparingly, and as models become more capable, we’ll need to keep rethinking when to use them.
Okay, and finally, I want to talk about how we approach the context available to an LLM—or to an agent.
It should be like something my computer architecture professor used to say when I was studying computer science at Peking University:
My professor would say, “Treat your memory as a precious resource.”
So I want to tell everyone: treat your agent’s context as a precious resource.
For everything you put into it, consider the signal-to-noise ratio and whether it belongs there at all.
Could you achieve the same result without including it?
You need to keep seriously thinking about these questions and asking yourself them. That’s the only way to make your context more concise and efficient.
And here,
I’ve included the four layers of context here, but I won’t go into detail. They cover how we manage global memory and project memory, and how they work with our working context.
Okay, so one last thing I want to say is...
Harness engineering has never been about simply handing our ideas to an agent.
And having the agent carry out a simple process like that.
It’s a highly complex experimental science.
And there’s something else I really want to say: I’m very grateful for today’s AI agents.
They’ve allowed us to truly turn computer science into a science, rather than just a branch of engineering.
Because the difference between science and engineering is that science starts with a hypothesis and then tests it.
And only then do you answer the question.
I’d like to spend our remaining time on these last two slides. I thought long and hard about them last night.
Right now,
Now that running experiments—or building something—has become increasingly easy and inexpensive,
What, then, is truly valuable?
I thought about it for a long time yesterday and came up with three things.
The first is curiosity. In AI, you have to stay intensely curious. Only when you’re curious...
...will you want to try better products, learn from great design, and explore how much better your agent can become.
The second is the ability to execute.
I’ve had so many friends tell me,
“Wait, isn’t that the idea I told you about three months ago?”
I usually push back with, “Why was he the one who did it three months ago, and not you?”
So execution is crucial. But it’s not just about taking something from zero to one—it’s about being willing to take it from one to a hundred after that.
Because agents can get from zero to one incredibly fast, but getting from one to a hundred still requires people to make a lot of decisions.
The third is to approach your work with a scientific mindset and sound methods.
That means using straightforward scientific methods—whether it’s running controlled experiments, doing ablation studies, or testing hypotheses deductively—to guide your work.
That can guide how you iterate on your model and harness, and how you design your agent product.
If you can scale up the number of experiments you run, you can improve both the efficiency and the results of your entire product and model development process.
Uh...
So what I want to say is that, as we develop products and models and move forward on our AI journey,
The most important thing is to stay curious and form your own hypotheses about how the world works.
And even before turning to AI, start thinking about how you would test that hypothesis.
Then let AI carry out and coordinate the testing of your hypothesis.
Finally, use that feedback loop to see whether the experiment you wanted to run actually achieved its goal with AI’s help.
If I don’t achieve my goal, maybe my hypothesis is wrong—or maybe the problem I’m trying to solve doesn’t actually exist.
Going through this loop again and again will strengthen your critical thinking skills.
I’m increasingly convinced that if AI agents just leave people more exhausted, we’ve missed the point of creating them.
The point of AI agents is to free up our time for things that matter more.
Personally, I think the things worth spending time on are the ones that spark your curiosity.
That make you want to keep exploring.
That make you feel you could pursue them tirelessly—and to me, that’s what matters most in this world.
So I’d say this: if you’re truly passionate about AI, start by identifying what you most want to do with your product right now.
Ask yourself what your users really need, rather than building something just because a similar product did.
And with that, thank you, everyone. That’s all I wanted to share today.

## 原文 Original

那聊到研发呢，我们下面请到了 MiniMax Code 的研发负责人 Roni He 来给我们深度探讨一下 Coding Agent Harness 工程的取舍。请大家欢迎 Roni。
呃，大家好，我叫 Roni，我现在在 MiniMax 负责 MiniMax Code 的研发工作，
非常高兴能够来到 AIE 的现场，见到各位同行，然后我今天带来的一个报告题目非常有意思。
昨天晚上我看到玉博发了一个帖子，说 AIE 的 PPT 我准备又改一版，我说坏了，那我要不我也改一版吧。
所以昨天晚上我紧急又改了一版。
对，所以今天给大家带来一些我们技术上的一些思考，
回顾一下从 2025 年到 2026 年 MiniMax Code 做了什么，还有我们现在正在做什么，和我们想做什么，
还有就是我个人在做 AI 的这几年里面我的一些观察和思考，还有觉得我们应该去注重什么样的东西，
还有我们有什么样的科学素养是需要继续保持的。
我今天带来的报告题目叫做"当模型变得越来越强，我们的 harness 应该怎么办？"
呃，今天我会带来五个 part，第一个 part 就是我们的 question，还有第二，
还有后面就是我们做的一些 decision，还有我会带来一些 case study 和我觉得在现在 AI 越来越强的当下，什么东西还是非常重要的。
呃，好，那我先带来一些帮大家 recap 一些 Anthropic 在最近做的一些事情。
为什么我们要谈 Anthropic 呢？
因为我想看一下现场大家可以举一下手，今天有多少个人用的 Claude Code。
OK，已经证明了很多事情，基本上 80% 以上人今天都用过 Claude Code。
那我们来看一下 Anthropic 在 Claude Code 上，它因为模型变得越来越强，Opus 55 出了，
Fable 5.5 也马上要出了，那他们做了哪些事情在 harness 上？
第一件事情，Anthropic 曾经非常荣幸的宣布他们砍掉了 harness 里面 80% 的系统提示词，
曾经有很多系统提示词被我们这个行业的人奉诺归早。
有这个提示词，你的 agent 就能运行得更加稳定；有这个提示词，它就能够更加和你更好的沟通。
然后明白在工具调用之前，我应该跟你说什么，但是这些能力慢慢的都已经被模型所内化，我们的提示词变得越来越简单，
越来越少。
还有第二个是一个最近的非常重要的一个观察，就是 Anthropic 发了一个博客，叫做"呃，
一个单一的非常强大的 single agent 就能够比你原来设计的非常精巧的 sub-agent system 可能要强非常多"。
这是一个非常值得深思的问题，因为拆 sub-agent 的这个事情也是 Anthropic 先告诉我们的，
说拆 sub-agent 可以让你的 context 更好，更宝贵的东西留下来。
那为什么会到今天这个推论又被推翻呢？
就是因为模型变得越来越强了，模型能够明白在什么样的情况下做什么样的事情，我们的一些工程上的手段是可以完全可以去除掉。
然后第三件事情就是 Anthropic 在一开始的时候推出 Claude Code，它有一个叫做 to-do list，
这也是当时大家就说 OK，你做一个 harness 怎么能没有 to-do 呢？
后来它自己把 to-do 给去除了，加了一个名词叫 plan mode。
然后它最近又做了一个事情，我们 plan mode 也不要了，没必要做 plan。
为什么呢？
是因为我们的模型已经
学会了 plan and exec
ute and verify 这样的一个 loop。
那在这样的情况下，你就不需要再给用户提供一个叫做 plan mode 的一个命令，模型已经可以自己做。
那我们在 MiniMax 内部，然后我们推演，
我们发现我们觉得到后面可能会再被从 harness 当中去除的一个高频使用功能是什么，就是 go 这个命令。
因为在我们模型训练的整个过程当中，
我们是要去训练我们的模型，它要明白我们要去完成这个任务，一直直到能够把这个任务的最终结果交付到用户手上。
所以不需要你后面再去 snatch go 去告诉它说你就是要去完成这个目标，你的每一个任务就应该是一个目标。
这是我们觉得的一个技术趋势。
随着模型变得越来越强，你的 harness 应该是一个动态的，而且是慢慢的要去审视你原来的一些奉诺归早，
觉得非常宝贵的一些工程或者是 prompt 上的 trick，是不是就应该做减法，做一些删减。
呃，所以在这里我想跟大家说一个我个人的一个技术理念，我觉得一个 harness 要决定四件事情，
也在每一个 part 上你都需要去看一下我们需要去保留什么，什么事情其实它是可以不断的要随着模型能力的变化去不断迭代的。
第一个叫做，呃，harness 要让模型看到什么， what it sees.
在 harness 的设计过程当中，最重要的事情就是 context。
然后在 context 里面，我们还会区分说 OK，那我要约束模型的行为，我要告诉模型什么时候你应该做什么，
什么时候不应该做什么。
我的工作流长什么样子，你应该先做什么，
再做什么。
在某些情况下，
这个事情是对的，但是随着模型能力变得越来越强，它的知识吸收的越来越多了之后，它的强化学习做的越来越好了之后，
很多的事情可能就没有必要了。
这里我举一个例子，在应该是下半年以后开始慢慢出现一个技术浪潮，叫做 w
ithout skills is better than with
skills 。
就是为什么很多人开始说你应该对你的 skill 做一些必要的减法，那你很多我们可能日常都在用的 skill，
如果你呃用它的时候，你会发现消耗的 token 更多，但它并没有给你带来更多的更好的效果，反而没有它会变更。
这就是在 harness 层面你需要考虑的，你的 context 需要怎么样不断的随着模型能力变化去做。
还有
第二个叫做 what it can do
那我们随着模型能力的不断的变强，那我们的 harness 作为整个的模型连通数字和物理世界的手和脚，
那它就决定了我们的 agent 能够干什么， what it can do 。
这个事情随着模型能力不断变强，我们跟物理世界的交换的一种方式也应该不断的发生变化。
还有第三个叫做 how it continues 。
这个命题的原因是来自于，因为我们现在的 LLM 本身的 transformer 架构没有办法实现真正的无限上下文，
然后你和一个 agent 不断的去呃聊天，不断的去执行任务，其实本质上 harness 承担了一个非常重要的职责，
就是怎么样让人有一个无限上下文的一个体验。
那在这个过程当中，我们做过非常多的工作，就是怎么样去拆 sub-agent，
怎么样让你的 context 的 isolation 能够真正有意义。
还有一件事情就是我怎么去做到一个非常好的 compassion，然后我通过 compassion 的话，我去呃留下必要的信息，
然后让我的会话能够不断的进行。
但慢慢的我们发现了一些趋势，现在的模型开始倾向于明白 OK，只要你告诉它你的 context 快满了，
然后模型会自己说好，我现在开始 hand off 这个任务，我要去写到我的一个本地的一个文件里面去。
那可能通过这种 hand off 的效果，会比你之前所有的设计的巧妙的 compassion 都要好。
然后还有第四件事
，叫 how it's proving
，就是我们的 harness 不仅仅要帮 agent 去做事情，或者说它是 agent 的一部分去做事情，
还要能够去验证这个事情到底做的怎么样。这是 harness 非常重要的一部分，而且我认为是最重要的一部分。
呃，所以在这里的话，我的一个想法就是说，我们应该把我们所有的 judgment，我们就要认为这个东西是可变的。
有一些东西是不变的，我认为不变的东西是两件事，一件事情就是对 token 效率孜孜不倦的追寻，
和对工作效率或者叫任务完成率的孜孜不倦的追寻。
我们永远都需要去保留那些能够让 token 消耗的更少，但是能够让任务完成的更好的这些魔法。
呃，所以我觉得我们应该对于每一个功能都需要去问四个问题。
如果你把它删掉的话，你现在会把这个事情变得更坏吗？
还有，你做的这个功能对于模型本身来说，它是否有意义？
然后你如果这个功能出错了之后，你怎么样能够去 undo 或者 redo 它？
然后你的这个产品功能，你是怎么去设计它的整个的 evaluation？
如果在我们 MinMaxCode 的团队，没有人能够回答清楚这个问题，一般都会被我 push back。首先你需要给我一个你的 evaluation 的一个 process，不然的话我们这个事情可能还需要下来想想。
呃，OK，那我因为时间关系，所以我就快速给大家带来一些我们内部的一些 case study。
这可能会比较偏 tech 的部分，但是我希望大家可以跟着我一起呃过一下这个一些 case。
首先我们在 2025 年的时候有一个非常大的一个技术浪潮，就是我们开始大家都开始广泛使用 MCP，
或者说广泛的去把一些外部的一些 SaaS 或者这样的服务接入给我们的 agent。
那这也可能会带来一个问题，我们注入的 MCP 越来越多，就会让我们的整个的 tools 越来越多。
那 MCP 会有个问题，就是你在 agent 的运行过程当中，它是动态加载的话，如果你直接全部给你放到 agent 的列表里面去，
这个因为网络，那你的工具列表可能会产生变化，还有你也可能会增加新的 MCP 进去。
那你的前缀的缓存是没有办法严格保证的。
那这样的话，可能你的 agent 就会变得非常贵，跑起来。
所以我们做的一件事情叫做
discovered inside a tool call
我们把所有的这样的 MCP 的一些工具，全都放到了呃一个 connector 的一个 CLI 里面去。
我们通过在这个 CLI 里面做渐进式披露的方式，然后让你的 agent 去发现工具，并且去调用工具，去执行工具。
通过这样的方式去保证你整个的呃前缀缓存是能够严格保证的。
那这是我们的一个思考，因为我们发现了这个问题，我们想保证整个的 token 效率变得更高，
这是一个 case study。其实业界很多同事也做。
那第二个 case study 叫做简而言之有三个呃字母，叫做 PTC，是
programming tool call 。
这也是现在我认为是 harness 的这个圈子里面大家讨论的特别火热的一个词。
它大概是在呃上个 Q，然后 Codex 它完成了一次升级，
就是它把它所有的 harness 的一个 default 的行为变成了一个
叫做 programming tool call 的
PTC 的行为。
我给大家简单介绍一下，就是随着 coding agent 本身写代码越来越厉害，那我们如果还要循环往复，
不断让呃 LLM 去输出应该调用什么工具，
好像显得有一些笨，有一些呃不讨巧。
那最讨巧的方式是什么？
让 LLM 一次性输出一段代码的脚本，这个代码脚本可以把我所有的呃在这个时候我要去执行这个任务的 tool call 全都放在里面，
这样的话我的效率更高。
我节省了我呃和 LLM 之间循环往复的沟通，我还节省了呃中间的不必要的 tool 呃 tool result，它占用的 token。
那这样的话就叫做 PTC，它就是通过去写一些调用呃工具的一些脚本，然后把它放在一些沙箱里面执行，
然后可以更好的去让我们的 token 效率提高，而且可以通过本身我们的代码本身的一些并发，还有一些异步的一些能力，
可以执行到更快，然后更强，还有更高并发的一些特性吧。
大家可能都看过 Codex 一个非常有意思的例子，就是 Codex 的 browser use 浏览器操纵可以弹钢琴，
但如果你用其他的一些没有非 PTC 的一些 agent，你想让它去复刻弹钢琴，你就觉得这不是钢琴，
这是在很慢的才弹出来。
这就是为什么当时业界都开始聊 PTC 的一个原因。
我们怎么样的让用户有个更心流的体验，让他觉得 agent 做事情可以做得更快、更强，而且 token 消耗更好，还是在围绕这个命题。这是第二个 case study。
然后第三个 case study 是说，还很容易犯一个错误，在我们这个圈子里，就是你的用户很有可能会做一件事，
叫做帮我复刻这个 GitHub 的仓库，或者说帮我把它给跑起来。
那他很多时候要做两件事，一件事情是 git clone 这个仓库，第二件事情是说我需要去安装依赖。
那在第二件事情的时候，很有可能你安装这个依赖，就是要超过 5 分钟，或者说甚至有可能要十几分钟时间的事情。
那在这样的情况下的话，你怎么样能保证你的前缀缓存？
那就要用到一些后台的一些任务，然后把它转到后台。
那你怎么样把这种长的前台命令可以自动转后台，并且还可以非常好的让 agent 感知到它转后台，
以及最后它的结果又能再回给你的 agent？
这也是我们在这中间发现的一个非常有收益且非常有意思的一个点。
呃，然后还有就刚刚也提到，就是这个更多的 sub agents 也不一定是更好的，因为你需要有一个非常呃清晰的一个上下文，
还有一个非常好的一个 evaluation 的一个 benchmark。
然后我们通过最近的 benchmark 发现，确实在我们呃的模型上面的表现也是，
更多的 sub agent 很多时候反而会造成 token 无意义的消耗。
所以我们觉得 sub agent 的开启应该是克制的，并且随着模型能力的变强，这个事情是需要不断的去重新思考的。
呃，OK，然后最后我想说，我们对待嗯 LLM 的 context，或者说 agent 的 context 的对待态度，
应该像我当时去学习计算机原理老师说那句话一样，就在我们北大计算机的时候，
老师会说一句话："你对待你的内存要非常的珍惜。"
所以我想跟大家说，对待你 agent 的 context 得非常的珍惜。
你放进去的所有东西，你都需要考虑它的信噪比，都需要考虑它这个东西是否应该被放进去。
它如果不放进去的话，是不是还可以达到这样的效果？
要实实在在的不断的去思考和问自己这些问题，只有这样的话，你才能够让你的 context 变得更加的凝练，变得更加的呃呃 efficient 一点。
然后在这里的话，
就放了一些就是 context 的四层 layer，这里我也不赘述了，这也是说我们怎么样去做我们的 global memory，还有我们的 project memory，以及我们怎么去和我们的 working context 做一些协作。
呃，OK，所以最后我想说呀，
就是呃 harness 的 engineering 从来都不是一个说我们直接把我们的 idea 给到我们的 agent，
让我们的 agent 去实现这样一个呃简单的流程。
它是一个非常复杂的实验科学。
什么呃，这也我非常想说一件事情，是我非常感谢我们当代的 AI 的 agent，
让我们真正的把 computer science 变成了一门 science，而不是一门 engineering。
因为 science 跟 engineering 的区别是，science 需要先提出假设，然后去验证问题，
然后最后再去回答问题。
呃，在这里我想最后花最后的时间，然后重点讲的两页 slide 是这两页，是我昨天晚上想了很久之后这两页。
就是在现在，
既然我们做实验，或者说是去实现一个东西变得越来越 free 的情况下，
什么东西非常珍贵。
我昨天想了很久，我总结了三个。
第一个事情是好奇心，你在 AI 这个行业必须得保持十足的好奇心，只有当你有好奇心，
你才会愿意去体验更好的产品、更优秀的设计，还有以及去探索你的 agent 可以做得怎么样，越来越好。
第二件事情叫执行力。
我见过太多的朋友跟我说过，
OK，这个 idea 不就是我三个月前跟你说过的吗？
我一般都会反驳他一句："为什么三个月前做的人是他，而不是你呢？"
所以我想说，执行力很重要，但执行力并不是说你做一个 0 到 1 的事情，执行力是说你做完 0 到 1 之后，还愿意把 1 到 100 给做。
因为 agent 做 0 到 1 真的太快了，但 agent 做 1 到 100 是需要人做非常多的 decision。
第三件事情就是要真正用一些科学的方法跟科学的素养去做事情。
在科学的方法跟科学的素养，无论是做对照的实验、做消融的实验，还是做假说演绎的方法，用这样最质朴的科学的方法去做事情，
就能够引导无论是你的模型的迭代，还是你的 harness 的迭代，还是你 agent 的产品的设计，
只要你能 scale up 你的实验的数量，你就能 scale up 上去你整个产品、整个模型、整个迭代的呃整个体的效率，还有它的效果。
呃，
所以我想跟大家说的事情是，在我们真正的产品研发，还有模型研发，还有整个 AI 的旅程里面，
最重要的事情是带着你的好奇心去提出你对这个世界的那一份假设。
而且在没有和 AI 交换之前，就开始去想我怎么样去解决我这个假设，或者说去验证这个假设，
然后让 AI 去充当你假设验证的一个执行者呃和一个调度者，
最后带着这样一个 loop 去看看，OK，我想做的这样一个实验到底哎，在和 AI 一起有没有达成我的目的。
如果没有达成我的目的，可能是我的假设有问题，有可能是我本身想解决这个问题就不存在。
那通过这样不断的 loop，会加深你的 critical thinking 的能力。
我现在越来越觉得，如果 AI 的 agent 只是让人变得更累了，那不是我们创造 AI agent 的本质。
AI agent 的本质是要让我们把时间花在更值得花时间的东西上。
我个人觉得更值得花时间的东西，就应该是让你有好奇心，
让你有欲望去不断探索，
让你觉得这个东西能让你孜孜不倦，而且这个就是我们这个世界最重要的命题。
呃，所以我想说一句话，如果你真的对 AI 充满热情，你就应该先去提出你现在这个产品上你最想去做的呃事情哪一些，
你的用户可能会对什么东西非常的需要，而不是说这个世界上某一个和我相似的产品做了什么，所以我要去做。
然后感谢大家，这就是我今天所有的分享，谢谢。
