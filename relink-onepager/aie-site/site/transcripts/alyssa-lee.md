# 可信上下文：企业数据与Agent之间缺的一层
# Trusted Context: Building the Layer Between Enterprise Data and AI Agents

讲者 Speaker：Alyssa Lee
时间 Time：2026-11-05 17:07–17:14（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

呃接下来有请GitHub的Elisa Lee分享的内容是可信上下文企业数据与agent之间缺失的一层，有请。
very honor to be here to give the the last talk of today
I'm Alyssa，I'm the chief of staff and the head of open source community at DataHub，
which is actually the largest open source context management platform。
I want to start with a very quick overview of this whole talk：humans used to be the ones running sloppy queries against data that don't fully understand。
Today it is the agents at far greater scale with far more confidence。
So this talk is about the layer that has to sit between your enterprise data and those agents that and those agents so that the confidence and trust are earned。
Let's start with the problem statement。
In the age of AI, the core problem in a data org hasn't changed，only the persona has。
People double check a weird number before it goes into a deck。
Agents don't。
According to a survey I venture beat,
57% of the enterprises traced a wrong agent answer back to missing context。
So we're not seeing a model problem but a context problem。
31% says it recurs。
And only 17% call their AI outcomes consistently reliable。
Gartner also published a study this spring to say that a robust context layer is a foundational to AI success。
Without it, you don't have an agent problem，you have a context problem under the hood of an agent。
Mechanically, this is what the AI context layer looks like。
Sources on the left include like warehouses,
BI tools, unstructured data documents, and the metadata graph itself。
That feeds context intelligence，
which generates candidate context and routes it through an expert validation。
So the loop is generate validate and activate。Every piece that comes out of that carries a trust grade。
上下文的生命周期分为四个阶段：采集、理解、验证和应用。
我们先从上下文采集开始。
企业的上下文信息极其分散：有些存放在数据仓库中，有些在 BI 仪表板里，还有些散落在文档中。
比如 Slack，甚至 Google 文档中也有。
我们把这些信息汇集到统一的上下文层，而不是让各个团队手动重新整理。
第二是上下文智能：我们通过从查询日志中提取语义信息，来生成上下文。
BI 仪表板，以及大量非结构化文档。这个过程会持续进行，并由我们自动完成。
第三步是进入上下文中心。这是一个专供领域专家使用的工作空间，让他们验证并进一步完善数据的含义。
最后，我们会激活上下文，让智能体和人们无论在哪里工作，都能利用其中的语义价值。
这可以通过 MCP 来完成。
也可以通过技能、API SDK，以及个性化的用户体验来实现。
我们刚刚结束了为期三个月的封闭测试和公开测试，正式全面上线。
我们与 30 多家客户密切合作，帮助他们成功用好 DataHub 的上下文平台。
没有 DataHub 提供的上下文，智能体往往只能猜测，甚至会产生幻觉。
例如，当信贷员向 Snowflake Cortex 智能体提问：“高风险商业房地产贷款的余额是多少？”
它最后会选用 80% 的贷款价值比作为阈值，仅仅因为这听起来似乎合理。
结果算出来的贷款余额只有 900 万美元。
它说得信誓旦旦，却完全错了。
有了 DataHub 提供的上下文，智能体就能检索到正式的术语定义，发现贷款价值比的阈值其实是 76%。按这个标准，高风险贷款共有 6 笔，贷款余额为 3300 万美元。
所以，这张幻灯片展示的是目前已经在生产环境中运行的功能。
以 Miro 为例，他们是与我们合作运行 AI 的优秀客户之一。接入 DataHub 的上下文后，智能体的准确率从约 50% 提升到了 90%。
这张图表里就有。
另一位我们非常看重的客户是 Pinterest。
这个数据分析智能体的使用量，是内部使用量排名第二的智能体的 10 倍。
所以，获得一个可信的答案只需几分钟，而不再是几个小时。
这让他们的人工文档编写工作量减少了约 70%。
在 Block，智能体通过 MCP 即时回答有关元数据的问题。
还有一家全球前三的银行，正在利用 DataHub 构建一款对话式手机银行智能体，让用户用自然语言查询数据并生成 SQL。DataHub 就是它底层的上下文层。
所以。
各大平台其实都在构建自己的上下文平台。
比如 AWS 的上下文服务、Snowflake Cortex、Horizon，
还有 Databricks Unity 和 Genie。
微软的 Fabric 和 IQ、谷歌的知识目录，等等。
所以，我们强烈建议所有企业掌握自己的业务逻辑。
在你自己的公司，什么算“高风险”，不该由别人来定义。
所以，你应该把这些业务逻辑存储在不依赖特定供应商的格式中，而不是锁定在某个平台的上下文层里。
底层的上下文基础设施则应该直接采购，因为自行拼凑这套设施的团队，往往过几个季度就换人了，但上下文需要长期保留。
毕竟，你的所有数据不可能始终都存放在同一个系统里。
我认为答案其实是否定的。
这正是 DataHub 作为供应商中立平台的价值所在。
最后，我想用一个我们在 DataHub 内部常用的类比来结束今天的分享。
我们可以把整个数据体系想象成一座城市的街道。
有些街道位于 Snowflake，有些位于 Databricks。
还有些位于 Oracle，另一些则散布在非结构化数据中。
我们提供的就像谷歌地图，让智能体和人都能在这些街道之间找到方向。
就像谷歌地图会根据实时路况告诉我们该避开哪些街道、走哪些街道，才能以最优路线到达目的地一样，
我们提供可信度信号，帮助智能体在高度分散的数据环境中，找到并使用遍布各处的海量数据集。
因此，我们的愿景是：在不久的将来，数据工程师和分析师所做的工作，都能由自主智能体独立完成。
这对于帮助更多企业部署真正有用、值得信赖的 AI 智能体至关重要。
正如我刚才提到的，
我们是上下文管理和元数据管理领域最大的开源项目。
您可以访问我们的官方网站了解更多信息。
欢迎在 GitHub 上给我们点个 Star，也欢迎加入我们的 Slack 社区，那里有超过 1.6 万名活跃成员。
我们的所有文档也都公开可查。非常感谢大家对 DataHub 的关注，今天的分享就到这里。
好的，谢谢。谢谢。
我们今天的所有分享就结束了。因为马上我们会场要翻台，所以请大家带好自己的随身包。

## English

Next, please welcome Elisa Lee from GitHub. She’ll be speaking about “Trusted Context: The Missing Layer Between Enterprise Data and Agents.” Elisa, the floor is yours.
It’s an honor to be here and give the final talk of the day.
I’m Alyssa, Chief of Staff and Head of the Open Source Community at DataHub.
DataHub is actually the largest open-source context management platform.
I want to start with a quick overview of this talk: Humans used to be the ones running sloppy queries against data they didn’t fully understand.
Today, it’s agents doing the same thing, but at a much greater scale and with far more confidence.
So this talk is about the layer that needs to sit between your enterprise data and those agents, so their confidence is justified and their outputs can be trusted.
Let’s start with the problem statement.
In the age of AI, the core problem facing data organizations hasn’t changed—only who’s asking the questions has.
People double-check a suspicious number before putting it in a presentation.
Agents don’t.
According to a survey by VentureBeat,
Fifty-seven percent of enterprises traced an incorrect agent answer back to missing context.
So what we’re seeing isn’t a model problem—it’s a context problem.
Thirty-one percent say it happens repeatedly.
And only 17% say their AI outcomes are consistently reliable.
Gartner also published a study this spring saying that a robust context layer is foundational to AI success.
Without it, what looks like an agent problem is really a context problem under the hood.
In practical terms, here’s what the AI context layer looks like.
Sources on the left include data warehouses,
BI tools, unstructured documents, and the metadata graph itself.
That feeds into context intelligence,
which generates candidate context and routes it through expert validation.
So the loop is: generate, validate, and activate. Everything that comes out of it carries a trust grade.
About context lifecycle in 4 parts: ingest, understand, validate, and activate.
So we start with context ingestion.
Enterprises context is incredibly fragmented; some of it is living in the warehouse, some of it's in BI dashboards, and some are in documents.
Slack and even Google Docs, for example.
We bring all of that into one unified context layer rather than asking teams to manually recreate it.
Second is context intelligence, which we generate context by extracting semantic meaning from query logs,
BI dashboards, and also a lot of unstructured documents. So this is a continuous progress that we automatically do.
And then third, we go into context hub, which is a dedicated workspace for subject matter experts to validate and also enrich data meanings.
Last but not least, we move on to activate context, which unlocks semantic value wherever agents and humans work.
It can be done over MCP,
skills, API SDK, and also a personalized UX.
So we actually just graduated from a 3-month long private and public beta into general availability.
We work closely with 30-plus customers to get them to success with DataHub's context platform.
Without DataHub context, the agent often guesses and hallucinates.
For instance, when a loan officer asks a Snowflake context agent, Cortex agent, "How much is in high-risk commercial real estate loans?"
it ends up picking an 80% loan-to-value threshold because it sounds possible.
The result is then only a $9 million in loan value.
This was confidently stated and completely wrong.
So with DataHub context, we actually retrieved the actual glossary term, and fixes the realized that the loan the LTV is actually 76%, which means 6 loans at $33 million in loan value.
So this slide is running is what was already running in production today.
So at a Miro, which is one of our great customers running AI with us, agent accuracy actually went from roughly 50% to 90% once grounded in DataHub context.
That's in this chart.
Another customer we love is Pinterest.
The analytics agent sees 10 times the usage of the next most used internal agent.
So you're just spending minutes, not hours, for a trusted answer.
So that's around 70% less manual documentation work for them.
At Block, agents answer metadata questions instantly over MCP.
And another top 3 global bank is actually building a conversational text-to-SQL mobile banking agent with DataHub. That's the context layer underneath it.
So.
Every major platform is actually building its own version of the context platform.
So there's like AWS context, Snowflake Cortex, Horizon,
Databricks Unity, and Genie.
Microsoft Fabric, IQ, Google's knowledge catalog, etc., etc.
So we really urge all enterprises to own your own business logic.
Nobody else should own what high-risk means at your own company.
So you should really store it in a vendor-neutral format and not locked in inside one platform's layer.
Buy the context infrastructure underneath it because teams that cobble that together themselves tend to move in a couple of quarters, and the context doesn't.
So we're all of your data ever living one system.
I believe the answer is really no.
And that's where the value of DataHub as a vendor-neutral platform comes from.
So I would like to end today with an analogy that we like to use internally at DataHub.
So we can think of the entire data estate as city streets.
There are some streets that are on Snowflake, some are on Databricks,
Oracle, and spread across unstructured data.
What we provide is similar to Google Maps that allow agents and humans to navigate all these three streets.
So just like traffic on Google Maps actually tells us which streets to avoid and which streets to take to get to our destination in the most optimized manner,
we provide trust signals that allow agents to navigate the millions and thousands of data sets that are spread across a very fragmented data estate.
So our aspiration is that we will soon see all of the work that data engineers and analysts do be entirely identified through autonomous agents.
And that's very crucial to get a lot of enterprises up and running with trusted AI agents that matter.
So as I mentioned,
we're the largest open-source project running context management and metadata management.
You can find us at our official website.
Please give us a star on GitHub and join our Slack, which has over 16,000 active members.
And all our docs are also publicly available, so really appreciate your interest in DataHub and very glad to wrap up today's talk with this one.
Well, thank you. Thank you.
That concludes today’s presentations. We need to prepare the room for the next event, so please take all your belongings with you.

## 原文 Original

呃接下来有请GitHub的Elisa Lee分享的内容是可信上下文企业数据与agent之间缺失的一层，有请。
very honor to be here to give the the last talk of today
I'm Alyssa，I'm the chief of staff and the head of open source community at DataHub，
which is actually the largest open source context management platform。
I want to start with a very quick overview of this whole talk：humans used to be the ones running sloppy queries against data that don't fully understand。
Today it is the agents at far greater scale with far more confidence。
So this talk is about the layer that has to sit between your enterprise data and those agents that and those agents so that the confidence and trust are earned。
Let's start with the problem statement。
In the age of AI, the core problem in a data org hasn't changed，only the persona has。
People double check a weird number before it goes into a deck。
Agents don't。
According to a survey I venture beat,
57% of the enterprises traced a wrong agent answer back to missing context。
So we're not seeing a model problem but a context problem。
31% says it recurs。
And only 17% call their AI outcomes consistently reliable。
Gartner also published a study this spring to say that a robust context layer is a foundational to AI success。
Without it, you don't have an agent problem，you have a context problem under the hood of an agent。
Mechanically, this is what the AI context layer looks like。
Sources on the left include like warehouses,
BI tools, unstructured data documents, and the metadata graph itself。
That feeds context intelligence，
which generates candidate context and routes it through an expert validation。
So the loop is generate validate and activate。Every piece that comes out of that carries a trust grade。
About context lifecycle in 4 parts: ingest, understand, validate, and activate.
So we start with context ingestion.
Enterprises context is incredibly fragmented; some of it is living in the warehouse, some of it's in BI dashboards, and some are in documents.
Slack and even Google Docs, for example.
We bring all of that into one unified context layer rather than asking teams to manually recreate it.
Second is context intelligence, which we generate context by extracting semantic meaning from query logs,
BI dashboards, and also a lot of unstructured documents. So this is a continuous progress that we automatically do.
And then third, we go into context hub, which is a dedicated workspace for subject matter experts to validate and also enrich data meanings.
Last but not least, we move on to activate context, which unlocks semantic value wherever agents and humans work.
It can be done over MCP,
skills, API SDK, and also a personalized UX.
So we actually just graduated from a 3-month long private and public beta into general availability.
We work closely with 30-plus customers to get them to success with DataHub's context platform.
Without DataHub context, the agent often guesses and hallucinates.
For instance, when a loan officer asks a Snowflake context agent, Cortex agent, "How much is in high-risk commercial real estate loans?"
it ends up picking an 80% loan-to-value threshold because it sounds possible.
The result is then only a $9 million in loan value.
This was confidently stated and completely wrong.
So with DataHub context, we actually retrieved the actual glossary term, and fixes the realized that the loan the LTV is actually 76%, which means 6 loans at $33 million in loan value.
So this slide is running is what was already running in production today.
So at a Miro, which is one of our great customers running AI with us, agent accuracy actually went from roughly 50% to 90% once grounded in DataHub context.
That's in this chart.
Another customer we love is Pinterest.
The analytics agent sees 10 times the usage of the next most used internal agent.
So you're just spending minutes, not hours, for a trusted answer.
So that's around 70% less manual documentation work for them.
At Block, agents answer metadata questions instantly over MCP.
And another top 3 global bank is actually building a conversational text-to-SQL mobile banking agent with DataHub. That's the context layer underneath it.
So.
Every major platform is actually building its own version of the context platform.
So there's like AWS context, Snowflake Cortex, Horizon,
Databricks Unity, and Genie.
Microsoft Fabric, IQ, Google's knowledge catalog, etc., etc.
So we really urge all enterprises to own your own business logic.
Nobody else should own what high-risk means at your own company.
So you should really store it in a vendor-neutral format and not locked in inside one platform's layer.
Buy the context infrastructure underneath it because teams that cobble that together themselves tend to move in a couple of quarters, and the context doesn't.
So we're all of your data ever living one system.
I believe the answer is really no.
And that's where the value of DataHub as a vendor-neutral platform comes from.
So I would like to end today with an analogy that we like to use internally at DataHub.
So we can think of the entire data estate as city streets.
There are some streets that are on Snowflake, some are on Databricks,
Oracle, and spread across unstructured data.
What we provide is similar to Google Maps that allow agents and humans to navigate all these three streets.
So just like traffic on Google Maps actually tells us which streets to avoid and which streets to take to get to our destination in the most optimized manner,
we provide trust signals that allow agents to navigate the millions and thousands of data sets that are spread across a very fragmented data estate.
So our aspiration is that we will soon see all of the work that data engineers and analysts do be entirely identified through autonomous agents.
And that's very crucial to get a lot of enterprises up and running with trusted AI agents that matter.
So as I mentioned,
we're the largest open-source project running context management and metadata management.
You can find us at our official website.
Please give us a star on GitHub and join our Slack, which has over 16,000 active members.
And all our docs are also publicly available, so really appreciate your interest in DataHub and very glad to wrap up today's talk with this one.
Well, thank you. Thank you.
我们今天的所有分享就结束了。因为马上我们会场要翻台，所以请大家带好自己的随身包。
