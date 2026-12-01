# Harvey内部的上万次Agent PR
# Trust Your Own Evals, Not the Leaderboard: What 10k+ Internal Agent PRs Taught Us About Adopting Open Models

讲者 Speaker：Joey Wang
时间 Time：2026-11-05 14:06–14:22（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

呃，下一位嘉宾有请Harvey的Joy王。
Joy的分享内容是关于Harvey内部的上万次Agent PR，有请Joy老师。
大家好。
我先看一下怎么用。
呃，首先自我介绍一下，啊，我叫Joy，然后中文名叫做王仲宇，然后是啊，来自Harvey，
Harvey是在美国硅谷的一家啊法律AI的公司，算是最近几年可能做垂类里面一个比较啊，怎么说呢，就是比较前沿的一个公司吧。
今天主要分享其实是来自一些内部的实践，然后也可以给大家讲一讲我的一些心得体会啊，在公司做了大概可能做了三年吧，
然后主要的话也是从给律师服务到给内部用户服务，然后最后的学习的经验可能最后还是会回归到我们的客户。
啊，其实非常同意刚才啊，就是啊的那个观点，就是创作是一个很好的一种方式去学习，包括去啊输出你的一些东西，
然后用AI去进行创作的话，其实是更好去让你把自己的想法能够啊，就是表达出来。
像我今天做这个创作也是因为AIE这个契机，然后可能从比如说啊，大概20多天前，然后开始去研究我到底要做一个什么样的演讲，
然后就开始跟Agent一起去做一些做一些experiment，所以说今天最后的这些结果我也会给大家讲一讲，
我花了多长时间，花了多少钱，然后甚至能为公司省多少钱，然后也给大家啊有一些呃小的一些祈祷。
怎么说，启发。
对，然后我看看，
OK，啊，先来说Harvey什么。
Harvey的话，我们主要是给法律做，就是AI的，然后啊，
现在的话其实我们对于一个法律AI的一个想法就是说Agent其实是可以直接在一个案件分析里面展开工作，
他可以带着所有的这些contacts啊，然后我们也针对其实所有的法律的一些场景做过一些benchmark，
就是说做一些评测集，然后从比如说24年的时候，我们就开始做叫做Big Law Bench，甚至到今年的话，我们可能做了Legal Agent Bench，
它它主要解决的是这些啊非常长时间运行的一些Agent。
那我们也进行了一些，比如说open weight model的一些post training，
包括像GLM啊或者Kimi K3这些。
那我们在做外部这些training的时候，呃，
我们也相当于用了这些open weight model，然后做了一些内部的尝试。
那我们今天主要就是讲的几个啊具体的案例，然后在我们这个内部的尝试里面，我都学到了些什么东西啊。
首先我今年做的一个项目叫做Specter，它是Harvey内部的一个Agent，那为什么我们要做一个内部的Agent呢，
其实可能从今年早期大家会发现Coding Agent harness都变得非常厉害，但是我觉得有两个事情我一直都没有看到别人去解决，
然后自己做一个东西其实cost变得非常低的情况下，那我就开始在内部着手做两件事情。
第一个就是大家可以都在Slack，就Slack是大家协作的工具，然后去进行多人和一个Agent的协作，
因为传统意义上所有人都会拿Agent去做一些事，然后最后你把一个PPT或者PR交给你的同事的时候，
同事拿到的东西是一个最后一个缩影，它并不知道所有的，比如说这个Agent背后的故事。
然后我希望的呢，其实是大家都能够把啊Agent就是所有的这些contacts一起在我们的讨论中。
于是多个人可以跟一个Agent协作完之后，这Agent的结果是所有人都各可以同意的啊，
所以说大家可以在Slack啊网页啊手机啊，或者说身呃做一些自动化，然后让这些呃活就把它做完了。
那我们最后这个产品呢，基本上现在公司可能有个啊就500多人都在非常actually用，然后也是产生了大概上万个PR啊，
我们也通过根据这些上万个PR得到的一些结果啊，成为了我们现在可以用的评测集。
那传统意义上一个PR是怎么经过，就是说一个流程呢，
就是说大家可以在Slack里面啊开始说，哎，我要做这个事，或者说一个啊PM他有一个产品的需求，可能是从客户那边来的，
我们就可以把这个Agent从啊最终的成啊最初的产品设计，到啊最后的比如说engineering的交付，甚至到我们的测试迭代，
然后上线，可能都可以直接从Slack里开始啊。
但是一个PR它并不是一个我们最后结结束的地方啊，我们其实也需要可能一直去修那个CI，
CI就是continuous integration，就是说我们可能会需要run一些test，
然后知道说这个PR究竟是给整个产品是带来一个正向的东西，还是说它会有一些呃就带来一些错误的东西。
那其实这个的话，我们都是呃现在很非常自动化，然后因为harness和模型都是相当于你的可以替换，
所以说从一个task最开始到最结束，呃我们这个固定的流程其实都是可以重放的。
那这个固定流程就变成了我们相当于的一个evaluation的case，就是我们可以用它作为一个评测集。
对，这是我刚才讲的，就是说从一个本地的Agent到一个啊在云端的Agent，它可能会有一些区别。
那我们真正的工作呢，其实都是呃在比如说Slack啊GitHub Linear上面做，然后我们可能也会想说，
如果说我们把这个Agent沙箱带到我们呃这个工作运行的环境里，怎么能够更好的去让这个Agent运行。
于是另外的一个side effect，就是说当我们有了这个本呃云端的Agent之后，
我们其实也用了拥有了各更多的评测集啊，本身大家可能在本地跑的这些Agent，最后这些啊Agent的contacts啊thinking traces啊，
都不见了。
但是如果说我们一旦有了这么一个Agent，大家都可以去协作的情况下，这就成了一个我们可以在啊线上去收集的一些数据，并且是内部数据，我们可以更好去做一些实验。
当然现在其实我们做了这么多个月之后，会面临一些新的问题，比如说第一个问题是新的模型没几周都会发布一个，
那你到底是上这些新的模型呢，还是说你要测一遍呢，还是说相信这些公开的benchmark呢？
这其实是一个呃大家可能会花越来越多时间去思考的，就是比如说我们现在新的，比如说DeepSeek啊或者千万都有新模型出来了，
我是不是应该马上去上呢，还是说应该等一等呢，还是说应该自己做评测呢，该怎么做呢？
这可能是我今天想之后讲的啊。
第二个呢，就是如果说你运行在云上面，它可能会有很多的时间上的感知，其实是会比较呃就是难以去就是减少的，
因为你在本地的Agent运行很快，那我们怎么样去啊提升这个速度？
那其实可能换一个更快的模型，是不是一个更好的方式呢？
这也是一个问题啊。
第三个的话，就是因为我们现在每个人都有更多的output，所以review就是说审核这个PR也变成了瓶颈，
那大家渐渐的就会用Agent去审核PR。
那用什么样的模型harness或者说prompt去审核PR呢？
也是我们最近在研究的一个问题。
然后最后的话，呃最后最后是什么来着？
哦，OK，好像差不多就这些。
哦，cost，对，cost也是一个呃大家可能会思考说，哎，我用越来越多的Agent花这些cost，
究竟能不能达到我的效果啊？
是不是应该换一个模型？
这也就是为什么我会做这个实验的初衷。
其中第一个事情就是别人的leaderboard，或者说别人的这个benchmark，
并不一定真的是你在自己做这个工作的时候能够去直接切换的。
比如说他用的Ripple和我们这么多年自己搭建的这个，比如说整个contacts是不一样的。
比如说我们的这个Agent也不一样啊，harness也不一样，甚至是我们的呃比如说可能真正做的事情，
很多时候你有一大半事情并不是说你是生成代码，而是说你怎么样让这个代码能够达到呃产品上线的这个quality。
那我们用Agent去解决这个过程中，其实有很多的任务是非常的固定的，比如说像是review这个代码，或者像是fix这个CI，
或者甚至是小到我从一个代码成为一个PR，
然后我要在它的比如说PR description，就是说是那个呃具体你这个PR做了什么事情，为什么做这个事情，
你有测什么东西，这东西其实都是人与人之间交互的一个桥梁。
我们怎么样把这个桥梁能够搭的更好，也是能够促进这个组织架构生长一个很重要的地方。
如果说所有人的PR都只有一句话去解释，大家并不理解这个PR在干什么的话，呃其实是会一个就是增加review时间的过程。
所以我们希望是能够做得很好。
那么像我刚才讲的，就是说我们怎么样能够把这个流程分成这么多步，然后通过一个replay的方式，
然后通过一个呃LMS chart去进行它的评分，然后最后的话，我们就可以就是评判出来我们到底是改模型、改harness，
还是呃改其他东西啊。
那我现在剧透一下，其实最后我们发现模型和harness都不是真的要改的东西，而是很多时候你一旦开始做了评测，
你就会发现其实你代码中本身很有很多东西是可以改的，你这个流程上是可以改的，甚至是因为我做了这个slides，
或者说我今天要讲这个东西，然后我去做这个实验的时候，发现有很多low hanging fruit，就是说呃很容易就做到的事情，
然后结果最后就有很多的效果。
所以说当你试了之后，你才会发现啊，你可能真的不需要训一个模型就可以做到很好的这个效果。
然后每次的话，你也就是只需要呃固定的，这个是做实验的一种方式啊，就很很常见，
就是你只需要改一个变量，你就可以确定是说你是要改harness呢，还是模型呢，还是改其他东西。
然后三个例子，我刚才其实讲过了呃几个，第一个是PR的description，
就是具体的描述；第二个是怎么样审核代码；第三个是怎么样fix修复我们的CI；然后第一个例子就比较小，呃我快速的带过，就是这个PR呢，
我们其实会呃真的给别人看的时候，会有一个人类的描述和一个Agent生成的一些描述。
那么我们有一个呃语言模型去专门做一个PR生成描述的一个工作流。
为什么呢？
因为你的PR可能一直在变，你可能今天让Agent做了A，明天让Agent做了B，你可能说我们都放到一个PR，它可能一直在变，
我们需要做的事情是人写的那段话要维持，就因为我们希望就说人还是最后有一些judgement。
但是Agent能生成的东西呢，是要保持，但是如果说我有一些PR，它比如说测试的结果，我也希望能够放进去，
结果最后的结呃发现其实我即使换了模型，换了harness，换了真正的这些prompt，也没有什么变化，
然后很多的问题其实发生在我丢给它的数据的问题，结果发现code里面有很多的小bug，
比如说当你这个PR的描述太长的时候，你最后给它的东西可能会并不是你真的能够用上的东西，于是它会漏了很多东西。
所以通过这个测试，我发现只要修一些bug，基本上你不用换任何的模型，或者说是prompt就可以做得非常好。
然后第二个例子呢，是code review，呃这个我要讲的其实是说测试本身比测试的结果更重要，
就是当你发现你测试的数据集，我不知道这个能不能按，就是呃让左边那个视频发一，呃就是叫怎么说，左边那个视频按一下，看能不能动起来。
对，就是说总的来说，就是我们发现在收集了那么多数据的情况下，真正的能用的并不多，所以说真正能够判断数据好不好用，
这个过程可能是我跟呃我们这个呃做实验的Agent聊得最多的事情。
比如说像是一个code review，
你会发现如果说你要把它重放一遍，呃有可能这个code review本身有另外的人或者说Agent在上面留了更多的code review，
那你重放的过程中，你这个Agent可能会受到那些后来的signal的影响。
那其实它就不是一个很好的case，或者说可能会这个PR的呃就之后会有新的一些呃人教了一些新的这个change，
它也会影响到这个PR。所以说我发现花的更多时间是研究这个评测集该怎么样呃选出来。
然后我们最后的结果就是，如果说当我们保证说一个呃prompt是一个optimal的情况下，
并且它的harness是我们比较通用的情况下， 其实在这个情况下，
DeepSeek V4呃.1的这个flash都已经能够接近opus的这个效果。
然后我们会发现opus max会花非常多的钱，但是它真正能够catch住的东西是有多重要呢？
呃进行了一些人类审查之后，发现其实可能并不重要。
所以说与其说我们用呃opus max不如直接用opus，与其用opus不如直接用DeepSeek的flash，所以说这个结果也是比较出乎我意料的。
然后第三个例子呢，就是刚才说的fix CI，呃这个我可以快速跳过。
然后同样的也是说，当我们fix CI，它的结果是非常好确定的，就是说你CI到底是过了还是没过，这个时候如果你把Agent放在那边的话，
其实质量都差不多，因为他们都会最后把它跑过，对吧？
所以它有一个很好的验证，其实是你对于一个Agent harness呃最有最提效最多的地方。
但是可能区别就是在于opus，因为它可能有的时候一变就过，然后但是你其他模型可能需要去不断的反复的尝试，
所以它会花很多很多的时间，甚至有可能会浪费你的，比如说你的这个沙盒呃运行的时间，有可能你会需要去共享你的沙盒。
那么它它究竟是怎么回事呢？
因为我们现在跑在云上，所以说我可以分析它很多的trace，最后会发现其实这些open weight呢，
呃大部分时间都在呃就是思考的更多，它需要可能有更多的这些thinking trace才能解决这个问题，
它有更多的reasoning。
然后opus呢，可能真的就是属于很快就能得到这个结果，甚至它会呃就是减少它自己对于CI的retry。
然后这个可以略过，这个呢，
呃也可以略过。
然后就讲说呃这个事，就是当我们发现刚才这个结果之后，该做什么事呢？
其实不应该直接放弃，应该说怎么样去通过呃刚才结果去hue climb，就是说我们怎么样去真正的去提升这个系统，
并且让我们这些open weight的model在你这个使用场景下去能够保证质量的情况下，并且去减少这个时间。
那么后来发现其实你可以不需要全部跑这些测试，你可以不用去思考那么多，也可以得到这个结果。
最后最后就是法律，其实我们做benchmark的思路和我们最后代码做benchmark的思路都很像，
就是我们需要去思考评测集是什么样的，需要去做这个呃就是怎么样去呃评分，然后甚至是能够有自己的数据，自己的这个任务来衡量呃，
然后并且能够让这个open weight在不断的尝试中去追上来。
它可能最后你差的不是模型，不是harness，差的就只是说你有没有花这个时间精力去把你这个流程给优化。
所以你要相信你自己公司内部的这些数据的eval，而不是别人给你的这些benchmark。
呃大概就是这样。
然后最后的结果就是我大概一共花了7个小时的，总共的时间呃和Agent交流，然后花了大概7,000美元。
但是我预计可能可以给公司每个月省下上万美元，大概是这么回事。
哦，还有问题啊。
有问题吗？
不是，是这一个session run experiment加上所有spectral run。对，spectral是单独的事情。
好的好的。呃谢谢Joy。

## English

Next, please welcome Joy Wang from Harvey.
Joy will share insights from more than 10,000 agent pull requests at Harvey. Please welcome Joy.
Hello, everyone.
Let me first see how this works.
First, a quick introduction. I’m Joy Wang—my Chinese name is Wang Zhongyu—and I’m from Harvey.
Harvey is a legal AI company based in Silicon Valley. We’re probably one of the more innovative companies focused on a specific industry to emerge in recent years.
Today, I’ll share some of what we’ve learned from our internal work, along with a few personal takeaways from my roughly three years at the company.
We’ve gone from building for lawyers to building for our internal teams, and ultimately, what we learn will feed back into the products we offer our clients.
I really agree with the point made earlier: creating is a great way to learn and to share what you know.
And using AI to create makes it even easier to express your ideas.
This talk is an example. AIE gave me the opportunity to create something, so about 20 days ago, I started thinking about what kind of presentation I wanted to give.
Then I started running some experiments with an agent, and I’ll share the results with you today.
I’ll tell you how much time and money I spent, how much it could save the company, and share a few tips along the way.
How should I put it—some insights.
Right, let me see.
Okay, first, let’s talk about what Harvey is.
Harvey mainly builds AI for the legal industry, and…
Right now, our vision for legal AI is that an agent can work directly on a case analysis.
It can work with all the relevant context, and we’ve also benchmarked it across a range of legal tasks.
We’ve created evaluation datasets. We started with Big Law Bench in 2024, and this year we developed Legal Agent Bench.
It’s mainly designed for agents that run for extended periods.
We’ve also done some post-training on open-weight models.
Including models like GLM and Kimi K3.
And when we were doing this training on external models, uh…
We also used these open-weight models for some internal experiments.
Today, I’ll walk through a few specific examples and share what I learned from our internal experiments.
First, I want to talk about a project I worked on this year called Specter. It’s an internal agent at Harvey. So why did we build an internal agent?
Earlier this year, coding agent harnesses became remarkably capable. But there were two problems I still hadn’t seen anyone solve.
And with the cost of building something yourself getting so low, I started working on two things internally.
First, I wanted people to be able to collaborate with an agent together in Slack, the tool we already use to work with each other.
Traditionally, you’d have an agent do some work, then hand your colleague the finished slide deck or pull request.
What your colleague gets is just the final snapshot. They don’t see the full story of how the agent got there.
What I wanted was for everyone to have all the context from the agent right there in our discussion.
That way, multiple people can work with one agent and agree on the outcome.
So people could use it in Slack, on the web, or on their phones—or set up automations to get the work done.
Today, more than 500 people at the company actively use the product, and it’s helped produce around ten thousand pull requests.
We also used the outcomes of those tens of thousands of pull requests to build the evaluation dataset we use today.
So what does the traditional workflow for a pull request look like?
Someone might start in Slack by saying, “Hey, I want to get this done,” or a product manager might bring in a product request from a customer.
We can use the agent throughout the whole process, from the initial product design to the final engineering delivery and even testing and iteration.
And even launch it—all starting right from Slack.
But a pull request isn’t the end of the process. We may need to keep fixing the CI checks.
CI stands for continuous integration, which means we may need to run some tests.
Then we need to determine whether the PR improves the product overall or introduces any bugs.
We’ve now automated much of this, and both the harness and the model are interchangeable.
So from the beginning of a task to the very end, we can replay the entire workflow.
So this standardized workflow becomes an evaluation case that we can use as part of a benchmark.
Right, that’s what I was saying earlier: there may be some differences between an agent running locally and one running in the cloud.
Most of our actual work happens in tools like Slack, GitHub, and Linear, so we might also think about…
If we bring the agent sandbox into the environment where we actually work, how can we make the agent run more effectively?
Another side effect of having a cloud-based agent is that…
We also end up with more evaluation data. For agents people run locally, we can capture their context and reasoning traces…
…would otherwise be lost.
But once we have an agent everyone can collaborate on, we can collect that data online. And because it’s internal data, we can use it to run better experiments.
Of course, after working on this for several months, we’re facing some new challenges. For one thing, a new model comes out every few weeks.
So do you adopt each new model, test it yourself, or trust the public benchmarks?
This is something we’ll probably spend more and more time thinking about. For example, new models are coming out from DeepSeek and Qwen.
Should I adopt them right away, wait a bit, or run my own evaluations? What’s the best approach?
That’s something I’d like to talk about later today.
Second, if you’re running it in the cloud, there can be a lot of latency that’s hard to reduce.
A local agent runs much faster, so how can we improve the speed of the cloud-based one?
Would switching to a faster model be a better approach?
That’s another question.
Third, now that everyone is producing more output, reviewing pull requests has become a bottleneck.
So people will gradually start using agents to review pull requests.
What model, harness, or prompt should we use to review pull requests?
That’s another question we’ve been looking into recently.
And finally—uh, what was the last point again?
Oh, okay. I think that’s pretty much it.
Oh, cost—right. Cost is another thing people might think about: as I use more and more agents, the costs add up...
Will they actually deliver the results I’m looking for?
Should I switch to a different model?
That’s exactly why I started this experiment.
The first thing is someone else’s leaderboard—or, rather, someone else’s benchmark.
It doesn’t necessarily mean you can just switch models when you’re doing the work yourself.
For example, the Ripple setup they use is different from the one we’ve built over the years—our whole context is different.
Our agents are different, for example, and so is the harness. Even the actual tasks we’re doing may be different...
A lot of the time, more than half the work isn’t generating code—it’s getting that code to production quality.
When we use agents for this process, a lot of the tasks are quite routine, like reviewing code or fixing CI failures.
Or even something as small as turning a code change into a PR.
Then, in the PR description, I need to explain exactly what the PR does and why.
What you tested and things like that—they’re all ways for people to communicate with each other.
How we build that bridge more effectively is also an important part of helping the organization grow.
If everyone’s PR description is just one sentence, reviewers won’t understand what the PR does, and reviews will take longer.
So we want to do this well.
So, as I mentioned, how can we break this process down into steps and then use a replay approach?
Then we can score it using an LMS chart and, ultimately, determine whether we need to change the model or the harness.
Or change something else.
A little spoiler: we ultimately found that neither the model nor the harness was what really needed changing. Often, once you start evaluating,
You realize there’s actually a lot you can improve in your code and your workflow. Even making these slides helped me see that.
When I was preparing this talk and running the experiment, I found a lot of low-hanging fruit—things that were easy to improve.
And those small changes ended up making a big difference.
So once you try it, you may find that you can get great results without training a model at all.
And each time, you just need to keep certain things constant. It’s a very common way to run experiments.
You only need to change one variable at a time to figure out whether you should adjust the harness, the model, or something else.
Now for three examples. I’ve already mentioned a few—the first is the PR description.
The first is writing a detailed PR description; the second is reviewing code; and the third is fixing our CI. I’ll go through the first example quickly—it’s a small one. This PR...
When we actually show a PR to other people, it includes a human-written description and some text generated by an agent.
So we have a workflow where a language model generates PR descriptions.
Why is that?
Because a PR can keep changing. You might have the agent do task A today and task B tomorrow, then decide to put both in the same PR. So the PR keeps evolving.
What we need to do is preserve the human-written part, because we still want a person to have the final say.
But we also want to keep the agent-generated content. And if a PR has, say, test results, I’d like to include those too.
In the end, I found that even changing the model, the harness, and the prompts didn’t make much difference.
A lot of the problems turned out to be with the data I was feeding it. I found quite a few small bugs in the code.
For example, if the PR description is too long, what you end up feeding the model may not be what it actually needs, so it misses a lot of things.
So these tests showed me that, once you fix a few bugs, you can get very good results without changing the model or the prompts.
The second example is code review. The point I want to make is that the testing process itself matters more than the results.
When you find that your test dataset... I’m not sure if this will work, but could you click the video on the left and see if it plays?
Right. Overall, we found that even after collecting all that data, not much of it was actually usable. So the real challenge is figuring out which data is useful.
That process was probably what I discussed most with the agent we used for the experiments.
For example, take a code review.
You may find that, when you try to replay it, someone else—or another agent—has already left more review comments on the same code.
So when you replay it, your agent might be influenced by those later signals.
That means it isn’t really a good test case. Or, later on, someone might make new changes to the PR.
Those changes could also affect the PR. So I found that I spent more time figuring out how to select the evaluation set.
And our final result was that, assuming the prompt was optimal,
And with a fairly general-purpose harness, in that setup…
DeepSeek V4.1 Flash could already get close to Opus-level performance.
And then we found that Opus Max costs a lot of money—but how important are the issues it actually catches?
After a human review, we found that those issues might not actually be that important.
So rather than using Opus Max, we might as well use Opus—and rather than Opus, we might as well use DeepSeek Flash. That result was pretty surprising to me.
The third example is the fix-CI case I mentioned earlier, so I’ll go through it quickly.
Similarly, when you’re fixing CI, the outcome is very clear: either CI passes or it doesn’t. So if you put an agent on that task,
The results are pretty much the same, because they all eventually get CI to pass, right?
So having a clear way to verify the result is where an agent harness can deliver the biggest efficiency gains.
But the difference may be that Opus sometimes gets CI to pass with a single change, while other models may need to keep trying.
So it can take a lot more time and may even use up valuable sandbox runtime, especially if you have to share the sandbox with others.
So what exactly is going on here?
Because we’re running this in the cloud, I can analyze a lot of its traces. What I found is that these open-weight models…
Most of the time, they’re just thinking more. They may need longer reasoning traces to solve the problem.
They do more reasoning.
Opus, on the other hand, may get to the result much faster and even need fewer CI retries.
We can skip this one. As for this one…
Uh, we can skip this one too.
So, after seeing those results, what should we do next?
We shouldn’t just give up. We should use those results to hill-climb—to figure out how to actually improve the system.
And make these open-weight models faster for your use case without compromising quality.
Then we realized you don’t need to run all those tests or spend so much time reasoning to get the same result.
And finally, the legal side. Our approach to benchmarking was actually very similar to how we benchmarked the final code.
We need to think about what the evaluation set should look like, how to score it, and perhaps even use our own data and tasks to measure performance.
And through continuous iteration, we can help these open-weight models catch up.
In the end, the problem might not be the model or the harness. It might simply be whether you’ve put in the time and effort to optimize your workflow.
So trust evaluations based on your company’s own data, rather than benchmarks provided by others.
That’s about it.
In the end, I spent about seven hours interacting with the agent, at a total cost of around $7,000.
But I estimate this could save the company tens of thousands of dollars a month. That’s roughly the idea.
Oh, there are more questions.
Any questions?
No, that’s for this session’s experiment run plus all the spectral runs. Yes, the spectral runs are separate.
Okay, great. Thank you, Joy.

## 原文 Original

呃，下一位嘉宾有请Harvey的Joy王。
Joy的分享内容是关于Harvey内部的上万次Agent PR，有请Joy老师。
大家好。
我先看一下怎么用。
呃，首先自我介绍一下，啊，我叫Joy，然后中文名叫做王仲宇，然后是啊，来自Harvey，
Harvey是在美国硅谷的一家啊法律AI的公司，算是最近几年可能做垂类里面一个比较啊，怎么说呢，就是比较前沿的一个公司吧。
今天主要分享其实是来自一些内部的实践，然后也可以给大家讲一讲我的一些心得体会啊，在公司做了大概可能做了三年吧，
然后主要的话也是从给律师服务到给内部用户服务，然后最后的学习的经验可能最后还是会回归到我们的客户。
啊，其实非常同意刚才啊，就是啊的那个观点，就是创作是一个很好的一种方式去学习，包括去啊输出你的一些东西，
然后用AI去进行创作的话，其实是更好去让你把自己的想法能够啊，就是表达出来。
像我今天做这个创作也是因为AIE这个契机，然后可能从比如说啊，大概20多天前，然后开始去研究我到底要做一个什么样的演讲，
然后就开始跟Agent一起去做一些做一些experiment，所以说今天最后的这些结果我也会给大家讲一讲，
我花了多长时间，花了多少钱，然后甚至能为公司省多少钱，然后也给大家啊有一些呃小的一些祈祷。
怎么说，启发。
对，然后我看看，
OK，啊，先来说Harvey什么。
Harvey的话，我们主要是给法律做，就是AI的，然后啊，
现在的话其实我们对于一个法律AI的一个想法就是说Agent其实是可以直接在一个案件分析里面展开工作，
他可以带着所有的这些contacts啊，然后我们也针对其实所有的法律的一些场景做过一些benchmark，
就是说做一些评测集，然后从比如说24年的时候，我们就开始做叫做Big Law Bench，甚至到今年的话，我们可能做了Legal Agent Bench，
它它主要解决的是这些啊非常长时间运行的一些Agent。
那我们也进行了一些，比如说open weight model的一些post training，
包括像GLM啊或者Kimi K3这些。
那我们在做外部这些training的时候，呃，
我们也相当于用了这些open weight model，然后做了一些内部的尝试。
那我们今天主要就是讲的几个啊具体的案例，然后在我们这个内部的尝试里面，我都学到了些什么东西啊。
首先我今年做的一个项目叫做Specter，它是Harvey内部的一个Agent，那为什么我们要做一个内部的Agent呢，
其实可能从今年早期大家会发现Coding Agent harness都变得非常厉害，但是我觉得有两个事情我一直都没有看到别人去解决，
然后自己做一个东西其实cost变得非常低的情况下，那我就开始在内部着手做两件事情。
第一个就是大家可以都在Slack，就Slack是大家协作的工具，然后去进行多人和一个Agent的协作，
因为传统意义上所有人都会拿Agent去做一些事，然后最后你把一个PPT或者PR交给你的同事的时候，
同事拿到的东西是一个最后一个缩影，它并不知道所有的，比如说这个Agent背后的故事。
然后我希望的呢，其实是大家都能够把啊Agent就是所有的这些contacts一起在我们的讨论中。
于是多个人可以跟一个Agent协作完之后，这Agent的结果是所有人都各可以同意的啊，
所以说大家可以在Slack啊网页啊手机啊，或者说身呃做一些自动化，然后让这些呃活就把它做完了。
那我们最后这个产品呢，基本上现在公司可能有个啊就500多人都在非常actually用，然后也是产生了大概上万个PR啊，
我们也通过根据这些上万个PR得到的一些结果啊，成为了我们现在可以用的评测集。
那传统意义上一个PR是怎么经过，就是说一个流程呢，
就是说大家可以在Slack里面啊开始说，哎，我要做这个事，或者说一个啊PM他有一个产品的需求，可能是从客户那边来的，
我们就可以把这个Agent从啊最终的成啊最初的产品设计，到啊最后的比如说engineering的交付，甚至到我们的测试迭代，
然后上线，可能都可以直接从Slack里开始啊。
但是一个PR它并不是一个我们最后结结束的地方啊，我们其实也需要可能一直去修那个CI，
CI就是continuous integration，就是说我们可能会需要run一些test，
然后知道说这个PR究竟是给整个产品是带来一个正向的东西，还是说它会有一些呃就带来一些错误的东西。
那其实这个的话，我们都是呃现在很非常自动化，然后因为harness和模型都是相当于你的可以替换，
所以说从一个task最开始到最结束，呃我们这个固定的流程其实都是可以重放的。
那这个固定流程就变成了我们相当于的一个evaluation的case，就是我们可以用它作为一个评测集。
对，这是我刚才讲的，就是说从一个本地的Agent到一个啊在云端的Agent，它可能会有一些区别。
那我们真正的工作呢，其实都是呃在比如说Slack啊GitHub Linear上面做，然后我们可能也会想说，
如果说我们把这个Agent沙箱带到我们呃这个工作运行的环境里，怎么能够更好的去让这个Agent运行。
于是另外的一个side effect，就是说当我们有了这个本呃云端的Agent之后，
我们其实也用了拥有了各更多的评测集啊，本身大家可能在本地跑的这些Agent，最后这些啊Agent的contacts啊thinking traces啊，
都不见了。
但是如果说我们一旦有了这么一个Agent，大家都可以去协作的情况下，这就成了一个我们可以在啊线上去收集的一些数据，并且是内部数据，我们可以更好去做一些实验。
当然现在其实我们做了这么多个月之后，会面临一些新的问题，比如说第一个问题是新的模型没几周都会发布一个，
那你到底是上这些新的模型呢，还是说你要测一遍呢，还是说相信这些公开的benchmark呢？
这其实是一个呃大家可能会花越来越多时间去思考的，就是比如说我们现在新的，比如说DeepSeek啊或者千万都有新模型出来了，
我是不是应该马上去上呢，还是说应该等一等呢，还是说应该自己做评测呢，该怎么做呢？
这可能是我今天想之后讲的啊。
第二个呢，就是如果说你运行在云上面，它可能会有很多的时间上的感知，其实是会比较呃就是难以去就是减少的，
因为你在本地的Agent运行很快，那我们怎么样去啊提升这个速度？
那其实可能换一个更快的模型，是不是一个更好的方式呢？
这也是一个问题啊。
第三个的话，就是因为我们现在每个人都有更多的output，所以review就是说审核这个PR也变成了瓶颈，
那大家渐渐的就会用Agent去审核PR。
那用什么样的模型harness或者说prompt去审核PR呢？
也是我们最近在研究的一个问题。
然后最后的话，呃最后最后是什么来着？
哦，OK，好像差不多就这些。
哦，cost，对，cost也是一个呃大家可能会思考说，哎，我用越来越多的Agent花这些cost，
究竟能不能达到我的效果啊？
是不是应该换一个模型？
这也就是为什么我会做这个实验的初衷。
其中第一个事情就是别人的leaderboard，或者说别人的这个benchmark，
并不一定真的是你在自己做这个工作的时候能够去直接切换的。
比如说他用的Ripple和我们这么多年自己搭建的这个，比如说整个contacts是不一样的。
比如说我们的这个Agent也不一样啊，harness也不一样，甚至是我们的呃比如说可能真正做的事情，
很多时候你有一大半事情并不是说你是生成代码，而是说你怎么样让这个代码能够达到呃产品上线的这个quality。
那我们用Agent去解决这个过程中，其实有很多的任务是非常的固定的，比如说像是review这个代码，或者像是fix这个CI，
或者甚至是小到我从一个代码成为一个PR，
然后我要在它的比如说PR description，就是说是那个呃具体你这个PR做了什么事情，为什么做这个事情，
你有测什么东西，这东西其实都是人与人之间交互的一个桥梁。
我们怎么样把这个桥梁能够搭的更好，也是能够促进这个组织架构生长一个很重要的地方。
如果说所有人的PR都只有一句话去解释，大家并不理解这个PR在干什么的话，呃其实是会一个就是增加review时间的过程。
所以我们希望是能够做得很好。
那么像我刚才讲的，就是说我们怎么样能够把这个流程分成这么多步，然后通过一个replay的方式，
然后通过一个呃LMS chart去进行它的评分，然后最后的话，我们就可以就是评判出来我们到底是改模型、改harness，
还是呃改其他东西啊。
那我现在剧透一下，其实最后我们发现模型和harness都不是真的要改的东西，而是很多时候你一旦开始做了评测，
你就会发现其实你代码中本身很有很多东西是可以改的，你这个流程上是可以改的，甚至是因为我做了这个slides，
或者说我今天要讲这个东西，然后我去做这个实验的时候，发现有很多low hanging fruit，就是说呃很容易就做到的事情，
然后结果最后就有很多的效果。
所以说当你试了之后，你才会发现啊，你可能真的不需要训一个模型就可以做到很好的这个效果。
然后每次的话，你也就是只需要呃固定的，这个是做实验的一种方式啊，就很很常见，
就是你只需要改一个变量，你就可以确定是说你是要改harness呢，还是模型呢，还是改其他东西。
然后三个例子，我刚才其实讲过了呃几个，第一个是PR的description，
就是具体的描述；第二个是怎么样审核代码；第三个是怎么样fix修复我们的CI；然后第一个例子就比较小，呃我快速的带过，就是这个PR呢，
我们其实会呃真的给别人看的时候，会有一个人类的描述和一个Agent生成的一些描述。
那么我们有一个呃语言模型去专门做一个PR生成描述的一个工作流。
为什么呢？
因为你的PR可能一直在变，你可能今天让Agent做了A，明天让Agent做了B，你可能说我们都放到一个PR，它可能一直在变，
我们需要做的事情是人写的那段话要维持，就因为我们希望就说人还是最后有一些judgement。
但是Agent能生成的东西呢，是要保持，但是如果说我有一些PR，它比如说测试的结果，我也希望能够放进去，
结果最后的结呃发现其实我即使换了模型，换了harness，换了真正的这些prompt，也没有什么变化，
然后很多的问题其实发生在我丢给它的数据的问题，结果发现code里面有很多的小bug，
比如说当你这个PR的描述太长的时候，你最后给它的东西可能会并不是你真的能够用上的东西，于是它会漏了很多东西。
所以通过这个测试，我发现只要修一些bug，基本上你不用换任何的模型，或者说是prompt就可以做得非常好。
然后第二个例子呢，是code review，呃这个我要讲的其实是说测试本身比测试的结果更重要，
就是当你发现你测试的数据集，我不知道这个能不能按，就是呃让左边那个视频发一，呃就是叫怎么说，左边那个视频按一下，看能不能动起来。
对，就是说总的来说，就是我们发现在收集了那么多数据的情况下，真正的能用的并不多，所以说真正能够判断数据好不好用，
这个过程可能是我跟呃我们这个呃做实验的Agent聊得最多的事情。
比如说像是一个code review，
你会发现如果说你要把它重放一遍，呃有可能这个code review本身有另外的人或者说Agent在上面留了更多的code review，
那你重放的过程中，你这个Agent可能会受到那些后来的signal的影响。
那其实它就不是一个很好的case，或者说可能会这个PR的呃就之后会有新的一些呃人教了一些新的这个change，
它也会影响到这个PR。所以说我发现花的更多时间是研究这个评测集该怎么样呃选出来。
然后我们最后的结果就是，如果说当我们保证说一个呃prompt是一个optimal的情况下，
并且它的harness是我们比较通用的情况下， 其实在这个情况下，
DeepSeek V4呃.1的这个flash都已经能够接近opus的这个效果。
然后我们会发现opus max会花非常多的钱，但是它真正能够catch住的东西是有多重要呢？
呃进行了一些人类审查之后，发现其实可能并不重要。
所以说与其说我们用呃opus max不如直接用opus，与其用opus不如直接用DeepSeek的flash，所以说这个结果也是比较出乎我意料的。
然后第三个例子呢，就是刚才说的fix CI，呃这个我可以快速跳过。
然后同样的也是说，当我们fix CI，它的结果是非常好确定的，就是说你CI到底是过了还是没过，这个时候如果你把Agent放在那边的话，
其实质量都差不多，因为他们都会最后把它跑过，对吧？
所以它有一个很好的验证，其实是你对于一个Agent harness呃最有最提效最多的地方。
但是可能区别就是在于opus，因为它可能有的时候一变就过，然后但是你其他模型可能需要去不断的反复的尝试，
所以它会花很多很多的时间，甚至有可能会浪费你的，比如说你的这个沙盒呃运行的时间，有可能你会需要去共享你的沙盒。
那么它它究竟是怎么回事呢？
因为我们现在跑在云上，所以说我可以分析它很多的trace，最后会发现其实这些open weight呢，
呃大部分时间都在呃就是思考的更多，它需要可能有更多的这些thinking trace才能解决这个问题，
它有更多的reasoning。
然后opus呢，可能真的就是属于很快就能得到这个结果，甚至它会呃就是减少它自己对于CI的retry。
然后这个可以略过，这个呢，
呃也可以略过。
然后就讲说呃这个事，就是当我们发现刚才这个结果之后，该做什么事呢？
其实不应该直接放弃，应该说怎么样去通过呃刚才结果去hue climb，就是说我们怎么样去真正的去提升这个系统，
并且让我们这些open weight的model在你这个使用场景下去能够保证质量的情况下，并且去减少这个时间。
那么后来发现其实你可以不需要全部跑这些测试，你可以不用去思考那么多，也可以得到这个结果。
最后最后就是法律，其实我们做benchmark的思路和我们最后代码做benchmark的思路都很像，
就是我们需要去思考评测集是什么样的，需要去做这个呃就是怎么样去呃评分，然后甚至是能够有自己的数据，自己的这个任务来衡量呃，
然后并且能够让这个open weight在不断的尝试中去追上来。
它可能最后你差的不是模型，不是harness，差的就只是说你有没有花这个时间精力去把你这个流程给优化。
所以你要相信你自己公司内部的这些数据的eval，而不是别人给你的这些benchmark。
呃大概就是这样。
然后最后的结果就是我大概一共花了7个小时的，总共的时间呃和Agent交流，然后花了大概7,000美元。
但是我预计可能可以给公司每个月省下上万美元，大概是这么回事。
哦，还有问题啊。
有问题吗？
不是，是这一个session run experiment加上所有spectral run。对，spectral是单独的事情。
好的好的。呃谢谢Joy。
