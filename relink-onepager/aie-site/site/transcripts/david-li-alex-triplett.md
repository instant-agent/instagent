# 前沿模型后训练：教开放模型搜索和浏览网页
# Post-Training at the Frontier: Teaching Open Models to Search and Browse the Web

讲者 Speaker：David Li, Alex Triplett
时间 Time：2026-11-05 10:51–11:10（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=290151883

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

接下来这个环节，让我们欢迎来自 You.com 的 David 和 Alex。
呃，大家欢迎，呃，进入到我们的下一场的分享就开始了。
那这一场是来自于you.com的A
lex，还有David。
那么，让我们用掌声欢迎他们。
大家欢迎。
谢谢。
你好。
大房间。
太好了。
我是 Alex，You.com 的首席运营官。
很高兴能和大家相聚在这里。
接下来我们花几分钟介绍一下 You.com：我们做什么、为什么这很重要，以及我们或许能如何帮助各位的公司、智能体或大语言模型。
之后，我们会介绍亚太区负责人 Ryan，以及现场工程负责人 David。
David 还会分享一个案例：我们如何帮助 CoreWeave 和英伟达对 Nemotron 模型进行后训练。
那么。
先简单说一下议程。不过时间不多，我就快速过一下。现在请大家帮我做一件事。
请大家用手捂住眼睛，好吗？
用手捂住眼睛？
好。
有些人照做了，有些人还没有。
如果你这么做，
这就是大语言模型或智能体所感知到的世界。
当它无法访问网络时，
大语言模型的训练数据就到此为止。
它根本不知道刚刚谁赢了美国大选。
智能体无法访问网络。
它就无法做出正确的决定。
所以，我们专门为大语言模型和 AI 智能体打造了一个网络搜索索引。这就是 You.com 所做的。
我们是为您的 AI 智能体打造的搜索引擎。
我们是为您的大语言模型打造的搜索引擎。
我们很多人会用百度、谷歌，或是微软的必应来搜索网页。
智能体并不是这样搜索网络的。
它们的搜索速度比我们快得多，获取的信息量也大得多。
它们需要的是一套完全不同的搜索体验。
它们需要一款完全不同的搜索引擎。这正是我们打造的。
大约 15 年前，我们的创始人理查德·索赫尔，
当时已是人工智能领域的领军人物之一。他在斯坦福大学思考未来，思考人类和机器将如何获取信息。
理查德·索赫尔当时有一个判断：终有一天，上网获取信息、搜索网页的机器会比人类还多。
那时，“人工智能”这个词还没有普及，
甚至可以说，那时人工智能还没有真正诞生。
而就在过去一年，这个判断成了现实：搜索网页的 AI 智能体已经比人类还多。
其中很多智能体就是通过我们的搜索引擎来搜索网页的。
You.com。
我们有一套 API 生态系统，AI 智能体和大语言模型都是通过这些接口接入我们的。
紫色部分是我们的搜索 API。
简单来说，你拿到它，
把它接入 MCP 或 API，你的智能体就能访问整个互联网，找到网上能找到的一切信息。
我们还获得了世界银行、标普和 Polymarket 等机构的结构化数据授权，这些信息在公开网页上找不到。
如果你想让智能体获取非常具体的信息，我们也能提供相应的数据。但我们的核心服务，是通过 API 向你的智能体或大语言模型开放搜索引擎，让它们搜索网页。
如果你想获取某个网页的完整内容，灰色部分的内容 API 就能做到。
如果你需要执行耗时较长的任务，发起多路搜索、收集各类信息，再通过一套框架将其整合，我们的答案 API 和研究 API 就是做这个的。
所以我们提供多种 API，对应不同程度的任务编排。
无论你想搜索什么，归根结底只有一点：我们帮助 AI 智能体和大语言模型搜索互联网。
点击量很高。
我们具备大规模运营能力。
我们已经在这个领域深耕好几年了。
我们每月处理数十亿次查询，并获得了英伟达、Salesforce 及多家顶尖投资机构的支持。
我们的业务重点主要面向企业客户。
我们聚焦企业市场，因为这是最具挑战性的领域。
业务量最大，
需求最大、查询最复杂、面临的挑战也最艰巨。
客户通常要求“零数据留存”：我们不会保留你的查询内容，也不会用你的数据训练模型，因此你的数据在我们这里是安全的。
客户通常还要求我们具备每月处理数十亿次查询的能力，并能提供出色的实时服务水平保障和可靠性。这正是我们的专长。
我们也专注于搜索实验室。
我们专注于为大语言模型提供预训练数据、后训练数据，以及推理阶段的网络搜索服务。
因此，我们与这些实验室合作。
我们就是他们的搜索实验室。
他们负责模型研发。
如今你们常用的许多前沿模型和开放权重模型背后的团队，都是我们的合作伙伴；我们与他们有着广泛的合作关系。
稍后 David 会介绍一个合作案例：我们如何帮助英伟达的 Nemotron 模型完成后训练。
简单来说，无论是开放权重模型还是闭源模型，大多数模型进行网络搜索时都会与我们合作。许多领先的 AI 智能体公司也选择我们作为网络搜索合作伙伴。这就是我们所做的事。
接下来，我想介绍一下我们的亚太区负责人 Ryan Lee。
大家好，我是 Ryan。
接下来我用中文说，我就说一分钟时间。
为什么you.com要设一个亚洲的总部，然后我们在这里布了我们专门的这个服务的各个的工程师，
还有所有的这个业务的团队？
因为我们知道中国的这个产品，它要在海外。
然后它要去搜索全球的信息，我们是需要在第一线给大家提供这样的服务。
我现在是负责这个you.com在APAC这边的业务。
我想说的是，我们的产品，首先在亚洲已经有非常多的公司在使用了，不管是中国的互联网大厂，
还是中国领先的AI model labs，他们都会在这个大模型的推理当中，或者在训练当中用到我们。
然后我们知道就是很多产品，它都有一个帕雷托的曲线。
你如果需要最好的性能，它的价格会有一些compromise，然后如果那个如果有性价比的问题，有的时候会带来性能的问题。
但是我们的产品在搜索这个领域当中，我们在帕雷托的曲线上面的各个部分都有很好的解决方案。
不管你是做大规模的推理、AI to C，还是对于一些非常需要这个高精尖或者是那个data zero retention的一些客户，
我们都有解决方案。
所以我们希望就是在中国的市场能够把这些面对面的带到你们的业务团队，从零搭建你们的产品，
然后帮助从产品的全生命周期去帮助你们的大模型，你们的基座和实时和全球数据进行实时的对接。
而且我们的服务意识和我们的服务的能力非常的强，我们能提供24小时的服务，能够覆盖整个欧美和亚洲的所有市区。
因此我希望有机会可以和大家在线下多聊聊，然后对于整个AI出海的所有话题，我也可以给大家提供很多想法或者情绪价值。非常感谢能够有机会和大家在这里见面，我们线下见。
谢谢。
接下来，有请我们的创始工程师 David，为大家分享一个精彩的案例。
大家好。
大家好。
要是很想加Ryan的微信，这个就是让你们拍一下吧，我给你们一秒钟。
好，趁大家准备的时候，我先简单介绍一下自己。
大家好，我是David。
我在you.com， I
我负责这里的现场工程团队，业务覆盖全球和亚洲。
我是在中国出生的，但是我现在是在纽约，所以我其实是24小时都可以给大家服务。
所以我现在就想讲一下我们跟NVIDIA和CoreWeave合作的一个case study。
所以我们就是跟NVIDIA一起合作，就是说怎么可能就是搞个open weight的这个30B的模型，
然后让它跟一个solid的NVIDIA solid的模型在web browsing和research和browsing是一样的performance。
所以为什么用这种open weight的model，是因为他们是特别token efficient，而且他们要是你在data center里面用，是特别inference efficient as well。
所以就大概看着这个stack吧，所以我们就是用了几个trainer这个policy，
第一个就是我们有这个NVIDIA做SFT和用他们的模型，这个NemoGen里面做RL，
然后在CoreWeave的platform上也在RL，然后最重要其实就是你这个RL的data set，
这个RL data set其实是你做这些后训练的时候是比那个tooling或者environment更重要的。
为什么？
是因为要是这个模型有够深难度的问题，
它可以自己做些后续训练的时候做些学习，然后可以improve它的overall performance。
所以看一下这个base model吧，所以这个base model在一个benchmark上，
我们用了Browsecom的benchmark，
Browsecom是大概1200多个问题是multi-hop这种browse web research的问题，
做了一些valuation。
所以这个base model在Browsecom是有37分，大概37分，
然后平均出来说每个问题是168个tool call，然后用了差不多3 to 5 million，
300万到500万的token，确实是很多的。
然后我们也看到一些，一个就是稍微小一点的model，就是不是特别强的model，会有很多不一样的failure mode。
所以要是说在做这些特别复杂的research问题时候，这些模型可能会有些东西就是叫death loop，所以这
这指的是模型反复搜索，却始终找不到正确的信息。
……ation。
也会有一些东西就是weak tool use，因为这个模型不知道怎么用互联网搜索，不知道怎么用web browsing，
它其实是见到这些特别复杂的问题的时候，它 it doesn
不知道该如何恰当地回应。
然后最后其实有时候这模型可能也会查到对的答案，但是因为它自己不知道对的答案是怎么来到的，它可能会再去做更多搜索，做更多这些tool call，或者用更多token，这是特别inefficient。
所以刚才就是大概说了一下，就是做RL data set是其实是做后训练的时候是最重要的一个部分。
所以为什么？
因为要是你看个模型的pre-training的corpus，它都应该会在互联网上差不多全的token都有了，
它自己的internal knowledge都有很多这种facts。
所以你要找一些特别复杂的问题，一些问题不会在一个模型的knowledge里面来做后训练，
所以它不会直接去在它的weight里面拿一个答案出来，它会学习怎么用这些网络搜索的tool、网络browsing的tool和做更多reasoning。
所以因为you.com是有自己的一个互联网搜索的API，我们其实有一个东西就是叫个web graph，
这个web graph你可以想 it's just a
基本上
a cyclic graph 或者cyclic graph
全球有数千亿个网页，网页之间还有反向链接和普通链接，也就是连接各个网页的反向边和正向边。
所以这样我们可以自己算一些，就像Google或者Bing的page rank，就是这些分数，
或者agentic的relevance的分数。
所以我们其实就是看哪些网站其实是稍微不是特别popular的网站，就是medium popularity的网站。为什么？
就是因为这些网站的这些信息就可能不会在这个模型的weight里面。
但是然后要是你看特别特别popular的网站，其实这些网站很多字就是其实是没用的，就像Google的homepage，
或者Vanta的SOC2 logo的这个URL，因为特别特别多网站都有它们。
然后要是你看特别rare或者unpopular的网站，这些很多字是long tail或者spam，所以这些也不是特别relevant，
你就要看中间popularity的网站来做这个data set。
然后你拿到这些网站的时候，我们是用了差不多几千个，你可以用个模型在它这个page content里面做一些Q&A pair，
然后这样就可以有个特别复杂的RL data set来让这个模型做后训练。
所以我们拿我们自己的proprietary data，然后再加了一些open source的data，
像OpenSeeker或者A searcher的这些subset，来做了这个RL data的data set。
然后我们再做了另外一步骤，就是decontamination，你做RL的时候，
你不想你data set里面就是会有这些RL benchmark的答案，所以你要做decontamination。
做完decontamination之后，
我们就用这个base model NemoTron 3.5 Lightning来做一个pass at 8 square，
就是先给它做8个run。
为什么我们会做pass at 8？
就是因为你不想就是在RL这个data set里面做用太复杂或者太简单的问题。
要是一个问题100a database times，the model can answer the question，
那其实这个问题是没用的，这模型都已经会做这种东西了。
要是这个问题是太复杂的，就是说明0 out of 8 pass rate，那说明这个可能这模型可能不够复杂，
这个the model may not be capable enough to answer these questions。
所以这些也会被丢弃。
所以留下来的问题就是说pass between 1 and 7，这些就可以用来当你的RL data set。
所以我想其实今天说的就是最重要的这个，就是你可以用小的data set来做一些很大的performance gains。
要是你跟另外一些data set比，像Web Sailor或者OpenSeeker和A searcher，
它们比我们的大几倍，但是它们我们做的performance gain其实是跟它们差不多一样的，用一个特别小的data set，
我们一共是有差不多5000个SFT trace，1500个RL task，然后一共只要花8个小时来做RL，来做后训练。
我们这些1500个RL task都是用我们这个web graph和搜索的API来做的，
所以其实不是跟另外一些RL的那些method那么复杂。
因为有时候做RL你可能要做用一些human来做这些task，或者做RLHF，
这全部是RLVR。所以从时间角度来说，其实是挺简单的。
所以最后就是结果是怎么样。
一共我们就是要是你记得，就是base model的performance是37分，
中文RL中文后训练时候我们在base model performance已经变成45.45分，
在browse comp这个benchmark上。
但是total是8点几，8.5分的performance gain，但是其实是23%的relevant，
22%的relative gain。
然后我们还看到就是个很interesting的behavior，你做后训练的时候，其实你就是看这个模型拿的答案是不是对的，
你不是说
你并没有直接奖励模型提高效率，但随着模型更熟悉如何使用相关工具和强化学习环境，也更擅长完成你交给它的任务，效率就会随之提高。所以，做强化学习时，你会发现性能和效率可以同时提升。
所以最后就是看是SFT可能可以有3分的gain，然后后来的gain就是5点几分的gain就是在RL这部分。
具体来说，
我可以在这里举个例子。
所以这个例子就是browse comp一个特别复杂的问题，
所以这个问题就是说一个公司是2013年和2023年之间被收购的，然后这CEO收购的时候是从一个加州大学毕业的，
然后他在大概说他车，他卖这个light bulb的时候他是开哪种车，这个问题其实从模型角度来说不是个特别简单的问题。
要回答这个问题，需要经过多个步骤、多次跳转，并进行相当长的推理。
所以 if you look at the model 就是看这个模型就是后训练之前就是最基本这个model，
它来回答这个task，它用了313个tool call，所以一共用了150个搜索，118个web fetch，
然后用了buttons。
130万
tokens 然后它还其实最后它答案还是错的，但是要是你看后训练后这个模型的behavior是怎么样，
这个模型就是看到用了一共这种7个tool call，3个互联网搜索，1个web fetch，
然后只用了7万多个token。
为什么这个模型后来会这么好，是因为这个模型第一次就拿到答案了，然后它就是做了verification，
它自己知道它学了就是说要是你拿到答案你可以做一些verification，你不用再continuously搜索。所以这个就是个very interesting case of model behavior improving after post-training.
我现在只有40几秒，所以很快就说吧，这个可能是最重要的部分
概括一下后训练或强化学习的流程：第一步，从强大的工具入手。在这个例子中，我们先用了强大的搜索工具。
但无论做什么，你都应该先用最强的工具。
构建问题时，可以使用有代表性的数据集；在这个例子中，问题则来自真实的互联网。
按难度筛选，这对 gRPO 和 RLVR 非常重要。
可以用模型自己生成的推理轨迹做监督微调（SFT）：先进行拒绝采样和监督微调，再做 gRPO。
最后，评估准确率和效率。评分标准可以是简单的二元标准，也可以是分步骤的标准。
哦，我本来应该停在“谢谢”那页的。总之，谢谢大家！
好。
好的，谢谢你，Dot。
传播团队。
然后谢谢you dot com

## English

So this session, let's welcome David, and Alex from you.com.
Welcome back, everyone. We’re about to begin our next session.
This session features A from You.com.
Lex, and David.
So, um, let's give applause to them.
Welcome, everyone.
Thank you.
Hello.
Big room.
Excellent.
I am Alex, I'm the Chief Operating Officer of you.com.
It's a pleasure to be here with everyone.
We're going to spend a couple minutes talking about you.com, what we do, why it's important, how maybe we can help one of your companies or your agents or your LLMs.
Uh, and then we'll introduce our Head of APAC, Ryan, and our Head of Field Engineering, David.
And David will take us to a case study where we helped CoreWeave and NVIDIA post-train the Nematron model.
So.
A little bit of the agenda, but we don't have a lot of time, so I'm just going to breeze right through this. I want everyone to do something for me.
Take your hands, cover your eyes, yeah?
Cover your eyes with your hands?
Okay.
Some are doing it, some aren't.
If you do that,
that is what an LLM or an agent experiences.
When it cannot reach the web,
an LLM's training data ends.
It has no idea who just won the U.S. elections.
An agent can't access the web.
It can't make the right decision.
And so what we did is we built a search index specifically for LLMs and AI agents to search the web. That is what you.com does.
We are the search engine for your AI agents.
We are the search engine for your LLMs.
Many of us use Baidu, Google, maybe Microsoft to search the web.
That's not how agents search the web.
They're much faster than us. They consume much more information.
They need a whole different experience.
They need a whole different search engine. That's what we built.
About 15 years ago, our founder, Richard Socher,
was one of the leading minds in AI, was at Stanford thinking about the future, thinking about the way that humans and machines would access information.
And one of the things that Richard Socher thought was that eventually more machines would access information; more machines would search the web than humans.
This is before AI was a term,
and before AI was really invented.
And in the last year, that's happened. More AI agents search the web than humans.
And many of them use us to do it.
you.com.
We've got an ecosystem of APIs. That's how the agents connect to us. That's how the LLMs connect to us.
In the purple is our search API.
Very simply put, you take it,
you can hook it to an MCP or hook it to an API, and your agent gets access to the full web. Everything that you can possibly find.
We also have licensed structured data sources of information, not found on the web, from things like World Bank and S&P and Polymarket.
If you want very specific information for your agent, but primarily the base of what we do is we provide our search engine through an API for your agent, your LLM to search the web.
If you want to pull down the full page of a web page, we have a contents API that can do that in the gray.
If you want to have a long-running task with multiple searches that fan out and find a variety of information and use a harness to synthesize that, that's what our answers and our research APIs do.
So we have a variety of APIs; different levels of orchestration.
Different things that you're searching for, but all comes back to the singular point: we help AI agents and LLMs search the web.
Lots of clicks.
We operate at scale.
We've been doing this for several years.
We process billions of queries a month, or backed by NVIDIA, Salesforce, and some leading investors.
And most of what we focus on is the enterprise.
We focus on the enterprise because it's the most challenging area to focus.
Biggest volume,
biggest demand, most complicated queries, most complicated challenges.
Oftentimes the requirement is something called zero data retention, where we don't remember what your queries are. We don't train on your data, so you're safe with us.
And often the requirements are your ability to process billions of queries a month, your ability to have really good real-time SLAs and reliability. That's what we do.
We also focus on search labs.
We focus on providing LLMs pre-training data, post-training data, and web search at inference.
So we partner with these labs.
We are their search lab.
They are the model lab.
And we have many, many relationships with many of the frontier models or the open weight models that you probably use today. That partner with us.
And David will talk in a second about one of those experiences where we helped NVIDIA's Nematron post-train.
So simply put, we are the partner to most of the models: open weight or closed weight out there, to search the web. We are the partner to most of the leading AI agent companies to search the web. That's what we do.
I'd like to now introduce Ryan Lee, our Head of APAC.
Hello, everyone. I am Ryan.
I’ll speak in Chinese for the next minute.
Why did You.com establish an Asian headquarters and station engineers here to support our services?
And our entire business team?
Because we know Chinese products are looking to expand overseas.
It needs to search for information from around the world, and we need to be on the ground to provide that service.
I’m currently responsible for You.com’s business in the Asia-Pacific region.
What I’m saying is that many companies across Asia are already using our product, including major Chinese internet companies.
Leading Chinese AI model labs use us too, both to train their large models and when those models generate responses.
And we know that many products follow a Pareto curve.
If you want the best performance, you may have to compromise on price. And if you prioritize value for money, you may sometimes have to compromise on performance.
But in search, our products offer strong solutions at every point along the Pareto curve.
Whether you’re running large-scale inference, building consumer-facing AI products, or serving customers who need cutting-edge capabilities or zero data retention,
We have solutions for all of them.
So we hope to bring these solutions directly to your business teams in China and help you build your products from the ground up.
And support your large models throughout the entire product lifecycle, connecting your foundation models to real-time data from around the world.
And we’re highly committed to customer service, with the capacity to provide 24/7 support across Europe, the Americas, and Asia.
So I hope we’ll have a chance to talk more in person. I’d be happy to share ideas—and a little moral support—on all things related to taking AI products global. Thank you for the opportunity to meet you all here, and I look forward to seeing you in person.
Thank you.
Now next is our founding engineer, David, who will give us a really nice case study.
Hi.
Hello, everyone.
If you’d like to add Ryan on WeChat, go ahead and snap a photo of this. I’ll give you a second.
Alright, I'll quickly introduce myself while everyone is doing that.
Hello, everyone. I’m David.
I’m at You.com.
lead field engineering here, both worldwide and in Asia.
I was born in China, but I’m based in New York now, so I’m available to help you around the clock.
So now I’d like to share a case study of our work with NVIDIA and CoreWeave.
We worked with NVIDIA to explore how to build a 30-billion-parameter open-weight model.
And get it to match the performance of a strong NVIDIA model on web browsing and research tasks.
Why use an open-weight model? Because it’s highly token-efficient, and when deployed in a data center, it’s also very efficient at inference.
So, looking at the overall stack, we used several policies to train the model.
First, we used NVIDIA’s models for supervised fine-tuning and ran reinforcement learning in NeMoGen.
Then we also ran reinforcement learning on CoreWeave’s platform. The most important part, though, was the RL dataset.
For this kind of post-training, the RL dataset is actually more important than the tooling or the environment.
Why?
Because the model needs sufficiently challenging questions to work on.
It can learn during further training and improve its overall performance.
So let’s look at the base model and how it performs on a benchmark.
We used the BrowseComp benchmark.
BrowseComp consists of about 1,200 multi-hop questions that require web research.
We ran some evaluations.
So the base model scores about 37 on BrowseComp.
On average, each question took 168 tool calls and used roughly 3 to 5 million tokens.
Three to five million tokens—that’s a lot.
We also saw that smaller, less capable models have a range of different failure modes.
When tackling particularly complex research questions, these models can sometimes get stuck in what we call a “death loop.”
是 this is when a model will search over and over and over again without finding the right inform
ation.
There’s also weak tool use: the model doesn’t know how to search the internet or browse the web effectively.
When it encounters these particularly complex questions, it doesn’t…
't know how to react properly.
And sometimes the model does find the right answer, but because it doesn’t realize it has, it keeps searching, making more tool calls and using more tokens. That’s really inefficient.
So, as I mentioned earlier, building the RL dataset is really the most important part of post-training.
So why is that?
Because if you look at a model’s pre-training corpus, it probably already includes pretty much all the tokens available on the internet.
It already has a lot of these facts in its internal knowledge.
So you need to find particularly complex questions that aren’t already in the model’s knowledge for post-training.
That way, it won’t just pull an answer from its weights. It’ll learn to use web search and browsing tools and do more reasoning.
And because You.com has its own web search API, we have something called a web graph.
You can think of this web graph as just a…
basically
a cyclic graph, or a cyclic graph
of all of the web pages, hundreds of billions of web pages in the world, and then there's backlinks and links, so there's back edges and edges linking every web page.
So we can calculate our own scores, like Google’s or Bing’s PageRank scores.
Or agentic relevance scores.
So we look for websites that aren’t especially popular—sites with moderate popularity. Why?
Because the information on those sites may not be in the model’s weights.
But if you look at extremely popular websites, a lot of their content isn’t actually useful—like Google’s homepage.
Or the URL for Vanta’s SOC 2 logo, which appears on a huge number of websites.
And if you look at very obscure or unpopular websites, a lot of their content is long-tail or spam, so it isn’t particularly relevant either.
So you want to build the dataset using websites with moderate popularity.
Once you’ve selected those websites—we used a few thousand—you can use a model to generate Q&A pairs from their page content.
That gives us a sophisticated RL dataset for post-training the model.
So we took our proprietary data and combined it with some open-source data.
We also used subsets of datasets like OpenSeeker and A Searcher to build the RL dataset.
Then we added another step: decontamination. When you’re doing RL,
You don’t want your dataset to contain the answers to the RL benchmarks, so you need to decontaminate it.
After decontamination,
We then used the base model, Nemotron 3.5 Lightning, to run pass@8 scoring.
We first ran it eight times.
Why do we use pass@8?
Because you don’t want the RL dataset to include questions that are too hard or too easy.
If the model can answer a question every single time,
Then that question isn’t useful—the model already knows how to solve it.
If a question is too hard and the model gets it right zero out of eight times, that may mean the model isn’t capable enough to solve it.
The model may not be capable enough to answer these questions.
So those are discarded as well.
So we keep the questions the model gets right between one and seven times out of eight, and use those for the RL dataset.
So I think the main takeaway today is that you can achieve major performance gains with a small dataset.
If you compare it with other datasets, like WebSailor, OpenSeeker, and ASearcher,
Their datasets are several times larger than ours, but we achieved roughly the same performance gains with a much smaller dataset.
We had about 5,000 SFT traces and 1,500 RL tasks, and the RL post-training took just eight hours in total.
We created all 1,500 RL tasks using our web graph and search API.
So it’s not as complicated as some other RL methods.
Because sometimes, for RL, you need people to complete the tasks or provide feedback, as in RLHF.
It’s all RLVR, so in terms of time, it’s actually pretty straightforward.
So, what were the results in the end?
So, if you remember, the base model scored 37 points.
After RL post-training in Chinese, the base model’s score rose to 45.45.
On the BrowseComp benchmark.
That’s a total gain of about 8.5 points, but it’s actually a 23% relative improvement.
A 22% relative gain.
We also saw a really interesting behavior: during post-training, you’re essentially just checking whether the model’s answer is correct.
Didn’t you say…
you don't reward the model for efficiency but because the model learns more about how to use the relevant tools and your RL environment and it also learns how to solve the tasks that you give in the model it actually becomes more efficient as a side effect so you're actually seeing that you can both gain performance and efficiency when you're doing RL
So in the end, SFT may account for a gain of about 3 points, while the remaining 5-plus points come from RL.
To make it more concrete,
I can give an example here.
So this example is a particularly complex question from BrowseComp.
So the question describes a company that was acquired sometime between 2013 and 2023. At the time of the acquisition, its CEO was a graduate of a University of California campus.
Then it asks what kind of car he was driving when he was selling light bulbs. From the model’s perspective, that’s not a particularly easy question.
It needs multiple steps, multiple hops, and a long, quite a long amount of reasoning to accomplish and answer the question.
So if you look at the base model before post-training,
To answer this task, it made 313 tool calls, including 150 searches and 118 web fetches.
And then it used buttons.
1.3 million
It used a lot of tokens, and its final answer was still wrong. But if you look at how the model behaves after post-training…
The model used just seven tool calls in total, including three web searches and one web fetch.
And it used just over 70,000 tokens.
Why did the model perform so much better after post-training? Because it found the answer on its first try, then verified it.
It had learned that once you find an answer, you can verify it instead of continuing to search. So this is a very interesting case of model behavior improving after post-training.
I only have about 40 seconds left, so I’ll be quick. This may be the most important part.
The generalized what your process might be for post-training or RL, one, start with strong tools, in this case we started with strong search,
but you want to start with the strong tool for anything that you're doing.
Build questions, with representative datasets, or in this case build questions from the real web.
Filter by difficulty, that's very important for gRPO and RLVR.
You can do SFT on your own traces, so rejection sampling, SFT, and then do gRPO.
And then finally, measure accuracy and efficiency you can kind of do a binary rubric or a multi-step rubric.
Oh, I was supposed to finish on the thank you slide, but thank you, appreciate it.
Okay.
Alright, thank you you dot
coms team.
And thank you to You.com.

## 原文 Original

So this session, let's welcome David, and Alex from you.com.
呃，大家欢迎，呃，进入到我们的下一场的分享就开始了。
那这一场是来自于you.com的A
lex，还有David。
So, um, let's give applause to them.
大家欢迎。
谢谢。
你好。
Big room.
Excellent.
I am Alex, I'm the Chief Operating Officer of you.com.
It's a pleasure to be here with everyone.
We're going to spend a couple minutes talking about you.com, what we do, why it's important, how maybe we can help one of your companies or your agents or your LLMs.
Uh, and then we'll introduce our Head of APAC, Ryan, and our Head of Field Engineering, David.
And David will take us to a case study where we helped CoreWeave and NVIDIA post-train the Nematron model.
So.
A little bit of the agenda, but we don't have a lot of time, so I'm just going to breeze right through this. I want everyone to do something for me.
Take your hands, cover your eyes, yeah?
Cover your eyes with your hands?
Okay.
Some are doing it, some aren't.
If you do that,
that is what an LLM or an agent experiences.
When it cannot reach the web,
an LLM's training data ends.
It has no idea who just won the U.S. elections.
An agent can't access the web.
It can't make the right decision.
And so what we did is we built a search index specifically for LLMs and AI agents to search the web. That is what you.com does.
We are the search engine for your AI agents.
We are the search engine for your LLMs.
Many of us use Baidu, Google, maybe Microsoft to search the web.
That's not how agents search the web.
They're much faster than us. They consume much more information.
They need a whole different experience.
They need a whole different search engine. That's what we built.
About 15 years ago, our founder, Richard Socher,
was one of the leading minds in AI, was at Stanford thinking about the future, thinking about the way that humans and machines would access information.
And one of the things that Richard Socher thought was that eventually more machines would access information; more machines would search the web than humans.
This is before AI was a term,
and before AI was really invented.
And in the last year, that's happened. More AI agents search the web than humans.
And many of them use us to do it.
you.com.
We've got an ecosystem of APIs. That's how the agents connect to us. That's how the LLMs connect to us.
In the purple is our search API.
Very simply put, you take it,
you can hook it to an MCP or hook it to an API, and your agent gets access to the full web. Everything that you can possibly find.
We also have licensed structured data sources of information, not found on the web, from things like World Bank and S&P and Polymarket.
If you want very specific information for your agent, but primarily the base of what we do is we provide our search engine through an API for your agent, your LLM to search the web.
If you want to pull down the full page of a web page, we have a contents API that can do that in the gray.
If you want to have a long-running task with multiple searches that fan out and find a variety of information and use a harness to synthesize that, that's what our answers and our research APIs do.
So we have a variety of APIs; different levels of orchestration.
Different things that you're searching for, but all comes back to the singular point: we help AI agents and LLMs search the web.
Lots of clicks.
We operate at scale.
We've been doing this for several years.
We process billions of queries a month, or backed by NVIDIA, Salesforce, and some leading investors.
And most of what we focus on is the enterprise.
We focus on the enterprise because it's the most challenging area to focus.
Biggest volume,
biggest demand, most complicated queries, most complicated challenges.
Oftentimes the requirement is something called zero data retention, where we don't remember what your queries are. We don't train on your data, so you're safe with us.
And often the requirements are your ability to process billions of queries a month, your ability to have really good real-time SLAs and reliability. That's what we do.
We also focus on search labs.
We focus on providing LLMs pre-training data, post-training data, and web search at inference.
So we partner with these labs.
We are their search lab.
They are the model lab.
And we have many, many relationships with many of the frontier models or the open weight models that you probably use today. That partner with us.
And David will talk in a second about one of those experiences where we helped NVIDIA's Nematron post-train.
So simply put, we are the partner to most of the models: open weight or closed weight out there, to search the web. We are the partner to most of the leading AI agent companies to search the web. That's what we do.
I'd like to now introduce Ryan Lee, our Head of APAC.
Hello, everyone. I am Ryan.
接下来我用中文说，我就说一分钟时间。
为什么you.com要设一个亚洲的总部，然后我们在这里布了我们专门的这个服务的各个的工程师，
还有所有的这个业务的团队？
因为我们知道中国的这个产品，它要在海外。
然后它要去搜索全球的信息，我们是需要在第一线给大家提供这样的服务。
我现在是负责这个you.com在APAC这边的业务。
我想说的是，我们的产品，首先在亚洲已经有非常多的公司在使用了，不管是中国的互联网大厂，
还是中国领先的AI model labs，他们都会在这个大模型的推理当中，或者在训练当中用到我们。
然后我们知道就是很多产品，它都有一个帕雷托的曲线。
你如果需要最好的性能，它的价格会有一些compromise，然后如果那个如果有性价比的问题，有的时候会带来性能的问题。
但是我们的产品在搜索这个领域当中，我们在帕雷托的曲线上面的各个部分都有很好的解决方案。
不管你是做大规模的推理、AI to C，还是对于一些非常需要这个高精尖或者是那个data zero retention的一些客户，
我们都有解决方案。
所以我们希望就是在中国的市场能够把这些面对面的带到你们的业务团队，从零搭建你们的产品，
然后帮助从产品的全生命周期去帮助你们的大模型，你们的基座和实时和全球数据进行实时的对接。
而且我们的服务意识和我们的服务的能力非常的强，我们能提供24小时的服务，能够覆盖整个欧美和亚洲的所有市区。
因此我希望有机会可以和大家在线下多聊聊，然后对于整个AI出海的所有话题，我也可以给大家提供很多想法或者情绪价值。非常感谢能够有机会和大家在这里见面，我们线下见。
谢谢。
Now next is our founding engineer, David, who will give us a really nice case study.
Hi.
大家好。
要是很想加Ryan的微信，这个就是让你们拍一下吧，我给你们一秒钟。
Alright, I'll quickly introduce myself while everyone is doing that.
大家好，我是David。
我在you.com， I
lead field engineering here, both worldwide and in Asia.
我是在中国出生的，但是我现在是在纽约，所以我其实是24小时都可以给大家服务。
所以我现在就想讲一下我们跟NVIDIA和CoreWeave合作的一个case study。
所以我们就是跟NVIDIA一起合作，就是说怎么可能就是搞个open weight的这个30B的模型，
然后让它跟一个solid的NVIDIA solid的模型在web browsing和research和browsing是一样的performance。
所以为什么用这种open weight的model，是因为他们是特别token efficient，而且他们要是你在data center里面用，是特别inference efficient as well。
所以就大概看着这个stack吧，所以我们就是用了几个trainer这个policy，
第一个就是我们有这个NVIDIA做SFT和用他们的模型，这个NemoGen里面做RL，
然后在CoreWeave的platform上也在RL，然后最重要其实就是你这个RL的data set，
这个RL data set其实是你做这些后训练的时候是比那个tooling或者environment更重要的。
为什么？
是因为要是这个模型有够深难度的问题，
它可以自己做些后续训练的时候做些学习，然后可以improve它的overall performance。
所以看一下这个base model吧，所以这个base model在一个benchmark上，
我们用了Browsecom的benchmark，
Browsecom是大概1200多个问题是multi-hop这种browse web research的问题，
做了一些valuation。
所以这个base model在Browsecom是有37分，大概37分，
然后平均出来说每个问题是168个tool call，然后用了差不多3 to 5 million，
300万到500万的token，确实是很多的。
然后我们也看到一些，一个就是稍微小一点的model，就是不是特别强的model，会有很多不一样的failure mode。
所以要是说在做这些特别复杂的research问题时候，这些模型可能会有些东西就是叫death loop，所以这
是 this is when a model will search over and over and over again without finding the right inform
ation.
也会有一些东西就是weak tool use，因为这个模型不知道怎么用互联网搜索，不知道怎么用web browsing，
它其实是见到这些特别复杂的问题的时候，它 it doesn
't know how to react properly.
然后最后其实有时候这模型可能也会查到对的答案，但是因为它自己不知道对的答案是怎么来到的，它可能会再去做更多搜索，做更多这些tool call，或者用更多token，这是特别inefficient。
所以刚才就是大概说了一下，就是做RL data set是其实是做后训练的时候是最重要的一个部分。
所以为什么？
因为要是你看个模型的pre-training的corpus，它都应该会在互联网上差不多全的token都有了，
它自己的internal knowledge都有很多这种facts。
所以你要找一些特别复杂的问题，一些问题不会在一个模型的knowledge里面来做后训练，
所以它不会直接去在它的weight里面拿一个答案出来，它会学习怎么用这些网络搜索的tool、网络browsing的tool和做更多reasoning。
所以因为you.com是有自己的一个互联网搜索的API，我们其实有一个东西就是叫个web graph，
这个web graph你可以想 it's just a
basically
a cyclic graph 或者cyclic graph
of all of the web pages, hundreds of billions of web pages in the world, and then there's backlinks and links, so there's back edges and edges linking every web page.
所以这样我们可以自己算一些，就像Google或者Bing的page rank，就是这些分数，
或者agentic的relevance的分数。
所以我们其实就是看哪些网站其实是稍微不是特别popular的网站，就是medium popularity的网站。为什么？
就是因为这些网站的这些信息就可能不会在这个模型的weight里面。
但是然后要是你看特别特别popular的网站，其实这些网站很多字就是其实是没用的，就像Google的homepage，
或者Vanta的SOC2 logo的这个URL，因为特别特别多网站都有它们。
然后要是你看特别rare或者unpopular的网站，这些很多字是long tail或者spam，所以这些也不是特别relevant，
你就要看中间popularity的网站来做这个data set。
然后你拿到这些网站的时候，我们是用了差不多几千个，你可以用个模型在它这个page content里面做一些Q&A pair，
然后这样就可以有个特别复杂的RL data set来让这个模型做后训练。
所以我们拿我们自己的proprietary data，然后再加了一些open source的data，
像OpenSeeker或者A searcher的这些subset，来做了这个RL data的data set。
然后我们再做了另外一步骤，就是decontamination，你做RL的时候，
你不想你data set里面就是会有这些RL benchmark的答案，所以你要做decontamination。
做完decontamination之后，
我们就用这个base model NemoTron 3.5 Lightning来做一个pass at 8 square，
就是先给它做8个run。
为什么我们会做pass at 8？
就是因为你不想就是在RL这个data set里面做用太复杂或者太简单的问题。
要是一个问题100a database times，the model can answer the question，
那其实这个问题是没用的，这模型都已经会做这种东西了。
要是这个问题是太复杂的，就是说明0 out of 8 pass rate，那说明这个可能这模型可能不够复杂，
这个the model may not be capable enough to answer these questions。
So those are discarded as well.
所以留下来的问题就是说pass between 1 and 7，这些就可以用来当你的RL data set。
所以我想其实今天说的就是最重要的这个，就是你可以用小的data set来做一些很大的performance gains。
要是你跟另外一些data set比，像Web Sailor或者OpenSeeker和A searcher，
它们比我们的大几倍，但是它们我们做的performance gain其实是跟它们差不多一样的，用一个特别小的data set，
我们一共是有差不多5000个SFT trace，1500个RL task，然后一共只要花8个小时来做RL，来做后训练。
我们这些1500个RL task都是用我们这个web graph和搜索的API来做的，
所以其实不是跟另外一些RL的那些method那么复杂。
因为有时候做RL你可能要做用一些human来做这些task，或者做RLHF，
这全部是RLVR。所以从时间角度来说，其实是挺简单的。
所以最后就是结果是怎么样。
一共我们就是要是你记得，就是base model的performance是37分，
中文RL中文后训练时候我们在base model performance已经变成45.45分，
在browse comp这个benchmark上。
但是total是8点几，8.5分的performance gain，但是其实是23%的relevant，
22%的relative gain。
然后我们还看到就是个很interesting的behavior，你做后训练的时候，其实你就是看这个模型拿的答案是不是对的，
你不是说
you don't reward the model for efficiency but because the model learns more about how to use the relevant tools and your RL environment and it also learns how to solve the tasks that you give in the model it actually becomes more efficient as a side effect so you're actually seeing that you can both gain performance and efficiency when you're doing RL
所以最后就是看是SFT可能可以有3分的gain，然后后来的gain就是5点几分的gain就是在RL这部分。
To make it more concrete,
I can give an example here.
所以这个例子就是browse comp一个特别复杂的问题，
所以这个问题就是说一个公司是2013年和2023年之间被收购的，然后这CEO收购的时候是从一个加州大学毕业的，
然后他在大概说他车，他卖这个light bulb的时候他是开哪种车，这个问题其实从模型角度来说不是个特别简单的问题。
It needs multiple steps, multiple hops, and a long, quite a long amount of reasoning to accomplish and answer the question.
所以 if you look at the model 就是看这个模型就是后训练之前就是最基本这个model，
它来回答这个task，它用了313个tool call，所以一共用了150个搜索，118个web fetch，
然后用了buttons。
1.3 million
tokens 然后它还其实最后它答案还是错的，但是要是你看后训练后这个模型的behavior是怎么样，
这个模型就是看到用了一共这种7个tool call，3个互联网搜索，1个web fetch，
然后只用了7万多个token。
为什么这个模型后来会这么好，是因为这个模型第一次就拿到答案了，然后它就是做了verification，
它自己知道它学了就是说要是你拿到答案你可以做一些verification，你不用再continuously搜索。所以这个就是个very interesting case of model behavior improving after post-training.
我现在只有40几秒，所以很快就说吧，这个可能是最重要的部分
The generalized what your process might be for post-training or RL, one, start with strong tools, in this case we started with strong search,
but you want to start with the strong tool for anything that you're doing.
Build questions, with representative datasets, or in this case build questions from the real web.
Filter by difficulty, that's very important for gRPO and RLVR.
You can do SFT on your own traces, so rejection sampling, SFT, and then do gRPO.
And then finally, measure accuracy and efficiency you can kind of do a binary rubric or a multi-step rubric.
Oh, I was supposed to finish on the thank you slide, but thank you, appreciate it.
好。
Alright, thank you you dot
coms team.
然后谢谢you dot com
