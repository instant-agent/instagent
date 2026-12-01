# 走出试点：如何管理第500个AI Agent
# Beyond the Pilot: Managing Your 500th AI Agent

讲者 Speaker：Andy Wang
时间 Time：2026-11-05 14:22–14:40（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

呃下一位嘉宾，我们有请Dify的Andy王分享的内容是走出视点，如何管理第500个AI agent。有请。
哎，Andy老师。
好，谢谢啊。
我们这场会议实际上会用英语进行，呃，
我先用中文交代几项会务安排。
有点尴尬，就是呃Dify已接受这一个呃邀请演讲的时候，
因为好像我们团队认为AI engineering一向都是在呃北美活动的，所以我们所有的物料，包括Steve speaker，
都是都都是选的，都是用讲英文的。
呃可是现在看起来好像大部分都是讲讲呃讲中文的，呃 Sorry, 我的中文不够好，
没有办没有办法很流利的呃把整个把把这个整个presentation用中文，所以我就继续用英文了。
我是王安迪，Dify 的首席营销官。
我负责公司的全球市场推广。今天我们要讨论的是：如何走出试点阶段，管理好您的 500 个智能体。
如果你参加过不少 AI 大会，就会听到大家讨论各种话题。
你会反复听到一个话题：从试点走向正式上线有多难，尤其是对 Dify 所在的企业级软件领域而言。
但我今天不是来谈从试点走向正式上线有多难的。
我今天要谈的是：成功上线之后，会发生什么。
正式上线之后，如果想进一步扩大规模，又会面临什么？
你看，当你构建第一个智能体时，
你只想证明这项技术行得通。
你希望这个智能体具备推理能力。
你希望结果准确。
你希望它能快速达到预期标准。
光是成功上线，就已经是一场胜利了。
你也很开心。
但如果你有500个智能体，会发生什么呢？
只有一个智能体时，如果出了问题，想知道发生了什么，你只要去问开发它的人就行了。
你只要这么做就行了，就这么简单。
当你有500个智能体时，
而你使用的某个底层大语言模型更新后，其中一个知识库也发生了变化，这时候你该问谁呢？
那不是人类具备的能力。
要解决这个问题，你得有一个智能体管理平台。
所以下一页会介绍 Dify 是谁，以及为什么我们有资格讨论这个话题。
这是整份演示文稿中唯一一页介绍 Dify 的幻灯片。
Dify 是一家有中国背景的公司，所以在座很多人可能早在我们还做智能体构建平台的时候就认识我们了。
如今，你们可以看到，我们已经具备了各种能力，正在发展成为一个智能体管理平台。
我们最初扎根于开发者社区。
我们在 GitHub 上获得了 15 万颗星。
全球已部署约 200 万个基于我们平台的智能体和工作流。
如今，超过 50 家《财富》世界 500 强企业在企业环境中使用 Dify。
嗯，如果看一下底部展示的我们的发展历程，你会发现，它与我们这个领域生成式 AI 的演进轨迹非常相似。
你看，2023 年，我们就是最早探索 RAG 技术的团队之一。
到了 2024 年，我们开始为客户构建智能体。
和其他人一样。
大约一年到一年半前，大家谈论的都是“智能体工作流”，也就是 AI 编排。
正是在那段被称为“LLM Ops”的时期，Dify 真正打响了知名度。
不管你怎么称呼这个领域。
而如今，我们已全面聚焦于我们所说的“智能体管理”。
这个消息刚刚出炉，所以我还没来得及把它放进演示文稿里。
不过，如果你关注 IT 行业分析机构 Gartner，就会知道他们上周刚发布了首份 AI 智能体管理平台魔力象限报告。
Dify 很荣幸入选了这份魔力象限报告。
嗯，这是我们第一次入选魔力象限。
这对任何科技公司来说都是一个里程碑。
我们非常自豪：不仅是唯一一家入选的中国背景厂商，也是仅有的三家入选该魔力象限的生成式 AI 初创公司之一。
那么，为什么我们今天要来讨论如何构建第 500 个智能体，以及这时面临的问题有什么不同呢？
因为我们确实有客户已经达到了这个规模。
我是两天半前到上海的。
过去两天，我一直在与几家位于中国的 Dify 客户见面。
这些客户都是跨国企业。我们粗略统计了一下，发现每家企业平均拥有超过 2,000 个智能体。所以，大规模部署智能体已经成为现实。
那么，要真正管理好 500 个、1,000 个智能体，你需要做些什么？
你需要具备以下四点。
这四项能力。
你得能够构建这些智能体。
你得能够运营这些智能体。
你得能够对这些智能体进行治理。
你还得能够持续优化这些智能体。
先说构建。我想大家都知道构建智能体是什么意思，对吧？
但构建第一个智能体和构建第 500 个智能体，根本不是一回事。大家想想看。
当你已经有 500 个智能体时，你还会那么在意第 501 个智能体构建得有多快吗？
不，其实不是。
其实不太在意。
你真正关心的是，你构建的第 501 个智能体可能根本不是一个新的应用场景。
它可能是……
优化。
刚起步的时候，优化根本还不是你需要考虑的事。
当你的预算只有五千、一万美元时，谁会在意优化呢？
谁会在意让它运行速度提高 2% 呢？
但当你的预算大得多时，我认为优化的重要性将超过其他三大支柱加起来。
眼下的问题是，大家讨论 AI 智能体时，几乎只关注如何构建。
大家都在讨论：“我们该怎么构建智能体？”
我们怎样才能构建更多智能体？
我们怎样导入别人构建的智能体？”
但另外三大支柱同样重要。
我想用 Dify 客户的真实案例，来说明为什么这些方面如此重要。
不过，这些案例都不太能让我们的客户脸上有光，所以我们就不点名了，好吗？
我们接下来要讨论的是……
面临的挑战。
说到运营，我想我前面提过，大规模运营管理的关键在于变更管理。
我之前讲过，如果你只有一个智能体，发生变化时，你会想知道哪里变了。
你会想采取相应的措施。
问问构建它的人就行了，没别的。
我们有一位客户，身处他们那个行业。
他们的业务遍及50个国家，其中一个国家修改了数据隐私法。
新的数据隐私法要求他们调整知识库和数据的处理方式。
他们甚至不知道该从哪里着手。
顺便说一下，这就是我们的一位客户。
他们甚至不知道从哪里着手，因为他们有数千个智能体，却看不到每个智能体分别使用哪个知识库。
他们不知道哪些知识库包含受该国法律变更影响的数据，因为他们连这些智能体在哪里运行都不清楚。
所以，为了应对这个挑战，我们六个月前就开发了这些功能。这也让大家看到，到了那样的规模，会面临什么样的问题。
没人知道，也没有明确的负责人。
某个智能体没有明确的负责人。
我的意思是，事实上，到了那样的规模，
当初开发它的人可能都已经不在你们公司了。
这就是残酷的现实。至于它现在到底在哪里，你可能也不清楚。
那么，你们该如何掌握并管理这些信息呢？
治理至关重要。
举个例子，在美国，我们有一家客户，是一所大型县立公共图书馆，
而且他们在找到我们之前，就已经非常娴熟地运用人工智能了。
他们已经自行搭建了一套解决方案，而且用起来很得心应手。
他们有一个应用场景，我们称之为“AI 图书管理员”——不过，这其实不是他们自己的叫法。
我们就是这么称呼它的。
但说到底，它就是一位“AI 图书管理员”，而且做得非常出色。
它全天候提供服务。
无需预约。
告诉这位 AI 图书管理员你想读什么样的书，
或者你想看什么样的电影。
它就会给你推荐。
所以，当他们带着这个问题来找我们时，我们说：
“问题出在哪儿？
“这有什么问题？看起来运行得挺好的啊。”
他们说：
“不，你看，他们花了很多精力追踪、检查审计记录，发现它有 90% 的时候都完全按预期运行。”
“但还有 10% 的时候，搜索效果很差，结果也不靠谱。”
他们私下向我们透露了这一情况，所以我们不便透露他们的名字。而这 10% 的搜索，问的是诸如“怎么杀人？”之类的问题。
明白吗？
现在，想象一下，有一天——尤其是在美国这样的国家，
你被告上法庭，必须解释为什么你的 AI 图书管理员向下一个连环杀手推荐了相关资料。天哪。
这可不妙。
所以他们找到我们，说：“我们需要一个系统，至少——至少——能留下完整的审计记录，准确记录用户向智能体提了什么问题，以及发送给大语言模型的内容，
模型返回了什么回复。更重要的是，还得设置安全防护措施。”
这就是为什么如今的 Dify 更像是智能体的标准作业流程，也就是 SOP。
说到优化，前面提过，预算小的时候，其实没那么需要优化。
我想，Dify 的一些大客户开始为我们这个领域单独编列 AI 预算，规模大约在数百万到数千万美元。
到了这个阶段，优化就至关重要了。
优化准确率。
优化成本。
优化响应时间。
我们昨天拜访的一位客户透露，他们最初把 Diffie 和另外两套方案并行运行，几乎是在做三方对比——我都不知道该怎么用英语形容，就是……
就像三匹马在赛跑，懂吧？
参赛的三匹马分别是 Dify、Gemini，还有人工，好吧？
他们就是让这三种方案相互比拼，看看哪一种真正管用。
所以从成本的角度来看，
嗯，无论是大语言模型方案，还是智能体编排方案，成本都低于人工。这一点是确定的。
但准确率就完全不一样了。
你看，这些因素在你开发最初几个智能体的时候——宽泛点说，前 10 个、前 20 个——其实没那么重要。
真的没那么重要。
但这些恰恰是我们需要考虑的事。我们刚举办了第一场欧洲用户论坛，算是一场小型的用户大会。
欧洲地区所有主要客户都参加了这场活动。
他们说，我刚才提出的这些问题，在试点阶段他们一个都没考虑过。
这些根本不是他们当时关注的问题。
但真正做到那样的规模时，这些问题就成了更大的挑战。
所以，两周前我们在德国举办的欧洲用户论坛，主要有以下三点收获。
提前规划。
很多客户在开始使用 Dify 或其他智能体管理平台、智能体开发工具、AI 应用时——先不说 Dify，任何这类工具都一样——
他们觉得，规模化是很久以后的事，真的还早得很。
但事实并非如此。所以，得提前考虑规模化的问题。
假设一家公司有两千到五千名员工，那么说它有十个业务部门，应该不算离谱。
十个业务部门。
假设每个业务部门开始着手构建智能体，第一个月各做出一个。这很合理，对吧？
这就有一个智能体了。
那到了第三个月呢？
他们构建了五个智能体吗？
那到了第六个月呢？
他们已经构建了十个智能体吗？
因为现在已经不是2024年了。
我们即将迈入2027年，很多人在部署智能体时已经失败过一两次了。
他们已经付出过代价，知道自己在做什么。
你看，如果每个业务部门构建10个智能体，而你有10个业务部门，那就是100个智能体了。
接着，智能体的数量就会达到200个、500个，速度远比人们想象的快。
人们学到的第二件事是：兼容性很重要。
Dify 以前也这样——我们自己也犯过这个错。
过去，我们在构建、运营、治理和优化方面的大部分工作，都围绕着自家的智能体展开。
没错，我们也支持第三方智能体，但如果是在 Dify 中自己构建的，效果总会更好。
我们从客户那里了解到，这种情况永远不会发生。绝不会。
尤其是面向全球客户时，更是如此。
其他平台也总会有自己的智能体。
其他应用也总会有自己的智能体。
如果你是 Diffie 的一员——我就是，你也是——
如果你想成为管理所有这些智能体的平台，就必须有能力治理它们。
没有客户会接受一种只覆盖 80% 风险领域的治理策略。
而这一点，我觉得大多数人在刚开始探索时，根本不会想到。
最后一点是构建新的工作流程。
今天在座有一位来自中国的客户，他们当时是一家全球性的消费电子公司。
当时，他们根本无法沿用旧的流程来收集客户反馈。
但借助智能体，他们把七个不同的智能体串联起来：有的负责收集所有反馈，有的负责翻译，
还有的负责把反馈分发给各个团队，并重新调整任务的优先级。如果只是沿用旧流程，再往里面加上 AI，是行不通的。
这就是我们从中得到的启示。好了。
我的 15 分钟就到这里。如果大家想进一步交流，我们的中国团队就在现场，我也在。非常感谢。
好，感谢Andy。
接下来我们会有一个短暂的休息时间，大家可以稍微休息一下。然后2:40我们会准时开始接下来的分享。
大家先就座一下吧，因为刚刚可能休息时间会有点短。我们马上要接着开始了。
可以开始了。
好的。
好。

## English

Next, please welcome Andy Wang from Dify, who will speak on “Beyond the Viewpoint: How to Manage Your 500th AI Agent.” Andy, the floor is yours.
Hey, Andy.
Okay, thank you.
We're actually going to do this session in English, uh,
I'll do housekeeping in Chinese first.
This is a little awkward. When Dify accepted the invitation to give this talk...
Because our team thought AI Engineering events were always held in North America, all our materials, including the speaker materials for Steve…
…were all prepared in English.
But it looks like most people are speaking Chinese. Sorry, my Chinese isn’t very good.
I can’t deliver the whole presentation fluently in Chinese, so I’ll continue in English.
So uh I'm Andy Wang, I'm the Chief Marketing Officer for Dify.
I lead our global go-to-market, and today we are here to talk about beyond the pilot, managing your 500 agent.
See, if you go to a lot of different AI conferences, you will hear topics on.
You will hear topics reoccurring about how hard it is to go from a pilot to a production, especially for B2B software, like Dify is in.
But I'm not here today to talk about how hard it is to go from pilot to production.
I'm here to talk about what happens after you succeeded.
What happens after you get to production and you want to be able to go to scale.
See, when you build your first agent,
all you want to do is you want to prove that technology works.
You want it, you want the agent to have reasoning.
You want the um uh result to be accurate.
You want the standard up fast.
Just getting into production and it's already a victory.
And you are happy.
But what happens when you have 500 agents?
When you have one agent and something goes wrong, and you want to know what happened, all you got to do is you ask the person that built it.
All you got to do, that's all you have to do.
When you have 500 agents,
and one of your knowledge base changes because one of the underlying LLMs you use had an update, who do you even ask?
That capability is not a human one.
It is one that you have to find, you have to be able to have an agent management platform.
So the next slide is explaining who Dify is and why we're qualified to talk about this topic.
It is the only slide that we have in here about Dify.
Dify is a company with Chinese roots, so many of you may know us already from the days that we were an agent builder.
And the present day, you can see all the different things that we have and to become an agent management uh platform.
We started with our roots in our developer communities.
We have 150,000 GitHub starts stars.
We have about 2 million agents and workflows deployed worldwide.
More than 50 Fortune 500 companies today use Dify in an enterprise setting.
Um if you look at our journey on the bottom, it mimics the evolution of Gen AI as we know it in our space.
See, in 2023, we are one of the first early um uh folks to uh um for RAG technology.
And then in 2024, we were out there building agents for our customers.
Like everybody else.
And about a year, a year and a half ago, it was all about if you remember the words agentic workflow, the orchestration for AI.
And that was what really put Dify on the map when we were known as LLM ops.
Whatever you want to call the category.
And today, we're squarely in what we call agent management.
Now, this is hot off the press, so I didn't put it in my presentation yet.
But if you follow Gartner, the IT analyst group, Gartner just released for their very first AI agent management platform, Magic Quadrant, last week.
And Dify, we were very honored to be included in that Magic Quadrant.
Um it is the first time that we have been in a Magic Quadrant.
And that is a milestone for any tech company.
We're very proud, not only are we the only China origin vendor to be in there, but we're one of the only three Gen AI startups to be in that Magic Quadrant at all.
So at this point, why are we here talking about how you build your 500 agent and what the problems are different?
It's because we have customers actually at that scale.
I got to Shanghai two and a half days ago.
And the last two days, I have been meeting with different Dify customers here based in China,
but worldwide organizations, I think we did a quick count and the average number of agents each of these organizations have is about about above 2,000. So that reality is already here.
So what do you need to do to actually be able to manage 500 agents, 1,000 agents?
You need these four things.
These four capabilities.
You need to be able to build them.
You need to be able to operate them.
You need to be able to govern them.
And you need to be able to optimize.
Building well, I think everybody knows what building agent means, right?
But the difference between building your first agent and building your 500th agent is fundamentally different. Think about it.
When you have 500 agents, do you care that much about the speed that you build your number 501 agent?
No, not really.
Not really.
What you care about is that this number 501st agent that you build is probably not even a new use case.
It's probably
Optimize.
Optimize was just really not even a thing when you're starting out early in your journey.
When your budget is $5,000, $10,000, who cares about optimization?
Who cares about making it run 2% faster?
But when your budget is much larger, I think it's going to be more important than all these other three pillars combined together.
Right now, the problem is that conversation that folks out there about AI agents is overwhelmingly dominated by build.
People are just talking about, "How do we build an agent?
How do we build more agents?
How do we import other people's agents?"
But the other three pillars are as important.
I want to take real-world examples from Dify's customers to tell you why it is important.
Now, since none of these examples paint our customers in a very good light, we're not actually going to say which one they are, all right?
We're just going to be talking about.
The challenges.
When it comes to operate, I think I mentioned earlier, the key in managing at scale for operations is change management.
When something happens, I talked about earlier how when you have one agent, you want to know something changed,
you want to do something to it.
Just ask the guy that built it. That's all you need to do.
We had a customer in their industry;
one of the 50 different countries, and one of the countries changed their data privacy laws.
That data privacy law then required the knowledge basis that they have to do certain things in a different way for their knowledge basis and their data.
Well, they didn't even know where to start.
And this is one of our customers, by the way.
They didn't even know where to start because they don't even know out of their thousands of agents, they don't have a view on which one uses what knowledge base.
They don't know which of these knowledge bases had data that affected that country because they don't know where these agents are running.
So we had to—this is one of the reasons we built these capabilities six months ago—to be able to meet that challenge and that's so it kind of gives you a glimpse of when you're at that size and scale,
nobody knows. There's no owner.
There's no owner of a certain agent.
I mean, in fact, if you're at that scale,
your developer that built it might not even work for you anymore.
That's just the brutal truth. You know, in terms of where it is.
So how are you able to get that information under control?
Governance is super important.
In the example we're thinking here is in the United States, we have a customer, a large public county library,
and they—they're very—they're using AI very sophisticated before they even came to us.
They already—they already put together their own solution. They're very comfortable with it.
Their use case that they call an AI librarian, actually, that's never been their words.
We call it that.
But it is—it is what it is: an AI librarian. And it's beautiful.
It's 24/7.
No appointments necessary.
Tell this AI librarian what kind of book you want to read,
what kind of—what kind of movie you want to watch.
And it gives you a recommendation.
So when they came to us with the problem, we said,
"What's wrong?
Like, what—seems to be working great."
And they said,
"No, see, they did a—spent a lot of energy into tracing and looking at the audit trail, and they realized that 90% of the time works beau—works exactly as you expect."
But 10% of the time it's bad searches and bad results.
They privately disclosed to us, and that's why we don't name them, but these 10% are searches like, "How do you murder somebody?"
Okay?
Now, imagine one day—especially in a country like the United States,
where you're in the court of law and you have to demonstrate that your AI librarian recommended source materials for the next serial killer. Oh boy.
That's not good.
So they came to us and said, "We need a system where we are able to at minimum—at minimum—have an audit trail with exactly what the agent was asked, what was sent to the LLM,
what was the response back, but even better is you need to put in the guardrails."
And that's why Dify today operates more like an SOP, standard operating procedure for agents.
Now, to optimize, mentioned earlier about when your budget's small, it doesn't really—it's not that important to optimize.
I think we're having custom—Dify's customers are at scale are beginning to have AI budgets just for our space at about 7 digits or 8 digits US—US dollars.
And at this point, optimizing is critical.
Optimizing for accuracy.
Optimizing for cost.
Optimizing for turnaround time.
One of our customers that we visited yesterday, they disclosed that they originally ran Diffie side by side and it was almost like a comparison of three—I don't even know how to say this in English—like,
like three horses racing, okay?
So there was Dify, there's Gemini, and then there is labor, all right?
That's the three different ones that they were competing against to what—what was going to work.
So on a cost perspective,
well, both L—both LLM and agent orchestration solutions were able to beat labor. There's that.
But then accuracy was completely different.
See, these are the levers that when you're building your first one—and just be generous—your first 10 agents, your first 20 agents, it doesn't matter that much.
It really doesn't.
But these are the things that when we think about—these are the things that when we just had our first European user phone, that's like our mini user conference.
It was attended by all of our largest customers in the European region.
They said that none of these questions that I just posed was ever things that they thought about during their pilot stage.
It's fundamentally not the set of concerns.
But they've become bigger challenges than what you have to do when—when you actually reach that scale.
So the three takeaway that we just had from our European user forum in Germany two weeks ago was these three.
Plan ahead.
Many of our customers, when they start with Diffie or any agent—forget Diffie—any agent management solution, any agent builder, any AI application,
they think that scale stages come way later. Way later.
But it's not. So think about it.
If you have a typical, I don't know, 5,000-employee, 2,000-employee company, it's probably safe to say you have 10 business units.
10 business units.
And each of these business units, let's say they start building one—they build one agent in their first month. That's pretty reasonable, right?
That's one agent.
What about in the month three?
Have they built five agents?
What about month six?
Have they built 10 agents?
Because this is not 2024.
This is—we're going into 2027 where many people have already failed their agent deployment once or twice.
They've already paid the price. They know what they're doing.
See, if you build 10 agents per business unit, and you have 10 business units, that's already 100 agents.
And then when you get to 200, when you get to 500, it came way faster than people think.
Second thing that people learn is that compatibility matters.
Dify used—we ourselves are guilty of this.
We used to put most of our—everything that we mentioned earlier about build, operate, governance, and optimize are our own first-party agents.
Yes, we work with third-party agents, but everything is better if it's built homegrown in Dify.
What we accepted from our customers is that that will never happen. It will never happen.
Especially if you're looking at worldwide customers.
They will always be other platforms that have their own agents.
There will always be other applications that have their own agents.
And if you want—if—if—if you're Diffie, which I am, and you're Diffie,
you're thinking about wanting to be an agent management platform for them all, you just got to be able to govern all of them.
No one is going to—no customer is going to accept a governance strategy that only covers 80% of the risk areas.
And that's something that, again, I don't think any—I don't think most people think about that at all when they're starting early in their journey.
And the last thing is to build new flows.
We have a customer here from China that back then they are global consumer electronics company.
Back then, they had no shot that they could using old flows in order to get their customer feedback.
But through what's possible with agent, they stitched 7 different agents together, one to translate, one—one to get all the feedback, one to translate,
one to send it to all the different teams that they have, and then to reprioritize the order that they have if you just use old flows and add AI to them, it's not going to work.
So that's the takeaway that we have from here. All right.
That's 15 minutes. If anybody wants to talk, our China team is here. I'm here as well. Thank you very much.
Thank you, Andy.
We’ll take a short break now. Feel free to relax for a bit, and we’ll start the next session promptly at 2:40.
Please take your seats. I know the break may have been a little short, but we’re about to get started again.
We can get started now.
Okay.
Okay.

## 原文 Original

呃下一位嘉宾，我们有请Dify的Andy王分享的内容是走出视点，如何管理第500个AI agent。有请。
哎，Andy老师。
好，谢谢啊。
We're actually going to do this session in English, uh,
I'll do housekeeping in Chinese first.
有点尴尬，就是呃Dify已接受这一个呃邀请演讲的时候，
因为好像我们团队认为AI engineering一向都是在呃北美活动的，所以我们所有的物料，包括Steve speaker，
都是都都是选的，都是用讲英文的。
呃可是现在看起来好像大部分都是讲讲呃讲中文的，呃 Sorry, 我的中文不够好，
没有办没有办法很流利的呃把整个把把这个整个presentation用中文，所以我就继续用英文了。
So uh I'm Andy Wang, I'm the Chief Marketing Officer for Dify.
I lead our global go-to-market, and today we are here to talk about beyond the pilot, managing your 500 agent.
See, if you go to a lot of different AI conferences, you will hear topics on.
You will hear topics reoccurring about how hard it is to go from a pilot to a production, especially for B2B software, like Dify is in.
But I'm not here today to talk about how hard it is to go from pilot to production.
I'm here to talk about what happens after you succeeded.
What happens after you get to production and you want to be able to go to scale.
See, when you build your first agent,
all you want to do is you want to prove that technology works.
You want it, you want the agent to have reasoning.
You want the um uh result to be accurate.
You want the standard up fast.
Just getting into production and it's already a victory.
And you are happy.
But what happens when you have 500 agents?
When you have one agent and something goes wrong, and you want to know what happened, all you got to do is you ask the person that built it.
All you got to do, that's all you have to do.
When you have 500 agents,
and one of your knowledge base changes because one of the underlying LLMs you use had an update, who do you even ask?
That capability is not a human one.
It is one that you have to find, you have to be able to have an agent management platform.
So the next slide is explaining who Dify is and why we're qualified to talk about this topic.
It is the only slide that we have in here about Dify.
Dify is a company with Chinese roots, so many of you may know us already from the days that we were an agent builder.
And the present day, you can see all the different things that we have and to become an agent management uh platform.
We started with our roots in our developer communities.
We have 150,000 GitHub starts stars.
We have about 2 million agents and workflows deployed worldwide.
More than 50 Fortune 500 companies today use Dify in an enterprise setting.
Um if you look at our journey on the bottom, it mimics the evolution of Gen AI as we know it in our space.
See, in 2023, we are one of the first early um uh folks to uh um for RAG technology.
And then in 2024, we were out there building agents for our customers.
Like everybody else.
And about a year, a year and a half ago, it was all about if you remember the words agentic workflow, the orchestration for AI.
And that was what really put Dify on the map when we were known as LLM ops.
Whatever you want to call the category.
And today, we're squarely in what we call agent management.
Now, this is hot off the press, so I didn't put it in my presentation yet.
But if you follow Gartner, the IT analyst group, Gartner just released for their very first AI agent management platform, Magic Quadrant, last week.
And Dify, we were very honored to be included in that Magic Quadrant.
Um it is the first time that we have been in a Magic Quadrant.
And that is a milestone for any tech company.
We're very proud, not only are we the only China origin vendor to be in there, but we're one of the only three Gen AI startups to be in that Magic Quadrant at all.
So at this point, why are we here talking about how you build your 500 agent and what the problems are different?
It's because we have customers actually at that scale.
I got to Shanghai two and a half days ago.
And the last two days, I have been meeting with different Dify customers here based in China,
but worldwide organizations, I think we did a quick count and the average number of agents each of these organizations have is about about above 2,000. So that reality is already here.
So what do you need to do to actually be able to manage 500 agents, 1,000 agents?
You need these four things.
These four capabilities.
You need to be able to build them.
You need to be able to operate them.
You need to be able to govern them.
And you need to be able to optimize.
Building well, I think everybody knows what building agent means, right?
But the difference between building your first agent and building your 500th agent is fundamentally different. Think about it.
When you have 500 agents, do you care that much about the speed that you build your number 501 agent?
No, not really.
Not really.
What you care about is that this number 501st agent that you build is probably not even a new use case.
It's probably
Optimize.
Optimize was just really not even a thing when you're starting out early in your journey.
When your budget is $5,000, $10,000, who cares about optimization?
Who cares about making it run 2% faster?
But when your budget is much larger, I think it's going to be more important than all these other three pillars combined together.
Right now, the problem is that conversation that folks out there about AI agents is overwhelmingly dominated by build.
People are just talking about, "How do we build an agent?
How do we build more agents?
How do we import other people's agents?"
But the other three pillars are as important.
I want to take real-world examples from Dify's customers to tell you why it is important.
Now, since none of these examples paint our customers in a very good light, we're not actually going to say which one they are, all right?
We're just going to be talking about.
The challenges.
When it comes to operate, I think I mentioned earlier, the key in managing at scale for operations is change management.
When something happens, I talked about earlier how when you have one agent, you want to know something changed,
you want to do something to it.
Just ask the guy that built it. That's all you need to do.
We had a customer in their industry;
one of the 50 different countries, and one of the countries changed their data privacy laws.
That data privacy law then required the knowledge basis that they have to do certain things in a different way for their knowledge basis and their data.
Well, they didn't even know where to start.
And this is one of our customers, by the way.
They didn't even know where to start because they don't even know out of their thousands of agents, they don't have a view on which one uses what knowledge base.
They don't know which of these knowledge bases had data that affected that country because they don't know where these agents are running.
So we had to—this is one of the reasons we built these capabilities six months ago—to be able to meet that challenge and that's so it kind of gives you a glimpse of when you're at that size and scale,
nobody knows. There's no owner.
There's no owner of a certain agent.
I mean, in fact, if you're at that scale,
your developer that built it might not even work for you anymore.
That's just the brutal truth. You know, in terms of where it is.
So how are you able to get that information under control?
Governance is super important.
In the example we're thinking here is in the United States, we have a customer, a large public county library,
and they—they're very—they're using AI very sophisticated before they even came to us.
They already—they already put together their own solution. They're very comfortable with it.
Their use case that they call an AI librarian, actually, that's never been their words.
We call it that.
But it is—it is what it is: an AI librarian. And it's beautiful.
It's 24/7.
No appointments necessary.
Tell this AI librarian what kind of book you want to read,
what kind of—what kind of movie you want to watch.
And it gives you a recommendation.
So when they came to us with the problem, we said,
"What's wrong?
Like, what—seems to be working great."
And they said,
"No, see, they did a—spent a lot of energy into tracing and looking at the audit trail, and they realized that 90% of the time works beau—works exactly as you expect."
But 10% of the time it's bad searches and bad results.
They privately disclosed to us, and that's why we don't name them, but these 10% are searches like, "How do you murder somebody?"
Okay?
Now, imagine one day—especially in a country like the United States,
where you're in the court of law and you have to demonstrate that your AI librarian recommended source materials for the next serial killer. Oh boy.
That's not good.
So they came to us and said, "We need a system where we are able to at minimum—at minimum—have an audit trail with exactly what the agent was asked, what was sent to the LLM,
what was the response back, but even better is you need to put in the guardrails."
And that's why Dify today operates more like an SOP, standard operating procedure for agents.
Now, to optimize, mentioned earlier about when your budget's small, it doesn't really—it's not that important to optimize.
I think we're having custom—Dify's customers are at scale are beginning to have AI budgets just for our space at about 7 digits or 8 digits US—US dollars.
And at this point, optimizing is critical.
Optimizing for accuracy.
Optimizing for cost.
Optimizing for turnaround time.
One of our customers that we visited yesterday, they disclosed that they originally ran Diffie side by side and it was almost like a comparison of three—I don't even know how to say this in English—like,
like three horses racing, okay?
So there was Dify, there's Gemini, and then there is labor, all right?
That's the three different ones that they were competing against to what—what was going to work.
So on a cost perspective,
well, both L—both LLM and agent orchestration solutions were able to beat labor. There's that.
But then accuracy was completely different.
See, these are the levers that when you're building your first one—and just be generous—your first 10 agents, your first 20 agents, it doesn't matter that much.
It really doesn't.
But these are the things that when we think about—these are the things that when we just had our first European user phone, that's like our mini user conference.
It was attended by all of our largest customers in the European region.
They said that none of these questions that I just posed was ever things that they thought about during their pilot stage.
It's fundamentally not the set of concerns.
But they've become bigger challenges than what you have to do when—when you actually reach that scale.
So the three takeaway that we just had from our European user forum in Germany two weeks ago was these three.
Plan ahead.
Many of our customers, when they start with Diffie or any agent—forget Diffie—any agent management solution, any agent builder, any AI application,
they think that scale stages come way later. Way later.
But it's not. So think about it.
If you have a typical, I don't know, 5,000-employee, 2,000-employee company, it's probably safe to say you have 10 business units.
10 business units.
And each of these business units, let's say they start building one—they build one agent in their first month. That's pretty reasonable, right?
That's one agent.
What about in the month three?
Have they built five agents?
What about month six?
Have they built 10 agents?
Because this is not 2024.
This is—we're going into 2027 where many people have already failed their agent deployment once or twice.
They've already paid the price. They know what they're doing.
See, if you build 10 agents per business unit, and you have 10 business units, that's already 100 agents.
And then when you get to 200, when you get to 500, it came way faster than people think.
Second thing that people learn is that compatibility matters.
Dify used—we ourselves are guilty of this.
We used to put most of our—everything that we mentioned earlier about build, operate, governance, and optimize are our own first-party agents.
Yes, we work with third-party agents, but everything is better if it's built homegrown in Dify.
What we accepted from our customers is that that will never happen. It will never happen.
Especially if you're looking at worldwide customers.
They will always be other platforms that have their own agents.
There will always be other applications that have their own agents.
And if you want—if—if—if you're Diffie, which I am, and you're Diffie,
you're thinking about wanting to be an agent management platform for them all, you just got to be able to govern all of them.
No one is going to—no customer is going to accept a governance strategy that only covers 80% of the risk areas.
And that's something that, again, I don't think any—I don't think most people think about that at all when they're starting early in their journey.
And the last thing is to build new flows.
We have a customer here from China that back then they are global consumer electronics company.
Back then, they had no shot that they could using old flows in order to get their customer feedback.
But through what's possible with agent, they stitched 7 different agents together, one to translate, one—one to get all the feedback, one to translate,
one to send it to all the different teams that they have, and then to reprioritize the order that they have if you just use old flows and add AI to them, it's not going to work.
So that's the takeaway that we have from here. All right.
That's 15 minutes. If anybody wants to talk, our China team is here. I'm here as well. Thank you very much.
好，感谢Andy。
接下来我们会有一个短暂的休息时间，大家可以稍微休息一下。然后2:40我们会准时开始接下来的分享。
大家先就座一下吧，因为刚刚可能休息时间会有点短。我们马上要接着开始了。
可以开始了。
好的。
好。
