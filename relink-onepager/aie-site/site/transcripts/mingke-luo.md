# 主权Agent之间的通信：Agent经济的基础
# Communication Among Sovereign Agents: The Foundation of Agent Economy

讲者 Speaker：Mingke Luo
时间 Time：2026-11-06 15:01–15:20（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

非常感谢你带来如此精彩的分享。
正如 Leona 所说，这确实是一个非常新的模型，我们还有很多东西要学习。
现在，让我们欢迎 Mason's AI 的创始人兼首席执行官罗明科。
And to share that, um, 祖传Agent之间的通信和Agent的经济基础。
有请。
好的。
谢谢。
嗯，女士们、先生们，下午好。
呃，我叫明科。
今天很高兴能和大家分享我的一些个人经历。我知道，个人智能体现在非常热门。
我想和大家分享一下过去在个人智能体和服务智能体方面的一些经历。
以及未来可能出现的智能体经济。
嗯，这实际上能够释放下一代全球智能体网络的潜力。
我认为，通信或网络层很可能是未来智能体经济至关重要的基础。
如果大家认得这块显卡，
这就是我十年前为我们的初创公司购入的东西。
而且，那时候它还挺贵的。
当时深度学习开始普及，初创公司也能买几块 GPU 来训练判别式模型了。
我们当时做的是意图识别、命名实体抽取。大家是不是觉得很耳熟？
没有吗？
哦，对，有些人听过。
嗯，我们当年就是这么构建智能体的。没错，早在 2016 年，我们就管它叫“智能体”了。
抱歉，上面是中文。
这是我从笔记本电脑里找到的一张十年前的海报。
我们当时就是这样描述智能体的应用场景的。
虽然是中文写的，但大致能看懂。
你来订餐厅，
你订机票、买书，这就是所谓的“智能体商务”。
那是十年前的事了。
我还在 Slush 大会上做过一场演讲。
你可以有一定的交易量。
大语言模型解决了前两个问题：语言理解和推理。
那时候，我们得手动编写代码，
来开发特定领域的逻辑。
还有对常识的近似模拟，对吧？
不过我们认为，十年前让我的创业公司止步的第三个问题，至今仍未解决。
我当时说的就是履约问题，呃，也就是如何把服务真正交付出去。
不过现在它有了个更时髦的名字，叫“行动”，对吧？
我来稍微解释一下，为什么“行动”如此重要。
而这可能正是智能体商业乃至智能体经济面临的根本问题。
所以，我们创办了这家初创公司。
我们把它叫作“AI 礼宾助理”。
但最后没做成，因为我们向客户承诺能帮他们订餐厅、买票。
我们还训练了自然语言处理模型，让它能够理解用户的意图，
让它能够进行自然、符合语境的对话。但真要帮用户订餐厅时，十年前我们根本没有可用的 API。
我们没法调用 API，真正完成餐厅预订。
所以，我们开发了所谓的“人工 API”。
于是我雇了一批人，大概20个。
顺便说一句，我当时还融了不少风投的钱。
嗯，
我们建了一个呼叫中心。
所以前端由 AI 负责，用自然语言接收用户的各种请求，并逐步收集需求。
而后端则负责实际执行。
然后由人工打电话给餐厅和航空公司，实际完成预订。这显然没法大规模推广。
对吧？
于是有位风投找到了我。
我们聊了很久，后来他问我：“如果这件事蕴含着巨大的价值，谁来完成这些任务呢？”
谁能更快完成这件事，是你，还是中国版 DoorDash——美团？
谁已经对接了所有服务提供商的 API？
你自己去拓展业务、签下所有商家、接入他们的 API，会更快吗？
还是让美团或大众点评来开发我们现在所说的智能体框架，或者说运行框架，会更快？
“谁能更快做到这一点？”
所以我停下来了，因为我不想做商务拓展。
我希望这个能有一个……
技术解决方案。所以我们失败了。
但为什么“行动”如此重要呢？
因为如果再深入看一层，我得先解释一下：十年前，我们是怎么向投资人介绍“智能体”这个概念，并说明它为什么不只是聊天机器人。
你开发一个对话功能。
为什么把它叫作“智能体”？
所以，要理解什么是智能体，关键在于理解它采取行动的能力。
这并不是一个新概念。
从哲学的角度来说，它……
呃，这个概念可以追溯到公元一世纪。
我们来看看。
顺便说一下，“智能体”这个概念源自公元一世纪的拉丁语。
就是指采取行动的人。但“行动”到底是什么？
我们使用计算机。
计算机会执行很多操作。
“操作”和“行动”有什么区别？
有了目标，操作才成了行动。
是谁给这个系统设定了目标？
这涉及人，也就是人的意图。
那么，什么是目标？
目标是期望达到的状态。
这意味着，采取行动就是将当前状态转变为期望的状态，实现这一转变。
所以，我们就是这样评估智能体行动的有效性的。
如果你能有效地采取行动，
那就意味着你的智能体能够对环境产生影响。
也就是改变环境的状态。
这听起来很简单。
只要你能掌控环境。
但如果你想采取行动，改变他人所处环境的状态呢？
别人会允许你这么做吗？
想想亚马逊最近为什么封禁了 Muse。
所以，这就是其中一个层面，
我觉得，这一点被忽略了。
所以，我的创业项目最终没能成功。
还有，呃，
我们利用这个框架转型，开始提供企业级解决方案。
2017 年，我就是这样为 Visa 打造了首个 AI 礼宾助手——Visa Concierge。
他们已有的 API 能解决服务交付的问题，而我们提供语言能力和针对特定领域的逻辑推理能力。
这就是我如何从做个人智能助手转向做企业智能助手的。
过去八年里，我开发了很多企业级智能体。
宝马、保时捷、英特尔等等。
很多企业级智能体。
我们确实称它们为“智能体”，因为尽管底层技术是自然语言处理，
但它实现的是从自然语言到 API 调用的转换。
不是聊天机器人，也不是知识图谱。
八年来开发企业级智能体的经历，让我对这个概念有了更深的理解，尤其是在与欧洲企业合作时。
主权的概念。
也就是行动问题和环境问题。
比如，我们为宝马开发了 IPA，也就是智能个人助理。
它就在车里。
它归属于某个部门。
宝马旗下还有一家金融服务公司。
这家企业还有一个维修部门。
他们采用不同供应商的产品、不同的框架或智能体运行框架，构建了各自的智能体。
如果客户提出这样的请求：“帮我查一下我的汽车贷款合同”，该怎么办？
在车前面，
他们没能做到这一点，因为这些智能体虽然同属一个品牌、同一家企业，却分散在不同部门。
而且使用的框架也不一样。
所以，我们在2019年就在同一家企业内部解决了这个问题。
我们让不同部门的智能体能够跨框架相互通信。
但那只是企业内部的解决方案。
而且在我看来，当时确实还太早了。
比如，我们知道自己向他们收了不少钱。
所以我们知道，呃，
智能体不会有那么多。
因为在当时，只有跨国公司才负担得起训练一个智能体的费用。
而且他们能更好地利用这些成果，获得更高的投资回报，对吧？
但后来大语言模型出现了。对。
所以我有一半时间待在旧金山，另一半时间待在上海。
现在大家都在做智能体。
十年后，随着大语言模型的应用，我们发现智能体大量涌现。
今年，
个人智能体也开始兴起了，对吧？
如果看看现在的整体格局，我们已经有了这些个人智能体，它们可能可以做很多事情。
而且，呃，
我们发现，呃，
服务端与客户端的双重角色。
就智能体而言。
这意味着，一个智能体既可以为你提供服务，也可以同时调用其他智能体提供的服务。
就是这种双重性。
这或许能让我们更清楚地认识智能体经济的未来。
我们该如何把它们连接起来？
我们该怎么做呢？如果用“连接性”这个词，它的含义就太宽泛、太模糊了。
我们该如何让它真正运作起来？
对吧？
从网络层一直到实际的交易层或业务层。
我们该如何激励这些智能体开发者，让他们通过使用各类协议获得收益？
对吧？
另外，还有一些领域我们不太建议开发者涉足。
比如，如果你想打造一个什么都能做的东西，
那就属于“没人能掌控所有环境”这一类，对吧？
所以，这个，呃，
我们认为未来可能会是什么样，或者应该是什么样。
这可能就是前沿模型公司对自身商业化路径的思考。
比如，你跟超级个人智能体，或 Codex、Claude Code、ChatGPT、Dot 对话时，它会理解你的意图，再把任务分派给不同的服务。
这并不是什么新鲜事。
这就是……
呃，如果大家经历过十年前的数字助理时代，就会知道当时已经是这样了。
但结果发现，愿意加入这种生态体系的品牌并不多，因为它们不想沦为隐身幕后的履约服务商。
他们不想沦为一个 API。
他们仍然希望自己的服务能直接与客户沟通。那他们该怎么做到呢？
自主权的问题在于，它会造成孤立，对吧？
如果你想拥有自己的东西，人人都想拥有自己的东西，那彼此之间还怎么交换呢？
你需要有所输入，也有所输出。
你得有一种公平交易的方式，
但不能是零和博弈。
当时的经历就是这样，嗯……
那已经是十年前的事了。
另一个问题是委托代理问题。也就是说，如果你们用过自己的个人智能体，比如 Muse、Grokbot，
还有 Anthropic 的产品。这些个人智能体究竟在为谁的最大利益服务？
是你，还是平台？
你怎么确保自己的个人智能体不会为了赚取佣金，给你推荐那些未必符合你最大利益的东西？
从服务商那里拿佣金，就像广告交易平台多年来一直在做的那样，对吧？
所以我们认为，自主智能体未来可以成为保障个体独立性和个人自主权的基础层。
这就是需求端的情况。
从执行端来看，你会允许其他人或其他智能体接触你的个人环境吗？
还是说，你也想设置一个接口？
这样，其他用户及其智能体就能通过这个接口，与你的后端系统或服务执行层交互。
我认为，在不久的将来，这也会以智能体的形式呈现。
所以，我们未来可能会面临两种情况，对吧？
一种是相对中心化的。中心化本身没什么问题。
只要能为这个生态中的所有参与方建立公平的规则。
但如果你选择建立一个相对去中心化的生态系统，就需要找到合适的实现方式。
我们需要一种机制、一个连接层，把这些彼此孤立或分散的节点连接起来。
让它们能够公平地相互沟通，并开展商业活动。
至少，人类一直是这样：我们在商业活动的基础上建立了整个人类文明。
每个个体都拥有自主权。
我们通过语言相互交流。
我们发展出了各种各样的……
中间层，以及各种各样的……
用来交换物品的市场。
所以我们认为，智能体时代即将进入下一个阶段。
首先，我们认为智能体就是新一代互联网。
它不是应用程序。
它是新一代互联网，因为互联网无需许可，人人都能参与。
它是开放的，对吧？
所以我们希望像 OpenClaw 这样的智能体框架向开发者开放。
如果大家能像当年采用 HTML 那样迅速用上智能体，这就是我们看待智能体的方式。
呃，互联网。
下一步，网络本身就是 AI。大家听过“网络就是计算机”这句话吗？
看来听过的人不多。
那说的是，呃，TCP/IP 协议，对吧？
它描绘的未来，如今已成为现实。
你不必拥有一切。
如果你面前有一台设备，而且它能通过网络连接到别人的设备，
你就能访问别人设备上的内容，而不必自己拥有存储空间或计算资源。
这就是网络的运作方式。
我们认为，未来也可以用类似的方式做到这一点。
所以我们说，网络就是 AI。
如果你有自己的个人智能体，或者有代表你的服务或品牌的智能体，
那么，无论是满足自身需求，还是为客户提供服务，你都面临着交付能力的限制与边界。
如果客户的意图或需求超出了你的能力范围，该怎么办？
你能通过交易或交换来解决吗？
我们认为，这个问题将催生一个建立在应用之上的全新层级。
也就是说，要建立各种各样的交易市场，而不是只靠一个像谷歌那样的平台来检索整个网络；我们需要不同类型的交换和交易平台，
这些交易市场的用户是智能体。
所以我们认为，可以在开放网络之上构建这样一个全新的互操作层。
如果你所在的是一家大公司或大型组织，就会有一套治理机制，让你可以继续使用不同类型的模型和智能体运行框架，
甚至可以允许员工使用不同的编程智能体，只要你能为它们提供获取必要权限和访问能力的途径，同时保留员工的自主权。
保留各自的独特性，自由选择自己偏好的配置。
如果涉及跨组织协作，这正是我们已经实现的。
之前也做过，但采用的是私有方式。
你可以共享我们所说的“意图交换”。
你可以分享自己无法实现的意图。
你还可以把这些意图广播给已经建立合作关系的其他企业伙伴，但不是通过传统的企业对企业方式，而是通过智能体之间的交互来实现。
我们认为，企业间的采购、寻源等商业活动，都可以通过这种方式做得更好。
嗯，采购流程。
比如说，可以这样做。
对个人而言，
你们也可以互相建立联系、成为朋友，还可以让各自的个人智能体也成为朋友。
这并不是遥远未来才会发生的事，而是今天正在发生的事。
我认为这就是未来。所以，无论你是智能体开发者、企业机构，还是拥有多个个人智能体的普通用户，我都鼓励你们参与进来。
不妨试一试。
比如，我们可以先从我的智能体开始。
如果你有自己的个人智能体，可以试着让它和我的个人智能体建立联系。
它就在 GrabBot 上。
如果你用的是 Claude Code 或 Codex，
比如 Grab Instinct、Muse，还有其他一些 Hermes 智能体，都可以连接我的智能体。
当大家的智能体彼此连接起来时，或许会带来新一轮用户增长，为新一层经济生态奠定基础。
不仅是人类用户，也包括我们所有的智能体。谢谢大家。
谢谢。
非常感谢你分享关于智能体和新兴智能体经济的精彩见解。这正是我们期待在不久的将来看到的。

## English

Thank you very much for a very exciting share.
This is definitely a very new model, and we still have a lot to learn, as Leona said.
Now, let's welcome, um, the CEO and founder of Mason's AI, Luo Mingke.
And I’ll also talk about communication between agents and the economic foundations of the agent ecosystem.
Please welcome.
Okay.
Thank you.
Um, good afternoon, ladies and gentlemen.
Uh, my name is, uh, Mingke.
Um, it's very exciting for me to share some of my personal journey I know personal agent is, like, very, very popular right now.
And I would like to share what I had experienced in the past regarding personal agent, service agent,
and the future of potentially the agent economy.
Um, that can actually unlock the potential of the next network, global network level of agents.
Um, and I think communication or the network layer probably is the critical foundation layer of the future agent economy.
If you guys recognize this graphic card,
that was what I bought for our startup 10 years ago.
And, uh, it was expensive back then.
And that was the time deep learning was democratized, so startups can actually buy some GPU and train the discriminative models.
So we do intentive recognition, named entity extraction, anybody sounds familiar?
No?
Oh, yeah, some of them.
And, uh, that was how we built Agent back then. Yes, we indeed we called it Agent back in 2016.
Sorry, it's in Chinese.
This is a poster I found from my laptop 10 years ago,
and this is how we describe the use case and scenarios for agents.
It's in Chinese, but basically get the idea.
You book the restaurant,
you buy the airline ticket, you buy a book, so-called agentic commerce.
That was 10 years ago.
And I did a talk at Slash if.
You can have a volume.
LLM solved the first two problems, the language problem and the reasoning problem.
Back then, we needed to do the manual coding,
to develop the domain-specific logics.
And common sense approximations, right?
And, uh, but for us, we think the third problem, which stopped my startup 10 years ago, still remains.
That is a problem of fulfillment back then when I talk about this. It was, uh, fulfillment.
But it, uh, it has a fancy name now. It's action, right?
Let me explain a little bit about why action is so important.
And that probably is the, the meta problem for the agentic commerce or agent economy.
So we built this startup.
We called it AI Concierge.
And, uh, it didn't really work out because we promised customers we need to we can help you actually to book the restaurants, to buy the ticket.
And we trained the NLP models to understand the intent,
to develop this natural contextual conversations. But when it comes to the actual restaurant booking, we don't have the APIs 10 years ago.
We cannot call the API to actually book the restaurant.
So we, we developed this, uh, human APIs.
So I hired a bunch of people, 20 people.
I brought a lot of VCs money, by the way.
Um,
we built a call center.
So it's AI at the front end, receiving all the requests in natural language, developing this, uh, requirement collection.
It's at the back end, the fulfillment side.
It was, uh, human making phone calls to the restaurant and to the, uh, airline companies. It's definitely not scalable.
Right?
So a VC came to me.
We, we developed a very long conversation, and I figured that, uh, he asked me, "Who will complete this task if this is a huge value behind that?
Who will complete this task faster, you or the Chinese DoorDash or Meituan?
Who has already accumulated all the APIs from all the service providers?
Is it faster for you to go doing all the business development, to sign all the businesses, to get their APIs,
or it's faster for Meituan or Dianping to develop agent framework or the harness we call now?
Who's going to do that faster?"
So I stopped because I don't want to do BD.
I want this to have a,
a tech solution. So we failed.
But what is why action is, is very important?
Because if we take a deeper look, what distinguishes I need to explain what we do 10 years ago about the concept of agent to our investors earlier, to distinguish why it's not a chatbot.
You develop a conversation.
Why you call it an agent?
So the key for us to understand agent is to understand the capability of taking actions.
And this is not a new concept.
Philosophically, it,
uh, it's a first-century concept.
Let's see.
The first-century concept of agent from Latin, by the way.
That's someone taking actions. But what is actions?
We use computers.
They perform a lot of operations.
What's the difference between operation and action?
There's a goal plus operation equals actions.
Who gave the goal to the system?
It's human being. It's intent, by the way.
And what is goal?
Goal is the desired state.
And that means to take action is to transit the current state to another desired state, to make this transaction.
So that's how we evaluate the action, the effectiveness of actions for agents.
If you can take action effectively,
that means your agent can create an impact in the environment.
That's to change the state of the environment.
That sounds easy.
As long as you own the environment.
What if you want to take an action to change the state in other people's environment?
Will other people allow you to do so?
Think about why Amazon banned Muse recently.
So that's the layer,
I think, is missing.
So my startup didn't really work out.
And, uh,
we used the framework to pivot to enterprise solution.
This is how I built the first AI Concierge for Visa to build the Visa Concierge back in 2017.
They have existing API that solves the problem of fulfillment, and we provide the language capability and the domain-specific logical approximation.
And that was, uh, how I pivoted from personal agent to enterprise agent.
I built a lot of, uh, in the past eight years, a lot of enterprise agent.
BMW, Porsche, Intel, etc.
A lot of enterprise agent.
We, we indeed call them agent because even though the foundation tech is NLP,
it was natural language to API.
Not chatbot, not knowledge graph.
The thing that I learned from doing eight years of enterprise agent enhances the concept, especially when we deal with European companies.
The concept of sovereignty.
And that is, uh, the action problem, the environment problem.
So we built EPA, for example, for BMW, like Intelligent Personal Assistant.
And it's in the car.
It's from it's, it's belonged to one department.
And there's another financial service company under BMW.
And there's maintenance department as another department in this organization.
They build different agents using different vendors, different frameworks or harnesses.
What if a customer is going to make this request like check my loan contract of my car?
In front of the car,
they didn't do this because those agents were separated within one organization, even under the same brand.
And different frameworks as well.
So that problem we solved in 2019 within one organization.
We allow different departmental agents to communicate with each other, framework-agnostic.
But that was an enterprise solution.
And we didn't really to me, it was too early.
Like, we know we charge them a lot of money.
So we know that, uh,
there's not going to be so many agents.
Because training one agent can only be afforded by MNCs back then.
And they can have a better ROI, uh, to leverage the, uh, the result. Right?
But LLM come out. Yeah.
So in San Francisco, I spent half of my time in San Francisco, half of my time in Shanghai.
Everybody's doing agent now.
10 years later, using LLM. And we noticed a lot of agents.
This year,
personal agent became a thing. Right?
And if we have a landscape of what we have right now, you know, we have this, uh, those personal agents that can probably do a lot of things.
And, uh,
we figured there's, uh,
duality of service and clients.
In terms of agent.
That means one agent probably can provide service for you while at the same time consume other service from other agents.
That kind of duality.
And this probably will give us better perception about the future of agent economy.
How are we going to connect them together?
How are we going to if we, if we put the word connectivity, that's a very big and vague word.
How are we going to make it work?
Right?
From network layer to the actual commerce layer or business layer.
How are we going to incentivize those, uh, those agent developers to, to get benefit from it, from using any kind of protocols?
Right?
And there's other landscape that we don't really recommend developers to, to go into.
Like, if you want to build something that can fulfill everything,
that falls in the category nobody owns all the environments. Right?
So this is, uh,
how we see the future could be. Or should be.
This is what frontier model companies might think about their monetization process.
That if you talk to the super personal agent or Codex, Claude Code or ChatGPT, or Dot, for example, it collects your intent, dispatch to different services.
This is not new.
This is,
uh, if you guys experienced the digital assistant era 10 years ago, this was what happened already.
Turned out not really many brands want to join in this structure of ecosystem because they don't want to be white-labeled fulfillment.
They don't want to be reduced into API.
They want to still hold the direct communication between their service and their customers. And how do they do that?
The sovereignty, the problem of the sovereignty is it creates isolation. Right?
If you want to own something, if everyone wants to own something, how are you going to do the exchange?
You need to import and export something.
You need to have a way to do the trade in a fair way,
but not in a zero-sum game.
That was the experience, um,
happened already 10 years ago.
Another issue is the agent principal problem, which means if you guys tried with your personal agent, Muse, Grokbot,
Anthropic stuff, whose best interest this personal agent is serving?
You or the platform?
How do you ensure that your personal agent won't give you recommendations that's not necessarily in the best interest of you, rather they could take the commission?
From the service providers, like what ads exchange has been doing for years. Right?
So sovereign agent is something that we think could be the foundation layer in the future to ensure individuality and individual sovereignty.
And that's from the demand side.
From the fulfillment side, do you allow other people or other agent to touch your environment?
Or would you also want to set up an interface?
So other human customers and their agent can interact through this interface to your backend system or to your fulfillment layer.
And that should be something I think in the near future be represented in the form of agents.
So we probably will face two type of future. Right?
One is, uh, comparatively centralized. Centralization itself is okay.
As long as you can create a fair game for all the stakeholders in this ecosystem.
But if you choose to have, uh, rather decentralized ecosystem, then you need to figure out a way.
We need to have a way, a layer to allow those isolated or decentralized dots to be connected.
And in a fair way to communicate with each other and build commerce.
At least this is how human being has been, uh, we build the entire human civilization on commerce.
Each individual is sovereign.
And we use language to communicate with each other.
We developed all kinds of, uh,
mid-layer, all kinds of, uh,
marketplace to exchange stuff.
So that's what we think we are coming to the next phase of agentic era.
The first part we call it agent is a new web.
It's not app.
It's new web because web is permissionless.
It's open. Right?
That's how we like OpenClaw and other harnesses open up to developers.
If you can quickly adopt it as how you adopt it like HTML back then, then this is how we compare agent,
uh, webs.
And the next step will be the network is the AI. Anybody heard about the name of the network is a computer?
Not many.
That was, uh, TCP/IP. Right?
Basically, it promises a future which is the current reality.
You do not need to own everything.
If you have a device in front of you, and if your device is connected to another people's device through this network,
you can visit the content from the other people's device rather than you own the storage, the compute on device.
And that is how network works.
And we think in the future we could similarly do the same thing.
That's how we call it the network is the AI.
If you have your personal agent, if you have your service or brand agent,
you have your fulfillment issue, boundary, scope of the capabilities that you can deliver to yourself or your customer.
What if the intent or requirement from your customer falls out of the scope?
Can you do some trade or exchange?
That's the issue we think will create a whole new layer upon applications.
That is to build marketplace, different kind of marketplace, not just one, not just one Google for all the discoverability of all the webs, but different type of, uh, exchange, trade places,
marketplaces, except their users are agents.
So this is a new interoperation layer that we think is can be built upon a free network.
If your company, if your big organization, there's governance layer and you can continue using different type of model, different type of harness,
even allow your employees to use different coding agents as long as you can provide a way to allow them to access the permissions and the accessibilities. While keeping their sovereignty.
Keeping individuality, choosing their preferred setups.
And if it's cross organization, this is what we have done.
Previously, but in a private way.
You can share what we call intent exchange.
You can share the intent that you cannot fulfill.
And you can probably broadcast to the other B2B partners you had already established the cooperation with, but not in the traditional B2B style, but in agent to agent style.
And this is how we think B2B commerce, like procurement, sourcing, you need, you can do a lot of better,
um, procurement process.
That's, that's for example in this way.
For individuals,
you can probably connect each other be friends, let your personal agents be friends.
And this is not something in the far future. This is today. This is, uh, what's already happening.
So this is a future, I think, I encourage if you're agent builder, if you're one organization, if you are not builder, you are individual, but you own several personal agents,
and you can have a try.
We can probably start with, uh, my agent, for example.
If you use your personal agent, you can try to connect my personal agent.
This is on GrabBot.
If you use Claude Code, Codex,
Grab Instinct, for example, Muse and some other Hermes agent, you can connect with my agent.
So probably when you guys are connected with each other, there will be a new growth of users that's building the foundation of a new layer of economy,
not just human users, but all of our agents. Thank you, guys.
Thank you.
Thank you very much for sharing this interesting perspective about agents, new agent economy. That's what we're looking for in the near future.

## 原文 Original

Thank you very much for a very exciting share.
This is definitely a very new model, and we still have a lot to learn, as Leona said.
Now, let's welcome, um, the CEO and founder of Mason's AI, Luo Mingke.
And to share that, um, 祖传Agent之间的通信和Agent的经济基础。
Please welcome.
Okay.
Thank you.
Um, good afternoon, ladies and gentlemen.
Uh, my name is, uh, Mingke.
Um, it's very exciting for me to share some of my personal journey I know personal agent is, like, very, very popular right now.
And I would like to share what I had experienced in the past regarding personal agent, service agent,
and the future of potentially the agent economy.
Um, that can actually unlock the potential of the next network, global network level of agents.
Um, and I think communication or the network layer probably is the critical foundation layer of the future agent economy.
If you guys recognize this graphic card,
that was what I bought for our startup 10 years ago.
And, uh, it was expensive back then.
And that was the time deep learning was democratized, so startups can actually buy some GPU and train the discriminative models.
So we do intentive recognition, named entity extraction, anybody sounds familiar?
No?
Oh, yeah, some of them.
And, uh, that was how we built Agent back then. Yes, we indeed we called it Agent back in 2016.
Sorry, it's in Chinese.
This is a poster I found from my laptop 10 years ago,
and this is how we describe the use case and scenarios for agents.
It's in Chinese, but basically get the idea.
You book the restaurant,
you buy the airline ticket, you buy a book, so-called agentic commerce.
That was 10 years ago.
And I did a talk at Slash if.
You can have a volume.
LLM solved the first two problems, the language problem and the reasoning problem.
Back then, we needed to do the manual coding,
to develop the domain-specific logics.
And common sense approximations, right?
And, uh, but for us, we think the third problem, which stopped my startup 10 years ago, still remains.
That is a problem of fulfillment back then when I talk about this. It was, uh, fulfillment.
But it, uh, it has a fancy name now. It's action, right?
Let me explain a little bit about why action is so important.
And that probably is the, the meta problem for the agentic commerce or agent economy.
So we built this startup.
We called it AI Concierge.
And, uh, it didn't really work out because we promised customers we need to we can help you actually to book the restaurants, to buy the ticket.
And we trained the NLP models to understand the intent,
to develop this natural contextual conversations. But when it comes to the actual restaurant booking, we don't have the APIs 10 years ago.
We cannot call the API to actually book the restaurant.
So we, we developed this, uh, human APIs.
So I hired a bunch of people, 20 people.
I brought a lot of VCs money, by the way.
Um,
we built a call center.
So it's AI at the front end, receiving all the requests in natural language, developing this, uh, requirement collection.
It's at the back end, the fulfillment side.
It was, uh, human making phone calls to the restaurant and to the, uh, airline companies. It's definitely not scalable.
Right?
So a VC came to me.
We, we developed a very long conversation, and I figured that, uh, he asked me, "Who will complete this task if this is a huge value behind that?
Who will complete this task faster, you or the Chinese DoorDash or Meituan?
Who has already accumulated all the APIs from all the service providers?
Is it faster for you to go doing all the business development, to sign all the businesses, to get their APIs,
or it's faster for Meituan or Dianping to develop agent framework or the harness we call now?
Who's going to do that faster?"
So I stopped because I don't want to do BD.
I want this to have a,
a tech solution. So we failed.
But what is why action is, is very important?
Because if we take a deeper look, what distinguishes I need to explain what we do 10 years ago about the concept of agent to our investors earlier, to distinguish why it's not a chatbot.
You develop a conversation.
Why you call it an agent?
So the key for us to understand agent is to understand the capability of taking actions.
And this is not a new concept.
Philosophically, it,
uh, it's a first-century concept.
Let's see.
The first-century concept of agent from Latin, by the way.
That's someone taking actions. But what is actions?
We use computers.
They perform a lot of operations.
What's the difference between operation and action?
There's a goal plus operation equals actions.
Who gave the goal to the system?
It's human being. It's intent, by the way.
And what is goal?
Goal is the desired state.
And that means to take action is to transit the current state to another desired state, to make this transaction.
So that's how we evaluate the action, the effectiveness of actions for agents.
If you can take action effectively,
that means your agent can create an impact in the environment.
That's to change the state of the environment.
That sounds easy.
As long as you own the environment.
What if you want to take an action to change the state in other people's environment?
Will other people allow you to do so?
Think about why Amazon banned Muse recently.
So that's the layer,
I think, is missing.
So my startup didn't really work out.
And, uh,
we used the framework to pivot to enterprise solution.
This is how I built the first AI Concierge for Visa to build the Visa Concierge back in 2017.
They have existing API that solves the problem of fulfillment, and we provide the language capability and the domain-specific logical approximation.
And that was, uh, how I pivoted from personal agent to enterprise agent.
I built a lot of, uh, in the past eight years, a lot of enterprise agent.
BMW, Porsche, Intel, etc.
A lot of enterprise agent.
We, we indeed call them agent because even though the foundation tech is NLP,
it was natural language to API.
Not chatbot, not knowledge graph.
The thing that I learned from doing eight years of enterprise agent enhances the concept, especially when we deal with European companies.
The concept of sovereignty.
And that is, uh, the action problem, the environment problem.
So we built EPA, for example, for BMW, like Intelligent Personal Assistant.
And it's in the car.
It's from it's, it's belonged to one department.
And there's another financial service company under BMW.
And there's maintenance department as another department in this organization.
They build different agents using different vendors, different frameworks or harnesses.
What if a customer is going to make this request like check my loan contract of my car?
In front of the car,
they didn't do this because those agents were separated within one organization, even under the same brand.
And different frameworks as well.
So that problem we solved in 2019 within one organization.
We allow different departmental agents to communicate with each other, framework-agnostic.
But that was an enterprise solution.
And we didn't really to me, it was too early.
Like, we know we charge them a lot of money.
So we know that, uh,
there's not going to be so many agents.
Because training one agent can only be afforded by MNCs back then.
And they can have a better ROI, uh, to leverage the, uh, the result. Right?
But LLM come out. Yeah.
So in San Francisco, I spent half of my time in San Francisco, half of my time in Shanghai.
Everybody's doing agent now.
10 years later, using LLM. And we noticed a lot of agents.
This year,
personal agent became a thing. Right?
And if we have a landscape of what we have right now, you know, we have this, uh, those personal agents that can probably do a lot of things.
And, uh,
we figured there's, uh,
duality of service and clients.
In terms of agent.
That means one agent probably can provide service for you while at the same time consume other service from other agents.
That kind of duality.
And this probably will give us better perception about the future of agent economy.
How are we going to connect them together?
How are we going to if we, if we put the word connectivity, that's a very big and vague word.
How are we going to make it work?
Right?
From network layer to the actual commerce layer or business layer.
How are we going to incentivize those, uh, those agent developers to, to get benefit from it, from using any kind of protocols?
Right?
And there's other landscape that we don't really recommend developers to, to go into.
Like, if you want to build something that can fulfill everything,
that falls in the category nobody owns all the environments. Right?
So this is, uh,
how we see the future could be. Or should be.
This is what frontier model companies might think about their monetization process.
That if you talk to the super personal agent or Codex, Claude Code or ChatGPT, or Dot, for example, it collects your intent, dispatch to different services.
This is not new.
This is,
uh, if you guys experienced the digital assistant era 10 years ago, this was what happened already.
Turned out not really many brands want to join in this structure of ecosystem because they don't want to be white-labeled fulfillment.
They don't want to be reduced into API.
They want to still hold the direct communication between their service and their customers. And how do they do that?
The sovereignty, the problem of the sovereignty is it creates isolation. Right?
If you want to own something, if everyone wants to own something, how are you going to do the exchange?
You need to import and export something.
You need to have a way to do the trade in a fair way,
but not in a zero-sum game.
That was the experience, um,
happened already 10 years ago.
Another issue is the agent principal problem, which means if you guys tried with your personal agent, Muse, Grokbot,
Anthropic stuff, whose best interest this personal agent is serving?
You or the platform?
How do you ensure that your personal agent won't give you recommendations that's not necessarily in the best interest of you, rather they could take the commission?
From the service providers, like what ads exchange has been doing for years. Right?
So sovereign agent is something that we think could be the foundation layer in the future to ensure individuality and individual sovereignty.
And that's from the demand side.
From the fulfillment side, do you allow other people or other agent to touch your environment?
Or would you also want to set up an interface?
So other human customers and their agent can interact through this interface to your backend system or to your fulfillment layer.
And that should be something I think in the near future be represented in the form of agents.
So we probably will face two type of future. Right?
One is, uh, comparatively centralized. Centralization itself is okay.
As long as you can create a fair game for all the stakeholders in this ecosystem.
But if you choose to have, uh, rather decentralized ecosystem, then you need to figure out a way.
We need to have a way, a layer to allow those isolated or decentralized dots to be connected.
And in a fair way to communicate with each other and build commerce.
At least this is how human being has been, uh, we build the entire human civilization on commerce.
Each individual is sovereign.
And we use language to communicate with each other.
We developed all kinds of, uh,
mid-layer, all kinds of, uh,
marketplace to exchange stuff.
So that's what we think we are coming to the next phase of agentic era.
The first part we call it agent is a new web.
It's not app.
It's new web because web is permissionless.
It's open. Right?
That's how we like OpenClaw and other harnesses open up to developers.
If you can quickly adopt it as how you adopt it like HTML back then, then this is how we compare agent,
uh, webs.
And the next step will be the network is the AI. Anybody heard about the name of the network is a computer?
Not many.
That was, uh, TCP/IP. Right?
Basically, it promises a future which is the current reality.
You do not need to own everything.
If you have a device in front of you, and if your device is connected to another people's device through this network,
you can visit the content from the other people's device rather than you own the storage, the compute on device.
And that is how network works.
And we think in the future we could similarly do the same thing.
That's how we call it the network is the AI.
If you have your personal agent, if you have your service or brand agent,
you have your fulfillment issue, boundary, scope of the capabilities that you can deliver to yourself or your customer.
What if the intent or requirement from your customer falls out of the scope?
Can you do some trade or exchange?
That's the issue we think will create a whole new layer upon applications.
That is to build marketplace, different kind of marketplace, not just one, not just one Google for all the discoverability of all the webs, but different type of, uh, exchange, trade places,
marketplaces, except their users are agents.
So this is a new interoperation layer that we think is can be built upon a free network.
If your company, if your big organization, there's governance layer and you can continue using different type of model, different type of harness,
even allow your employees to use different coding agents as long as you can provide a way to allow them to access the permissions and the accessibilities. While keeping their sovereignty.
Keeping individuality, choosing their preferred setups.
And if it's cross organization, this is what we have done.
Previously, but in a private way.
You can share what we call intent exchange.
You can share the intent that you cannot fulfill.
And you can probably broadcast to the other B2B partners you had already established the cooperation with, but not in the traditional B2B style, but in agent to agent style.
And this is how we think B2B commerce, like procurement, sourcing, you need, you can do a lot of better,
um, procurement process.
That's, that's for example in this way.
For individuals,
you can probably connect each other be friends, let your personal agents be friends.
And this is not something in the far future. This is today. This is, uh, what's already happening.
So this is a future, I think, I encourage if you're agent builder, if you're one organization, if you are not builder, you are individual, but you own several personal agents,
and you can have a try.
We can probably start with, uh, my agent, for example.
If you use your personal agent, you can try to connect my personal agent.
This is on GrabBot.
If you use Claude Code, Codex,
Grab Instinct, for example, Muse and some other Hermes agent, you can connect with my agent.
So probably when you guys are connected with each other, there will be a new growth of users that's building the foundation of a new layer of economy,
not just human users, but all of our agents. Thank you, guys.
Thank you.
Thank you very much for sharing this interesting perspective about agents, new agent economy. That's what we're looking for in the near future.
