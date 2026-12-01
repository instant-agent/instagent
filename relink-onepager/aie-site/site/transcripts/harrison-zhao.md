# 数据Agent需要的不只是知识图谱
# Your Data Agent Needs More Than a Knowledge Graph  -- From Semantic Layers to Executable Ontologies with Apache Ossie

讲者 Speaker：Harrison Zhao
时间 Time：2026-11-05 16:20–16:39（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

好的，我们接下来有请Datas AI的赵恒老师分享的内容是数据Agent需要的不只是知识图谱，有请。
你好。
喂。
呃，大家好，呃……
我是 Datas AI 的 Harrison。今天我想分享的主题是：我们如何从语义层迈向可执行的本体——Apache OC。
然后，呃……
首先，我是这家初创公司的联合创始人兼工程师。过去一年半多，我们一直在开发开源数据智能体和语义层。呃……
呃，今天我想多谈谈我们对本体的看法，还有，呃……
为什么这个问题很重要，以及我们从构建这类真实数据系统的过程中学到了什么。
第一个值得思考的问题是：我们知道 AI 一天比一天聪明，如今甚至能解答最难的数学题，呃……
呃，上个月初，OpenAI 发布了一篇关于智能体的论文，编号是 72022，内容是关于……
32，呃，722 个智能体。
呃，关于 AI 数学研究的 722 篇论文，其中解决了许多问题，比如纳维–斯托克斯问题，还有……
爆炸时间假说，
这是一个非常重要的……
呃，这是计算机科学中一个非常基础的问题，涉及 P 与 NP 问题。
但另一方面，连 AI 能否解决如此困难的问题，我们都很难完全相信；那我们又凭什么相信数据智能体生成的数字呢？
比如，我们第一次问智能体第三季度的营收是多少，它给出一个数字；但只要稍微改变一下提问背景，它可能就会给出另一个答案。
呃，问题就在这里。
更大的模型总是……
呃，呃，
概率模型。
预测下一个词元的机制，无法保证结果是确定的。
所以，我们仍然需要……
但这不是大模型本身的问题。
这是我们面临的问题。
对吧？
我们该如何改进这一点？
呃，我觉得我们可以把数据智能体的发展分为三个阶段。
第一阶段是……
呃，如何编写 SQL。
第二阶段是如何建立信任：我们怎样才能相信这些数据？
第三阶段是智能体如何做出决策。
就是，呃……
呃，我们可以做到，呃……
一步一步来。
但第一阶段是通过生成来解决生物模型问题。
经过多年的……
在……之前，呃……
经过多年对数据进行预训练和后训练，呃……
SQL模型和更大规模的模型在文本转SQL基准测试中都能取得不错的成绩。
但是，呃……
第二个问题是定义问题。
你需要明确公司内部各项指标的定义，比如“收入”在你们公司具体指什么。
还有，呃……
以及怎样才能正确计算收入。
还有，呃……
但现在，我们已经不满足于让数据智能体只回答问题了。
我们需要智能体做出决策，推动 AI 原生组织不断向前发展。
所以，这就是本体建模要解决的问题。
呃……
对，我们可以稍微聊聊本体建模，不过这个词最近有点被炒成热词了。
呃，因为，尤其是在 Palantir 之后，
呃，把这个概念引入了智能体领域。
但是，呃，我……
我想谈谈在我看来，它究竟是什么，又不是什么。
首先，呃，这并不是一个新概念。
本体早就已经产生了，呃……
20年前，
但它基本上是建立在 OWL、RDF、RDFS 等技术之上的。
此外，还在此基础上加入了基于规则的推理。
举个很简单的例子：爱丽丝是鲍勃的家长。
推理系统就能推断出，鲍勃是爱丽丝的孩子。
没错，这对逻辑模型来说简直是小菜一碟，因为现在它能处理各种类似的推理。
所以，手工构建的推理器或原生推理器在这方面并不重要。
但这些关系和概念对数据智能体和大模型仍然有用。
那么，第二个问题是，呃……
呃，说到本体，有些人会想到另一个概念：知识图谱。
但是，呃……
呃，就像这个例子一样，
左边是，呃……
由……生成，呃……
Palantir 和 Apache OC 的网站。
一趟航班可以从某个机场起飞，或抵达某个机场，并沿着特定航线、途经某个区域，最终到达另一个机场。
呃，
对，这个挺有用的。你可以……
把这个知识图谱导入图数据库，或者直接放进数据智能体的提示词里。
这个帮助很大。
但它仍然可以……
但这仍然无法解决涉及底层数据的问题。比如，一趟航班有 120 名乘客。
但是，呃，如果我们想……
如果你再关联另一张表……
呃，延误航班……航班……
这个数字可能会翻两三倍，变成 330，呃……
名乘客。
呃，因为它不了解关系型数据库的具体结构。
呃，呃，呃。
某些关联方式，或者……
呃，这是个很简单的例子。
但在实际应用场景中，
情况会更复杂。
逻辑模型在处理多表连接以及数字背后非常复杂的关系时，往往会出错。
所以，呃，
我们需要一个确定性的引擎。
在知识图谱底层，我们需要一个确定性的引擎，确保数值计算准确。
呃，第三个问题是执行操作。
大模型，呃，
呃，智能体的执行能力是 Palantir 本体论中非常重要的一部分。
但在智能体领域，
对我们来说，把 API 封装成 MCP 服务器、作为 MCP 工具提供出来相对容易。
再把它接入智能体的自主执行循环，这也很容易。
但最难的是：我们能信任它做出的决策吗？
这些，这些来自……的数据，呃，
从原始数据到指标，再到决策，我们怎样才能让这个过程值得信赖？
还有，呃，呃，
呃，所以通常要经过这样一个过程：先确保指标可信，再进行分析，制定业务规则，最后将规则与具体行动关联起来。这一步在技术上是可以做到的。
它可以是一条告警，也可以是在 CRM 系统中执行的实际操作。
两种都可以。
但是，
呃，关键问题是：我们能相信它吗？
所以，呃，我们知道，需要构建一个本体模型，并改进我们的数据智能体。
但是，呃，我们该如何构建这样的东西呢？
呃，我们已经有一些基础了。
我们需要从……入手，呃，
从零开始。
比如 Palantir，因为我在大数据领域工作了很多年，知道几乎每家公司都经历过大数据浪潮。
但是，呃，它们都是基于维度模型构建的。
或者换个说法，叫语义层。
过去两年，Snowflake、Databricks 和 dbt 等厂商都推出了语义层解决方案，试图缩小自然语言与 SQL 之间的鸿沟。
所以，我们有很多种方法可以构建这样的系统。
但是，本体只是最上面的一层。
可以在现有语义层之上构建；也可以根据你现有的 SQL 和业务背景来创建语义层。
呃，但现在又出现了一个问题：每家厂商都有自己的语义层，也都有自己的一套指标定义规范。
格式不同、API 不同，定义也不同。
我们该如何在仪表盘、BI 工具和 AI 智能体之间共享这些不同的语义层定义呢？
呃，这就是 Apache OC 的由来。
还有，呃……
2025 年 9 月，Snowflake、Salesforce 和 dbt 共同创建了这个项目，并将其命名为“开放语义交换”（Open Semantic Interchange）。
他们希望把不同的格式统一起来，实现互通。
还有，呃……
在不同格式之间相互转换。
就是一个普通的 YAML 文件。
保存在你自己的文件系统中。
然后，呃，今年他们把这个项目捐赠给了 Apache 软件基金会，称为 Apache OC。
这里有个非常简单的例子：只用一个文件，就能定义语义模型和本体层。
呃，这里展示的是 Apache OC 的架构。
呃，我们有四个层级。
最底层是 SQL 层，它是表达式语言的基础。
它能将不同数据库的 SQL 方言统一为一种表达式语言。
第二层面向 BI。你可以把它理解为一个接口，让 Tableau、Superset 等 BI 工具直接访问语义层。
第三层是一个，呃……
最重要的是指标层。
大多数数据智能体只需通过宽表查询接口获取这些指标，这样就不用自己处理多表关联，复杂度也降低了。
然后，
最顶层是本体层。
可以把它理解为对实体关系以及知识图谱相关内容的描述。
嗯，所以……
只有一项。
我们的解决方案。
嗯，回到我刚才提到的那个例子……
数学之类的东西，究竟哪些才真正需要大模型？
嗯，它为什么能解决这类问题……
今年的编程问题和数学问题？
因为强化学习可以从验证工具的反馈中学习。你可以把它想象成一门形式语言，而数学中的验证器就像编译器一样，呃……
GCC、Rust 编译器等各种编译器，都可以充当验证工具。
那智能体呢？它在数据层或语义层面起什么作用？因为 Apache OC 只是一个规范，并不是编译引擎。
所以我们自己开发了一个。
而且，呃，它是一个文档。
它是围绕时间构建的一套语义，只做一件事。
把 Apache OC 规范中的 YAML 文件转换成适用于各类数据库方言的确定性 SQL。对，我们支持二十多种方言，而且运行速度很快。
比之前的 MeshFlow 或 Queue 快 10 倍甚至 100 倍。
而且，因为它是用 Rust 编写的。
最重要的是，它能为你已经构建的语义层生成确定性的 SQL 查询。
它可以拒绝一些请求。
比如扇出问题，或者一些复杂的错误聚合。
最后，我们还在构建一些原生的归因分析功能，让“为什么”这类问题更容易回答。
因为数据智能体不仅要弄清楚具体数值是多少，还需要具备快速处理的能力。
快速分析数据为什么会发生变化。对。
这里有两个层面。
呃，左边这张图讲的是语义层。
它描述的是数据表、数据集、指标，以及表之间的关联和数据粒度。
呃。
还有一些聚合规则。
右边这部分讲的是一张关系图。
它展示了概念之间的关系，以及如何将这些概念映射到底层数据集。
所以，本体更像是一个框架。
但它并不是靠向量搜索来判断该用哪些表、哪些指标。
它只是用了一个按业务逻辑构建的，呃……
映射到……
呃，加快整个教程的检索速度，或者说给整个教程建立索引。
呃，所以……
对。
这里有个例子，说明本体究竟为语义层增加了什么。
它只是增加了三个组件。
第一个是映射。
呃，不同的企业有不同的……
呃，不同的叫法，或者一些……
对同一个术语的不同说法。
所以，呃，我们甚至可以在……
呃，我们甚至可以把不同的语义模型映射起来，比如销售部门就有自己的模型。
而财务部门也有自己的语义模型。
或者供应链部门有另一套模型。
我们可以用一张本体映射图，呃……
把这些模型关联起来，供不同的业务领域使用。
第二点是关于规则。
呃，拿“状态”举个例子。
比如，在某个场景下，状态可能只有“待处理”或“已解决”两种。
但在数据库里，状态可能有五种甚至十种取值。
对于不同的取值，我们可以设定特定的值域，让……
拒绝错误的答案或错误的函数调用。
对。
最后一部分是关于关系。
我们需要，呃……
我们可以构建一个本体，除了表连接关系，还可以包含其他一些……
线性回归之类的关系，嗯，对。
比如这里。
最后的演示。
还有一个应用场景。
我们如何在实时场景中使用本体？
呃，或者说，在实际工作场景中。
那么……
这张图可能有点难看清。嗯，对。
我可以大致介绍一下这个应用场景的思路。
我们的核心目标是——假设我们在经营一家电商企业。
我们的核心指标是复购率。
然后，呃……
我们已经有一套指标体系，涵盖订单、营收、客户账户和营销。
呃，还有退货率之类的指标。
这些指标是按指标树的形式组织起来的。
现在我们可以直接提问了。
如何提高复购率这一核心指标？
来创建一些新的……
比如说，那个……
呃，一项新的促销政策。
对。
这样，智能体就可以利用这种本体模型，找出并选定目标人群细分。
例如，可以筛选下单至少五次、订单金额至少达到一千美元、营销贡献至少五百美元，且退货率低于 20% 的客户。
这是一种，呃……
这个智能体，呃……
呃，它就成了一个……
这就形成了一个反馈闭环：我们先确定北极星指标，再由智能体探索数据、可行的方案和规则，然后我们找出……或者说，我们，呃……
由人工验证这些规则，再将其投入实际应用，这样就能形成一个相当不错的，呃……
反馈闭环。
它不只是一个更好用的 SQL 工具或数据看板。
这……
呃，而是基于可信指标和业务规则，做出更好的决策。
好，来看最后一页。
呃，简单总结一下：知识图谱的作用是告诉智能体各种事物是什么。
还有语义层，
这是一个双层系统。语义层告诉智能体该如何计算指标。
所以，每个……
因此，每个数据智能体都需要一个完善的语义层来规范其工作流程，确保它能准确回答涉及数字的问题。
或者说，确保它给出的数字值得信赖。
编译器可以生成正确的 SQL；智能体则可以查看其中有哪些指标和维度，并据此构建指标体系。
为你的业务数字化转型服务。
最后一点，本体是一套确定性的框架。
它相当于语义层的一张地图，能帮助智能体更好地理解你的业务。嗯，我要讲的就是这些，谢谢大家。

## English

Next, please welcome Zhao Heng from Datas AI. His talk is titled “Data Agents Need More Than Just Knowledge Graphs.” Please give him a warm welcome.
Hello.
Hello?
呃， hi everyone, uh,
I'm Harrison from Datas AI, and, uh, today I'm sharing about the topic about, uh, how we moving from semantic layer to executable ontologies, Apache OC.
And, uh,
uh, as a start, a co-founder and engineer in startup, we are working on open source data agent and the semantic layer for over one year and a half, and, uh,
uh, today I want to talk more about our opinion about ontology and, uh, uh,
why this problem is important and, uh, how we learned from, uh, we built this kind of real data system.
The first question is interesting that, uh, we know that AI is become smarter day and day, AI is become smarter every day, and it's now can solve the hardest mathematics problem, uh,
uh, at the beginning of last month, AI generated about, uh, OpenAI generated, uh, released, uh, 720, 22 paper about the agent, about.
32, uh, 722 agents.
Uh, 722 papers about, uh, on AI mathematics papers, and it solves a lot of problems such as Navier-Stokes problem and, uh,
explosional time hypothesis,
which is a very important,
uh, uh, computer science problem, very basic problem related to the NP problem, and the P problem.
But, uh, in the other side, it's really hard for us to, uh, really hard for us to, to trust the data can, uh, the AI can trust the, uh, can solve such hard problem, but why can we trust the, the numbers generated by a data agent?
And maybe the first time we ask agent what's the, what's the Q3 revenue, uh, it gave a number, but maybe we changed a little bit about the context it give another answer.
Uh, that's the problem of that.
The larger model always,
uh, uh,
probabilistic model.
The next, next token prediction cannot confirm such some kind of definite, uh, deterministic.
So, we still need to.
But that's not the problem of the larger model.
It's our problem,
right?
How can we improve that?
Uh, we can, I think we can just divide the development of data agent into three stages.
The first stages is,
uh, how to write SQL.
The second stages about how you trust, how can we trust the number.
The third stage is that how can agent can make decisions.
It's, uh, uh,
uh, we can do it, uh,
step by step.
But the stage one is generate to solve the biological model.
After years of, uh,
pre, uh,
after years of pre-training and post-training of the data, uh,
SQLs and the larger model can run a pretty good on text to SQL benchmark.
But, uh,
the second problem is about definition problem.
You need to define the metrics in your company to talk about what is really means in your company about the revenue.
And, uh, uh,
how, how it can be calculated correctly.
And, uh,
but now we don't satisfy to, to just answer the question by data agent.
We need agent to make decision, to drive, uh, AI native organization, uh, moving forward.
So, that's the problem of the, uh, ontology want to solve about.
Uh,
yeah, we can talk about the, uh, a bit about, but ontology is a bit, uh, buzzword recently.
Uh, because, uh, especially after Palantir,
uh, brought this concept into the agent world.
But, uh, I,
I want to talk about what it is and what isn't, uh, in my mind.
First, uh, it's not a new concept.
The ontology already generate the, uh,
20 years before,
but it's basically build on top of the OWL or RDF, RDFS, something like that.
And, uh, another, uh, rule-based reason on top of that.
Take a very simple example is that Alice is Bob's parent.
And the reasoner can infer that the Bob is Alice's child.
Yeah, that is, this is a ridiculous for logical model because it can cover all kind of this reason now.
So, the, the hand build or native reasoner is not important for that.
But the relationship, the, the, the concept is still useful for, for, for the data agent and the larger model.
So, the second problem is that, uh,
uh, ontology someone will, will think of the, the ontologies another. Knowledge graph.
But, uh,
uh, just like this example,
the left side is, uh,
generated by, uh,
Palantir and Apache OC website.
And, uh, a flight can depart from or arrive at a airport and follow some route or region or that's to destination to another airport.
Uh,
yeah, this pre, this pretty useful. You can.
Put this knowledge graph into your graph database or just directly put to your prompt of your data agent.
It, it helps a lot.
But it still can,
cannot solve the problems that if we touch the data underneath, uh, take example the one flight have 120 passengers.
But, uh, if we want to,
if you join another table to,
uh, uh, delay flight, flight,
it may be a, a double or triple the, the, the number to 330, uh, uh, uh,
passengers.
Uh, because it doesn't know the detail about the relation database,
uh, uh, uh,
some join type or,
uh, it's a pretty simple example.
But for in real use cases,
they will be more complicated.
Logic model often fail about the multi-table join and the very complicated relationship in, uh, beyond the numbers.
So, uh,
we need a deterministic engine.
Underneath the knowledge graph to make sure the number that can calculate correctly.
Uh, the third problem is the, the action.
The large model, uh,
uh, the agent can the it is very important part of the Palantir ontology.
But in agent area,
it's relative easy for us to create a, to expose a API to be a MCP server, MCP tools.
And binding it into a agent, agentic loop. That's pretty easy.
But the, the hardest part is can we trust this decision?
The, the, the data from, uh,
raw data to metrics to decision, how can we make it trust for?
And, uh, uh,
uh, so it's, it's usually become a process from trust the metrics to analytics to a business rules and finally bind it to action. You can bind it.
It's a alert or real CRM action.
Both are okay.
But,
uh, the, the key problem is the, the can we trust that?
So, uh, we need, we know that we need to build a ontology and to, to improve our data agent.
But, uh, how can we build this kind of thing?
Uh, we already have some basic.
We need to start from, uh,
from scratch.
Like Palantir, because, uh, I working in big data area for many years and, uh, I know every company have this of movement of big data movement.
But, uh, all of them build on top of dimensional model.
Or we can have another way of saying the semantic layer.
It, uh, uh, for the past two years, Snowflake Databricks and DBT, all kind of vendor can provide their solution about semantic layer to narrow the gap between narrow language to SQL.
So, uh, we have quite a lot way to build such kind of things.
But, uh, ontology is just a top layer.
On top of existing semantic layer or we can create the semantic layer based on your existing SQL and, uh, context.
Uh, but there's now another problem is that everyone, every vendor have their own semantic layer, have their own spec about metrics.
Uh, uh, different format, different APIs and different, definition.
How can we share this different across the dashboard BI, BI tools and AI agent?
Uh, that's the origin of the Apache OC.
And, uh, uh,
in September last year, 2025, and Snowflake Salesforce and DBT create this project and, uh, using the name, the open semantic interexchange.
They want to exchange different format into one.
And, uh,
translate from one to another.
Just a plain YAML file.
In your own file system.
And, uh, uh, in this year they contribute this into Apache Foundation called Apache OC.
And, uh, uh, here is a very simple example that we can have a semantic model and ontology layer just in one file.
Uh, here is the architecture of the Apache OC about,
uh, we have four layers.
The, the bottom layers is about the SQL layer, the foundation of the expressional language.
It can unify the different database dialect into one expressional language.
The, the, the layer two is about for BI, uh, you can just imagine that the Tableau superset or any kind of BI tools need a, a interface to directly access this kind of semantic layer.
And the third layer is a, uh,
the most important about the metrics.
Most of the data agent just access this metrics using a white table query interface because it can reduce the complexity of the data agent to, to figure out how to join many table together.
And the,
the, the, the, the top of the year is about ontology.
And we can think out the, uh, uh, uh, it's just a talk about the entity relationship and some knowledge graph related things. Yeah.
Uh, so, uh,
there is only one pieces.
To our solution.
Uh, back to the example I talked about the,
the, the mathematics or something that, uh, what is really large model needed?
Uh, why it can solve such kind of,
uh, uh, coding problem and mathematics problem in this year?
Because the reinforcement learning can learn from a validation tools just imagine that link is a formal language and the validator compiler in mathematics and, uh,
GCC or Rust C, any kind of compiler can combine the, it's a kind of validation tools.
And the, the agent so what it is in data or semantic layer to because Apache OC is just a spec, not a compiler engine.
So we build one.
And, uh, it's a dossi.
A semantic around time. It's just do one thing.
Translate the Apache OC spec, a YAML file into deterministic SQL for every dialect, uh, yeah, we can support over 20 dialects and it run pretty fast,
10 time or 100 times faster than previous mesh flow or queue.
And because it's a pretty written in, in Rust.
And it's most important is that can generate the deterministic characters for semantic layer you already built.
It can refuse some
Just like the, the fan out problem or some, uh, complicated, uh, wrong aggregation.
And, uh, the, the last part we can, we, we using some native we building some native attribution to make it easy to answer some why question.
Because we don't the data agent need to, uh, figure out what's the number it is, but also need capability to faster,
attribution why the, the data is changes. Yeah.
Here is the, uh, uh, two layer of that.
Uh, the, the left diagram talk about the, the semantic layer.
It, it is a, uh, uh, talk about the tables, data set and the metrics join and grain.
Uh,
uh, also with some aggregation.
The right part is about a map.
It's a concept relationship and, uh, uh, how to map this kind of concept into the, uh, data set beneath.
Uh, so ontology is more like a rack.
But it's not using some vector search to fig, to figure out what is which table, which metrics do we need.
It's just using a business shaped, uh,
map to,
uh, accelerate or, uh, index the whole, uh, tutorial.
Uh, so
Yeah.
Here is a sample about the, the what is, uh, uh, really what exactly the ontology add to the semantic layer.
It's just add three components.
First is mapping.
Uh, different business have different, uh,
uh, uh, alias or some, uh,
some speeches for, for, for, for the term.
So, uh, we can even in,
uh, we can even mapping different semantic model just like from the sales have a model.
And, uh, uh, finance have a, a semantic model.
Or supply chain have another model.
We can using a one ontology map, uh,
uh, model to mapping them together and, uh, using in different business, uh, domain.
And the second is about rules.
Uh, take example the, the status.
It's, uh, uh, in one scenario maybe status just can be open or resolved.
But in the database they may be five or 10 values here.
Uh, for different value we, we can set a specific value domain to make the dossi,
reject the wrong answer or wrong, uh, function call.
Yeah.
The last part is about relationship.
We need, uh, uh,
we can build a ontology beyond the join and, uh, maybe some, uh, uh,
linear regression or some kind of relationship, uh, yeah.
So here is.
Final demo.
And, uh, a use case.
How can we use ontology in our in, in the, in the, in the real time?
Uh, uh, uh, or in, in the real world, uh, uh, workload.
So
maybe this diagram is a, a little hard to read. Uh, uh, yeah.
I can generally talk about the idea about this, uh, use case.
Our North Star just imagine that we are running a e-commerce business.
The North Star metrics is repeat purchase rate.
And, uh,
we already have a metric system including orders revenues, customer account and marketing,
uh, return rate, something,
uh, uh, organized like, uh, metric tree.
And now we can just ask a question.
How to improve the replace, uh, repurchase rate, the North Star metrics, uh,
to create some new, uh, uh,
for example, the, the,
uh, a new promotion policy.
Yeah.
So the agent can, can, using this kind of ontology to find out, uh, to choose a population segmentation.
For example, customers with at least five orders at least 1000 and 500 dollars in contribution marketing or the return rate should below 20%.
It's a kind of, uh,
the, the agent, uh,
uh, it, it become a, a,
a feedback loop just like the we start with a North Star metrics and the agent explore the data and the possible ability or possible rules and we find out or we, uh,
human validate the rules and the put it in production and it can be a pretty good, uh,
feedback loop.
It's not just another better SQL or better dashboard.
It's,
uh, become a better decision based on, uh, trusted metrics and we use for, uh, business rules.
So here's a last page.
And, uh, to quick, uh, summary is that knowledge graph is not, uh, is tell about the agent, uh, what things are.
And the semantic layer,
there are two layer system. The semantic layer tell the how to count the number.
So every.
One every data agent need a, a good semantic layer to set the agent's flow because it can answer the, the, the number correct.
Or, or make the number you can trust.
But the compiler can generate the SQL correct the agent can explore how many, uh, metrics, how many dimension in this one and it build a metric system.
For your, uh, it's a, uh, for your, for your, for your business digital train.
And the last point is that ontology is a deterministic rack.
It's a map of semantic layer to improve to let agent to know your business well. Yeah. That's all. Thank you.

## 原文 Original

好的，我们接下来有请Datas AI的赵恒老师分享的内容是数据Agent需要的不只是知识图谱，有请。
Hello.
喂。
呃， hi everyone, uh,
I'm Harrison from Datas AI, and, uh, today I'm sharing about the topic about, uh, how we moving from semantic layer to executable ontologies, Apache OC.
And, uh,
uh, as a start, a co-founder and engineer in startup, we are working on open source data agent and the semantic layer for over one year and a half, and, uh,
uh, today I want to talk more about our opinion about ontology and, uh, uh,
why this problem is important and, uh, how we learned from, uh, we built this kind of real data system.
The first question is interesting that, uh, we know that AI is become smarter day and day, AI is become smarter every day, and it's now can solve the hardest mathematics problem, uh,
uh, at the beginning of last month, AI generated about, uh, OpenAI generated, uh, released, uh, 720, 22 paper about the agent, about.
32, uh, 722 agents.
Uh, 722 papers about, uh, on AI mathematics papers, and it solves a lot of problems such as Navier-Stokes problem and, uh,
explosional time hypothesis,
which is a very important,
uh, uh, computer science problem, very basic problem related to the NP problem, and the P problem.
But, uh, in the other side, it's really hard for us to, uh, really hard for us to, to trust the data can, uh, the AI can trust the, uh, can solve such hard problem, but why can we trust the, the numbers generated by a data agent?
And maybe the first time we ask agent what's the, what's the Q3 revenue, uh, it gave a number, but maybe we changed a little bit about the context it give another answer.
Uh, that's the problem of that.
The larger model always,
uh, uh,
probabilistic model.
The next, next token prediction cannot confirm such some kind of definite, uh, deterministic.
So, we still need to.
But that's not the problem of the larger model.
It's our problem,
right?
How can we improve that?
Uh, we can, I think we can just divide the development of data agent into three stages.
The first stages is,
uh, how to write SQL.
The second stages about how you trust, how can we trust the number.
The third stage is that how can agent can make decisions.
It's, uh, uh,
uh, we can do it, uh,
step by step.
But the stage one is generate to solve the biological model.
After years of, uh,
pre, uh,
after years of pre-training and post-training of the data, uh,
SQLs and the larger model can run a pretty good on text to SQL benchmark.
But, uh,
the second problem is about definition problem.
You need to define the metrics in your company to talk about what is really means in your company about the revenue.
And, uh, uh,
how, how it can be calculated correctly.
And, uh,
but now we don't satisfy to, to just answer the question by data agent.
We need agent to make decision, to drive, uh, AI native organization, uh, moving forward.
So, that's the problem of the, uh, ontology want to solve about.
Uh,
yeah, we can talk about the, uh, a bit about, but ontology is a bit, uh, buzzword recently.
Uh, because, uh, especially after Palantir,
uh, brought this concept into the agent world.
But, uh, I,
I want to talk about what it is and what isn't, uh, in my mind.
First, uh, it's not a new concept.
The ontology already generate the, uh,
20 years before,
but it's basically build on top of the OWL or RDF, RDFS, something like that.
And, uh, another, uh, rule-based reason on top of that.
Take a very simple example is that Alice is Bob's parent.
And the reasoner can infer that the Bob is Alice's child.
Yeah, that is, this is a ridiculous for logical model because it can cover all kind of this reason now.
So, the, the hand build or native reasoner is not important for that.
But the relationship, the, the, the concept is still useful for, for, for the data agent and the larger model.
So, the second problem is that, uh,
uh, ontology someone will, will think of the, the ontologies another. Knowledge graph.
But, uh,
uh, just like this example,
the left side is, uh,
generated by, uh,
Palantir and Apache OC website.
And, uh, a flight can depart from or arrive at a airport and follow some route or region or that's to destination to another airport.
Uh,
yeah, this pre, this pretty useful. You can.
Put this knowledge graph into your graph database or just directly put to your prompt of your data agent.
It, it helps a lot.
But it still can,
cannot solve the problems that if we touch the data underneath, uh, take example the one flight have 120 passengers.
But, uh, if we want to,
if you join another table to,
uh, uh, delay flight, flight,
it may be a, a double or triple the, the, the number to 330, uh, uh, uh,
passengers.
Uh, because it doesn't know the detail about the relation database,
uh, uh, uh,
some join type or,
uh, it's a pretty simple example.
But for in real use cases,
they will be more complicated.
Logic model often fail about the multi-table join and the very complicated relationship in, uh, beyond the numbers.
So, uh,
we need a deterministic engine.
Underneath the knowledge graph to make sure the number that can calculate correctly.
Uh, the third problem is the, the action.
The large model, uh,
uh, the agent can the it is very important part of the Palantir ontology.
But in agent area,
it's relative easy for us to create a, to expose a API to be a MCP server, MCP tools.
And binding it into a agent, agentic loop. That's pretty easy.
But the, the hardest part is can we trust this decision?
The, the, the data from, uh,
raw data to metrics to decision, how can we make it trust for?
And, uh, uh,
uh, so it's, it's usually become a process from trust the metrics to analytics to a business rules and finally bind it to action. You can bind it.
It's a alert or real CRM action.
Both are okay.
But,
uh, the, the key problem is the, the can we trust that?
So, uh, we need, we know that we need to build a ontology and to, to improve our data agent.
But, uh, how can we build this kind of thing?
Uh, we already have some basic.
We need to start from, uh,
from scratch.
Like Palantir, because, uh, I working in big data area for many years and, uh, I know every company have this of movement of big data movement.
But, uh, all of them build on top of dimensional model.
Or we can have another way of saying the semantic layer.
It, uh, uh, for the past two years, Snowflake Databricks and DBT, all kind of vendor can provide their solution about semantic layer to narrow the gap between narrow language to SQL.
So, uh, we have quite a lot way to build such kind of things.
But, uh, ontology is just a top layer.
On top of existing semantic layer or we can create the semantic layer based on your existing SQL and, uh, context.
Uh, but there's now another problem is that everyone, every vendor have their own semantic layer, have their own spec about metrics.
Uh, uh, different format, different APIs and different, definition.
How can we share this different across the dashboard BI, BI tools and AI agent?
Uh, that's the origin of the Apache OC.
And, uh, uh,
in September last year, 2025, and Snowflake Salesforce and DBT create this project and, uh, using the name, the open semantic interexchange.
They want to exchange different format into one.
And, uh,
translate from one to another.
Just a plain YAML file.
In your own file system.
And, uh, uh, in this year they contribute this into Apache Foundation called Apache OC.
And, uh, uh, here is a very simple example that we can have a semantic model and ontology layer just in one file.
Uh, here is the architecture of the Apache OC about,
uh, we have four layers.
The, the bottom layers is about the SQL layer, the foundation of the expressional language.
It can unify the different database dialect into one expressional language.
The, the, the layer two is about for BI, uh, you can just imagine that the Tableau superset or any kind of BI tools need a, a interface to directly access this kind of semantic layer.
And the third layer is a, uh,
the most important about the metrics.
Most of the data agent just access this metrics using a white table query interface because it can reduce the complexity of the data agent to, to figure out how to join many table together.
And the,
the, the, the, the top of the year is about ontology.
And we can think out the, uh, uh, uh, it's just a talk about the entity relationship and some knowledge graph related things. Yeah.
Uh, so, uh,
there is only one pieces.
To our solution.
Uh, back to the example I talked about the,
the, the mathematics or something that, uh, what is really large model needed?
Uh, why it can solve such kind of,
uh, uh, coding problem and mathematics problem in this year?
Because the reinforcement learning can learn from a validation tools just imagine that link is a formal language and the validator compiler in mathematics and, uh,
GCC or Rust C, any kind of compiler can combine the, it's a kind of validation tools.
And the, the agent so what it is in data or semantic layer to because Apache OC is just a spec, not a compiler engine.
So we build one.
And, uh, it's a dossi.
A semantic around time. It's just do one thing.
Translate the Apache OC spec, a YAML file into deterministic SQL for every dialect, uh, yeah, we can support over 20 dialects and it run pretty fast,
10 time or 100 times faster than previous mesh flow or queue.
And because it's a pretty written in, in Rust.
And it's most important is that can generate the deterministic characters for semantic layer you already built.
It can refuse some
Just like the, the fan out problem or some, uh, complicated, uh, wrong aggregation.
And, uh, the, the last part we can, we, we using some native we building some native attribution to make it easy to answer some why question.
Because we don't the data agent need to, uh, figure out what's the number it is, but also need capability to faster,
attribution why the, the data is changes. Yeah.
Here is the, uh, uh, two layer of that.
Uh, the, the left diagram talk about the, the semantic layer.
It, it is a, uh, uh, talk about the tables, data set and the metrics join and grain.
Uh,
uh, also with some aggregation.
The right part is about a map.
It's a concept relationship and, uh, uh, how to map this kind of concept into the, uh, data set beneath.
Uh, so ontology is more like a rack.
But it's not using some vector search to fig, to figure out what is which table, which metrics do we need.
It's just using a business shaped, uh,
map to,
uh, accelerate or, uh, index the whole, uh, tutorial.
Uh, so
Yeah.
Here is a sample about the, the what is, uh, uh, really what exactly the ontology add to the semantic layer.
It's just add three components.
First is mapping.
Uh, different business have different, uh,
uh, uh, alias or some, uh,
some speeches for, for, for, for the term.
So, uh, we can even in,
uh, we can even mapping different semantic model just like from the sales have a model.
And, uh, uh, finance have a, a semantic model.
Or supply chain have another model.
We can using a one ontology map, uh,
uh, model to mapping them together and, uh, using in different business, uh, domain.
And the second is about rules.
Uh, take example the, the status.
It's, uh, uh, in one scenario maybe status just can be open or resolved.
But in the database they may be five or 10 values here.
Uh, for different value we, we can set a specific value domain to make the dossi,
reject the wrong answer or wrong, uh, function call.
Yeah.
The last part is about relationship.
We need, uh, uh,
we can build a ontology beyond the join and, uh, maybe some, uh, uh,
linear regression or some kind of relationship, uh, yeah.
So here is.
Final demo.
And, uh, a use case.
How can we use ontology in our in, in the, in the, in the real time?
Uh, uh, uh, or in, in the real world, uh, uh, workload.
So
maybe this diagram is a, a little hard to read. Uh, uh, yeah.
I can generally talk about the idea about this, uh, use case.
Our North Star just imagine that we are running a e-commerce business.
The North Star metrics is repeat purchase rate.
And, uh,
we already have a metric system including orders revenues, customer account and marketing,
uh, return rate, something,
uh, uh, organized like, uh, metric tree.
And now we can just ask a question.
How to improve the replace, uh, repurchase rate, the North Star metrics, uh,
to create some new, uh, uh,
for example, the, the,
uh, a new promotion policy.
Yeah.
So the agent can, can, using this kind of ontology to find out, uh, to choose a population segmentation.
For example, customers with at least five orders at least 1000 and 500 dollars in contribution marketing or the return rate should below 20%.
It's a kind of, uh,
the, the agent, uh,
uh, it, it become a, a,
a feedback loop just like the we start with a North Star metrics and the agent explore the data and the possible ability or possible rules and we find out or we, uh,
human validate the rules and the put it in production and it can be a pretty good, uh,
feedback loop.
It's not just another better SQL or better dashboard.
It's,
uh, become a better decision based on, uh, trusted metrics and we use for, uh, business rules.
So here's a last page.
And, uh, to quick, uh, summary is that knowledge graph is not, uh, is tell about the agent, uh, what things are.
And the semantic layer,
there are two layer system. The semantic layer tell the how to count the number.
So every.
One every data agent need a, a good semantic layer to set the agent's flow because it can answer the, the, the number correct.
Or, or make the number you can trust.
But the compiler can generate the SQL correct the agent can explore how many, uh, metrics, how many dimension in this one and it build a metric system.
For your, uh, it's a, uh, for your, for your, for your business digital train.
And the last point is that ontology is a deterministic rack.
It's a map of semantic layer to improve to let agent to know your business well. Yeah. That's all. Thank you.
