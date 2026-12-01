# Agent替用户行动，需要哪些信任基础设施？
# Beyond Reasoning: Building Infrastructure for AI Agents That Act

讲者 Speaker：Robert Pei
时间 Time：2026-11-05 14:40–14:57（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

那欢迎回到我们的AI应用峰会场。
接下来分享的嘉宾是裴圣老师，来自Visa。
他分享的内容是Agent替用户行动需要哪些信任基础设施。有请。
喂？
呃，大家好。
那个，我是Visa的裴圣，我负责这个，呃，我英文名叫Robert。
我在那个大中华区负责产品。
呃，今天呢，
我想给大家分享一下我们，呃，智能体时代里面一个比较重要的话题，就是支付啊。
因为，呃，我们最近也看到，
呃，自从这个Personal Agent出来，呃，那么支付变成一个比较刚需的一个需求，
就是我也前两天看到很多人现在开始在X上面share那个，用那个Grokbot，呃，帮他自己订票啊，或者买东西。
前两天Mask发了一个，转发了一个video，是这个，应该是用Grokbot去全网搜那个一个球鞋吧，好像是Air，然后呢，
帮他找到了以后直接付款啊。
呃，底下可能用的就是我们的Visa的这个credential。
那么我们可以看到说，
呃，现在，
呃，我们实际上Visa是在去年大概是2025年的5月份呢，
我们提出了一个我们叫Visa Intelligent Commerce的一个概念。
呃，
那么当时我们提出的时候呢，
行业里面还是在一个摸索阶段。
那么我们在过去一年中呢，也看到说，呃，除了刚才我提到的这种Personal Agent以外，很多的平台，
还有很多的应用开始，呃，从这个Agent帮忙做一些辅助的这个，呃，搜索，到现在开始真正的做，做这个交易。
呃，一个例子是我们，呃，今年早些时候跟Amazon做的一个，一个合作哈。
那么Amazon大家知道是一个闭环系统，就有点像我们中国的这个生态。
那么实际上前两天这个Muse在发布的时候，Amazon就把Muse给block了，然后前两天好像Grokbot也被Muse block，呃，
被Amazon block。
Amazon自己实际上在experiment这个东西，它，它有一个shopping agent叫Buy for Me，
那以前呢，Buy for Me只是帮它在站内做一个，呃，做一个这个搜索和这个下单。
那么它跟Visa合作以后呢，实际上是在这个open的这个network里面，就是很多的商户也许并不在Amazon体系里面，但是呢，
这个Agent如果找到一个更好的商品，或者说在Amazon上面不卖的商品，那么这个Agent实际上可以帮这个用户去买这个东西。
但问题是你的卡，比如说我们大家有在Amazon买东西，知道你的卡是存在Amazon的，并没有存在那个商户那边。
那么这个Agent就需要用这个，这张卡呢，
去帮他做这个支付。
那这，这就涉及到我们所谓叫open loop的这种，这种，呃，支付方式。
呃，另外一个例子就是我们大家看到的一些coding agent，呃，所以我们也看到说在这个行业里面，
我们现在除了刚才提到的这个Big Tech以外呢，大家开始去，去讨论这个问题，就是传统的我们的互联网也好，移动互联网也好，
它实际上不是为这个Agent打造的，对吧。
那么实际上even today我们的所有的这些Personal Agent实际上是在模仿人，呃，去这些网站里面做搜索，
做这个，做这个交互啊，甚至是有的时候直接就是emulate这个用户的这个点击去做一些操作。
因为这些网站本质上是给这个用户设计的啊。
那么我们也开始有一些更多的一些适合这个Agent去进行这个，呃，呃，
我们叫agentic commerce的一些这个protocol，比如说Google的UCP啊，包括这个Stripe，还有，
还有Shopify，包括Visa，呃，那么这个既有上层的一些commerce的这种discovery，
包括这个订单checkout，以及我们真正涉及到钱的时候，下了订单以后要做支付的一些protocol啊。
那么这是一部分。
另外一部分呢，是说我们也看到我们的这个，呃，我们所谓的自动agentic commerce，就是自动商务嘛。
那么这个自动化呢，实际上目前还没有那么的这个，没有完全自动化。
就有点像我们所谓的这个自动驾驶一样，现在我们可能还是在L3的水平，就是有点像这个Tesla的这个supervised的这个，呃，这个，
这个自动驾驶。
那么这个很多时候需要human in the loop去确认以后才能支付。
但是逐渐的会有一些场景，我们会完全的autonomous。
最后就是一个商业模式的问题，就是说，呃，传统的这个commerce呢，呃，实际上一部分是通过这个，这个，这个，
呃，这个广告啊，那么还有一些这个，呃，引流啊，这些整个的这些商业模式呢，在Agent的时代呢，可能会被重塑啊。
那么以前呢，大家是从search可能跳到，呃，这个商品页，然后做下单，然后商户给回应。
那么今天的这个Agent呢，
它有可能，比如它自己的这个计算逻辑，或者它有它自己的一些，呃，知识体系。
那么当然也衍生出来我们所谓的这个optimize for agent这么一，这么一些方式。
所以整个的这个commerce的这个总结一下，整个的这个commerce的ecosystem现在正在，
正在做一个天翻地覆的一个改变。
那么为了能够这个accommodate我们Agent的这个，呃，更好的帮人类做这个，这个，这个商业啊。
那么，
呃，刚才也提到了有一些early adopters，那么除了这个coding agent也还有这些我们，
我们很多在座的可能也是这个engineer developers以外呢，其实B2B也是另外一个我们看到的，有可能会，呃，
比较适合这个，这个agentic commerce的一个，一个群体。
呃，那么大家这可能是半年前哈，这个比较，比较火的这个vibe coding啊，我，我相信在座很多人都已经试过了。
那么实际上我举一个简单例子啊，那么一个engineer在晚上睡觉前呢，
跟这个agent说这个晚上你帮我做一个这个，这个APP。
那么do whatever you want, I，我，我给你一些prompt和我的一些需求，你帮我把这个东西做了。
那实际上很多，很多就会被这个paywall，对吧，就是有可能有一些版权的这个图片呀，或者你的域名啊，或者一些digital service。
那么这时候呢，就是一个典型的我们所谓的这个叫autonomous agentic payment的一个场景。
就是用户其实并不care，比如说这个整个的total cost可能就20美金的时候，我并不care你在哪买这个图片，
但是你得把这事给我办了，因为我要去睡觉了，对吧。
那这个时候你不能大半夜的说你起来确认一下，加上我们，我们很多的这个在vibe coding的过程中说，哎，你确认吗，
要不要付啊，其实就几分钱或者几块钱。
那么这时候就是一个我们典型的，我们所谓的这个machine，呃，agent to这个agent，
或者agent to这个digital service的一个，一个场景啊。
那么这个呢，就衍生出来我认为是我们，呃，agentic payment的一个刚需场景啊，就是，呃，我们所谓的这个agent payment。
那这个呢，在行业里面也开始形成了一些protocol，包括我们所谓的machine payment protocol。
那么Visa也在里面啊，我们也建立了一些基于卡的一些这个，呃，这个，这个链路啊，当然现在还有一些，呃，
另外的alternative rail，比如说用这个stable coin，或者用这个，
这个blockchain去做啊。
但是，呃，不管用什么方式去支付呢，
它的核心逻辑是说人类逐渐开始把这个控制权交给agent去做跟钱有关的这个decision。This is a big deal。
只是说这个场景其实是一个小众场景啊，那么大部分人其实并不会去做vibe coding或者去做这种development，但是呢，
这个实际上是我们的一个实验场。
那么我们可以看出来这里面你的这个决策并不是一个基于商品的决策，而是一个基于任务的决策，对吧。
然后呢，你会给它一个，一个，比如说一个，一个budget，但是这个budget具体怎么用，
甚至可能是由agent决定的。
那么在这个时候，假设他买错了怎么办，或者说当然买超是不会，因为我们会做限额，但他如果买错了，或者他产生一些纠纷的时候怎么办。
这就是我们在这个，这个network里面需要，需要这个解决的问题。
那么我也看到刚才提到说，呃，就是除了最后的购买的这个行为以外，
实际上在我们的discovery，包括我们的这个刚才最核心的这个决策啊，就是购买决策的这部分，
实际上已经开始由agent来帮这个我们的人类去，呃，去代劳啊。
那么这里面就面临了好几个问题啊。
呃，第一个就是智能体的身份和信任的问题，就是说，呃，尤其是啊，就是我们所谓的open source agent，
就是比如说企业做的agent，像比如说最近比较火的instinct，或者是Muse、Grobot、personal agent的这些，
由公司建立的agent比较好办，对吧。
那我们去找他去担一些责任，就像你这个，这个，这个robotaxi一样，那是这个平台，它可以担一些责。
但如果是个人的agent，就是我自己装一个harness，我用这个，这个，这个MS，或者我用什么，什么open cloud，
那么拿着我的卡出去买东西，那如果买错了，这个，这个，或者甚至是这个agent本身就是一个我，我这个，这个，这个人，他本身做了，
做了一些恶意的行为的时候，那么我们的卡组怎么去和我们的银行，包括我们的商户怎么去杜绝这种行为，这是智能体身份和信任的问题。
那么一部分的智能体，它不是可以信任的。
第二就是刚才说的这个意图和授权的问题。
那么我们的意图会越来越模糊，因为人会越来越懒，因为agent会越来越强大。
那么我跟他说的这句话，他最后做了以后，呃，买了东西以后，你不认账怎么办，对吧。这是意图和授权。
呃，还有就是刚才提到的一些生态系统的成熟度啊，包括商户以后是不是也会被拖没，对吧。
就是说来的都是机器人，买了就走。
那么我们传统商户所谓的这些loyalty怎么办，对吧，积分怎么办，
然后我的这个常客的挽留怎么办，这些都是些需要解决的问题啊。
所以我们在这个，呃，我们看到的这个，我就用刚才的那个例子哈，就比如说我这个engineer晚上睡觉前，
我把这笔交易丢给，呃，把这个任务就交给这个agent去做以后呢，实际上我们在今天的商业社会面临几个问题啊。
第一个就是能不能通信的问题，就是说我们今天，比如说大家知道Cloudflare，Cloudflare，
那么它实际上上来有可能你到一个网站以后，它先问你你是不是个bot。
那如果我的agent去的话，它肯定诚实的说我是个bot，那，
那你连网站的页面都retrieve不了，你就被block，对吧。
那你还做什么shopping。
所以，所以这个infrastructure level呢，我们需要有一个tunnel，有一个通道呢，
能让这个agent能够，能够，尤其是我们在白名单或者在我们认证过的这些好的智智能体，是可以进到这个网站里面的，
包括这个智能体刚才提到的这个认证的问题，包括就是说这个智能体背后的用户是谁，还有就是这个商户是否合法，
包括是怎么去接入的。
那这些每一笔交易里面都有这些问题。
那么包括我们跟我们的生态系统里面，比如说我们的这张，这张卡是银行发的，呃，实际上呃，人和机器的交易是不一样的，
还是刚才那个例子啊，你比如大半夜突然我们的银行收到好好好多笔一分钱、两分钱的这种交易的时候，
在我们传统的信用卡的这个风控模型里面，这肯定是被盗了，对吧。
但实际上是因为我们，我们的engineer去睡觉了，然后让，让我们的agent在帮他半夜再再再build一个小app，
然后再买图片。
那这这时候我们的这个，我们就要区分出来，哎，这个东西到底这笔交易是人发生的，
还是机器发生的，人跟机器的这个，甚至作息和这个，这个行为模式是不一样的。
第二个是说，包括它的上下文，包括它的这个执行速度，呃，很多我们以前的风控规则是要改的，否则我们没有办法去适应这个机器时代的这种，这种，
这种交易频率和它的这个交易的这个，这个，这个pattern啊。
当然反过来呢，我们可能也需要教育我们的消费者，就是说，呃，这个智能体到底，比如说我们，我们下了一个新的这个personal agent，
那么它到底能干什么，不能干什么，我能给给它授权什么，不能授权什么，这些可能都是一些我们需要去，呃，去推进的，在生态系统里面啊，需要解决的问题。
所以围绕这个呢，我们Visa提出来的这个intelligent commerce，给大家简单介绍一下它的几个核心的这个，呃，
思路啊。
第一个就是说，呃，所有的agent本质上，我今天是不可能直接给agent发一张卡的，因为agent它不是一个实体，
它背后挂的还是一个人。
所以呢，我们每个人手上的一个账户，银行账户也好，信用卡也好，借记卡也好啊，那么怎么能够安全的、有控制的，呃，
叫叫有效的付给这个agent，这是一个核心问题，对吧。
那么我们，我们提出的一个概念就是，一个是说它是一个tokenize的一个，就是你不会把卡号直接给到这个，这个，这个智能体。
另外呢，是说它可能是一个scope的一个，呃，一个，一个token。
那么就是说它可能在今天晚上就失效了，它的这个上限是多少，那么这些是可以进行控制的啊。
第二个是控制权的问题，就是说刚才提到的，那么这个token拿去消费的时候，一定要匹配这个用户的意图和他的授权，
而且我们在这个阶段是要明确的授权的，而且在刚开始的时候，因为human in the loop，
那就是每一笔交易我都用户需要进行一次确认。
那么之后有可能在一些小额场景里面，我们可能变成像刚才提到的这种，就是用户只要只要在，比如说我今天晚上最高20块钱，
那么agent问你确认吗，他确认了以后，那么这我们认为也是一个明确的授权啊。
其再再次就是我们所谓的生态的信任，那么就是刚才提到的，我们的这个智能体跟这个商户之间，
实际上是要有一个mapping的啊。
那么它不是一个任何的智能体在任何的商户都可以，呃，是同样的这个信任level。
所以我们做了一些这个，呃，一些一些这个行业跟生态伙伴一起的一些工作啊，呃，包括说，
呃，我们提到一个叫trusty agent protocol，那么在这个里面呢，这个一个是说我们对agent会进行一个认证，第二个呢，
是我们的这个商户呢，是需要有个tunnel能够跟这个agent进行握手。
那么握手以后呢，确认它是一个好的agent啊，呃，第二个是说我们也对商户做一些enablement，
那么我们在旧金山有一个合作伙伴，那在帮这个商户打分，这个分实际上你也可以想象，当年的这个page rank一样，对吧，
就是page rank它它它它它search的是这个relevance，这个呢，
search说你的这个usability，包括你agent到你这来容不容易下单，如果这个score很低的话，
你可以想象agent可能就不来了。
那么对于这个整台整个生态来说，大家还是希望能够更好的帮助这个agent进行这个，呃，进行存在，呃，
做做transaction啊。
这块就是我们提到的这个trusty trusty agent protocol的这个mapping，那么就写说啊，
最后是说我们实际上在刚才提到的这个developer的这个这个scenario里面，
我们也有一些这个CLI的这个接这个这个，呃，这个产品。
那么帮助这个developer可以更好的这个用Visa Visa card去做这个交易啊，
同时呢，我们也在研发一些micro payment的一个solution，因为我们传统的卡机的这个交易的这个这个限额比较，
就是做micro payment不不是很划算，所以我们在这个方面有一些新的solution，之后会会推出啊。
这个案例我就不讲了，呃，那个总结一下实际上啊，总结一下就是说我们呃，最核心的几个问题，一个是说这个凭证，我们是需要呃，
进行这个呃，控制的啊，第二个是说我们的这个用户的控制权在这个阶段还是核心，就是说呃，我们需要让用户知情，
包括我们在整个的交易链路里面要留痕啊，这些东西是比较重要。
第三个就是我们的生态里面啊，那在座的有些呃，有些这个公司可能是在做做这个安全的，
有一些是在做这个生态里面的这个商户的这个enablement，那我们也欢迎大家这个，我们一起共建这个生态。
然后大家事后还有问题的话，我们在外面有一个booth可以可以到我们的booth做更更更多的这个讨论。好，谢谢大家。
好的，感谢感谢。

## English

Welcome back to the AI Applications Summit.
Our next speaker is Pei Sheng from Visa.
He’ll be speaking about the trust infrastructure needed for agents to act on users’ behalf. Please welcome him.
Hello?
Uh, hello, everyone.
Hi, I’m Pei Sheng from Visa. My English name is Robert.
I’m responsible for products in Greater China.
So, today...
I’d like to talk about an important topic in the age of AI agents: payments.
Because we’ve also seen recently...
Since personal agents emerged, payments have become an essential capability.
Just a couple of days ago, I saw a lot of people on X sharing how they’re using Grokbot to book tickets or buy things for them.
A couple of days ago, Musk reposted a video showing Grokbot searching the web for a pair of sneakers—I think they were Airs—and then...
Once it found them, it went ahead and paid for them.
It may have been using a Visa credential behind the scenes.
So we can see that...
Now...
Visa actually started this around May 2025...
We introduced a concept called Visa Intelligent Commerce.
Uh...
When we introduced it at the time,
The industry was still figuring things out.
Over the past year, we’ve also seen many platforms, beyond the personal agents I mentioned earlier...
And many applications have evolved from agents helping with searches to actually carrying out transactions.
One example is a partnership we launched with Amazon earlier this year.
As you know, Amazon is a closed ecosystem, somewhat like the platforms we have in China.
In fact, when Muse launched a couple of days ago, Amazon blocked it. And it seems Grokbot was also blocked by Muse recently, uh...
Blocked by Amazon.
Amazon is actually experimenting with this itself. It has a shopping agent called Buy for Me.
Previously, Buy for Me only helped users search for products and place orders on Amazon.
But after partnering with Visa, it can operate across an open network, where many merchants may not be part of Amazon’s ecosystem, but...
If the agent finds a better product, or one that isn’t sold on Amazon, it can buy it for the user.
But the problem is, when you shop on Amazon, your card details are stored with Amazon, not with that merchant.
So the agent needs to use that card...
...to make the payment on the user’s behalf.
And that brings us to what we call an open-loop payment system.
Another example is the coding agents we’ve all seen. We’re also seeing that, across the industry...
Beyond the Big Tech companies I just mentioned, people across the industry are starting to ask whether the traditional internet—and the mobile internet—...
...weren’t really built for agents, right?
So even today, all our personal agents are essentially imitating humans, going to these websites to search for things.
...interact with the sites, and sometimes even simulate the user’s clicks to perform certain actions.
Because these websites were fundamentally designed for people to use.
So we’re also starting to see more tools designed for agents to, uh...
...support what we call agentic commerce—protocols like Google’s UCP, as well as ones from Stripe, and...
...Shopify and Visa. These cover everything from commerce discovery at the application layer...
...to order checkout and the payment protocols needed to complete a purchase.
So that’s one part of it.
The other part is what we call agentic commerce—automated commerce.
But in practice, it isn’t fully automated yet.
It’s a bit like autonomous driving. We’re probably still at Level 3—something like Tesla’s supervised...
...self-driving.
So in many cases, a person still needs to review and approve the purchase before payment can go through.
But gradually, there will be situations where the process is fully autonomous.
Finally, there’s the question of the business model. In traditional commerce, part of it actually works through...
...advertising and driving traffic. In the age of AI agents, those business models may be reshaped.
Previously, people might go from a search result to a product page, place an order, and then get a response from the merchant.
So today’s agents...
They may have their own decision-making logic or their own body of knowledge.
And of course, that has given rise to what we call “optimizing for agents”—new ways of making products and services work better with them.
So, to sum up, the entire commerce ecosystem is now undergoing...
...a fundamental transformation.
So, to enable agents to better help people with commerce...
So,
As I mentioned earlier, there are some early adopters. Beyond coding agents, we also have...
Many of you here may be engineers or developers, but beyond that, B2B is another area where we see potential for...
...a group that’s particularly well suited to agentic commerce.
About six months ago, vibe coding was all the rage. I’m sure many of you here have tried it.
Let me give you a simple example: before an engineer goes to bed at night...
...they tell the agent, “Build me an app tonight.”
“Do whatever you want. I’ll give you some prompts and tell you what I need—just build it for me.”
But in practice, they’ll often run into paywalls—for copyrighted images, a domain name, or other digital services.
That’s a classic example of what we call an autonomous agentic payment.
The user doesn’t really care where the agent buys the image, especially if the total cost is only around $20.
But you need to get it done, because I’m going to bed, right?
You can’t wake me up in the middle of the night to ask for confirmation. And during vibe coding, we already get plenty of those “Are you sure?” prompts.
“Should I pay for this?” when it’s only a few cents or a few dollars.
That’s a typical example of what we call an agent-to-agent transaction.
Or an agent interacting with a digital service.
And that creates what I see as a real need for agentic payments—what we call agent payments.
The industry is starting to develop protocols for this, including what we call the Machine Payment Protocol.
Visa is involved too. We’ve also built some card-based payment flows, and of course there are also some…
Alternative payment rails, such as stablecoins or…
blockchain to handle those payments.
But regardless of how the payment is made,
The key point is that people are gradually handing agents control over financial decisions. This is a big deal.
It’s just that this is a fairly niche use case. Most people aren’t going to do vibe coding or this kind of development, but…
This is essentially a testing ground for us.
So you can see that the decision here isn’t based on a product; it’s based on the task, right?
Then you give the agent a budget, but how it actually spends that budget…
might even be up to the agent.
So what happens if the agent buys the wrong thing? Overspending shouldn’t be an issue, of course, because we’ll set spending limits. But what if it makes a bad purchase, or a dispute arises?
That’s the problem we need to solve within this network.
I also noticed you mentioned earlier that, beyond the final purchase itself,
the discovery process—and, most importantly, the purchase decision itself—
are already starting to be handled by agents on our behalf.
That raises several questions.
The first is the question of an agent’s identity and trustworthiness, especially with what we call open-source agents.
For example, there are agents built by companies, like the recently popular Instinct, Muse, Grobot, and various personal agents.
Agents built by companies are easier to deal with, right?
We can hold the company accountable, just as we can hold a robotaxi platform responsible for its vehicles.
But if it’s a personal agent—say I set up my own harness and use something like MS or OpenClaw—
and it goes shopping with my credit card—what happens if it buys the wrong thing? Or what if the person behind the agent deliberately...
...does something malicious? How can card networks, banks, and merchants prevent that kind of behavior? That’s the question of agent identity and trust.
So, some agents simply can’t be trusted.
The second is the question of intent and authorization that I mentioned earlier.
Our intent will become increasingly unclear as people grow more reliant on agents and the agents become more capable.
So what if I give an agent an instruction, it buys something, and then I deny authorizing the purchase? That’s the issue of intent and authorization.
And there’s also the maturity of the ecosystem, as I mentioned earlier—including whether merchants might eventually get pushed out altogether, right?
I mean, they’re all bots—they just buy what they need and leave.
So what happens to traditional merchants’ loyalty programs? What happens to their rewards points?
And how do I retain my regular customers? These are all issues we need to address.
So, to use the example I mentioned earlier, say I’m an engineer and, before going to bed...
Once I hand that transaction—well, that task—over to an agent, we face several challenges in today’s business environment.
The first is whether they can communicate. For example, take Cloudflare, which many of you know.
When you visit a website, Cloudflare may first ask whether you’re a bot.
But if my agent visits the site, it’ll honestly say, “I’m a bot,” and then...
Then you can’t even retrieve the webpage—you just get blocked, right?
So how are you supposed to shop?
So at the infrastructure level, we need a tunnel—a channel...
...that lets agents—especially trusted ones we’ve whitelisted or verified—access the website.
That includes the agent authentication issue I just mentioned: who the user behind the agent is, and whether the merchant is legitimate.
And how they connect to the system.
These questions come up in every transaction.
And that extends to our ecosystem. For example, this card is issued by a bank, but transactions involving people and transactions involving machines aren’t the same.
Take that same example: if a bank suddenly sees a flood of one- and two-cent transactions in the middle of the night...
Under a traditional credit card fraud detection model, that would definitely be flagged as a stolen card, right?
But in reality, our engineer went to bed and left the agent building a small app for him overnight.
And then it buys images.
So at that point, we need to distinguish whether the transaction was made by a person...
...or by a machine. People and machines have different schedules and patterns of behavior.
Second, we need to account for the context and speed of these transactions. Many of our existing fraud detection rules will have to change; otherwise, we won’t be able to adapt to this new era of machine-driven transactions.
The frequency and patterns of these transactions.
Of course, we also need to educate consumers—for example, if you download a new personal agent...
What exactly can it do, and what can’t it do? What can I authorize it to do, and what should I keep off-limits? These are issues we’ll need to tackle across the ecosystem.
With that in mind, let me briefly introduce the key elements of Visa’s Intelligent Commerce initiative.
...ideas.
First, an agent isn’t a legal entity, so I can’t just issue it a card.
There’s still a person behind it.
So how can each of us securely and with appropriate controls...
...make our bank accounts or cards available to the agent so it can pay on our behalf? That’s a core issue, right?
So one concept we’re proposing is tokenization: you wouldn’t give the agent your actual card number.
And the token could also have a defined scope.
For example, you could set it to expire tonight or put a spending limit on it. Those are things you can control.
The second issue is control. When the token is used to make a purchase, that purchase must match the user’s intent and what they’ve authorized.
And at this stage, we need explicit authorization, especially at the outset, when a human is still in the loop.
That means the user needs to confirm every transaction.
Later, for small purchases, we might move to a model where the user simply sets a limit—say, a maximum of $20 for tonight.
If the agent asks, “Do you confirm?” and the user says yes, we’d consider that explicit authorization too.
The third issue is what we call trust in the ecosystem—specifically, trust between the agent and the merchant, as I mentioned earlier.
There needs to be a way to map the agent to the merchant.
Not every agent has the same level of trust with every merchant.
So we’ve been working with industry and ecosystem partners on this, including...
We mentioned something called the Trusted Agent Protocol. Under this protocol, we first authenticate the agent, and second...
Merchants need a channel through which they can establish a handshake with the agent.
After the handshake, we can confirm that it’s a trusted agent. We also give merchants the tools they need to support this.
We have a partner in San Francisco that helps score merchants. You can think of the score as a kind of PageRank, right?
PageRank ranks search results by relevance, whereas this...
This score measures how usable your site is for agents, including how easily they can place an order. If the score is low...
You can imagine that agents might simply stop coming to your site.
So across the ecosystem, everyone wants to do a better job of supporting agents and helping them operate.
...complete transactions.
This is the mapping for the Trusted Agent Protocol we mentioned, and it shows...
Lastly, in the developer scenario we mentioned earlier,
We also have some CLI-based products that integrate with it.
These help developers use Visa cards more easily to make transactions.
At the same time, we’re developing micropayment solutions, because traditional card transactions have relatively high minimum amounts...
That makes micropayments less cost-effective, so we’re working on some new solutions in this area that we’ll roll out later.
I’ll skip this example and summarize the key issues. First, we need credentials that can…
...be controlled. Second, user control remains essential at this stage. We need to keep users informed...
We also need to maintain an audit trail throughout the transaction process. These are important considerations.
Third, within our ecosystem, some of the companies here may be focused on security.
Others are helping merchants participate in the ecosystem. We welcome everyone to work with us to build it together.
If you have any questions afterward, please stop by our booth outside to discuss them further. Thank you, everyone.
Thank you, thank you.

## 原文 Original

那欢迎回到我们的AI应用峰会场。
接下来分享的嘉宾是裴圣老师，来自Visa。
他分享的内容是Agent替用户行动需要哪些信任基础设施。有请。
喂？
呃，大家好。
那个，我是Visa的裴圣，我负责这个，呃，我英文名叫Robert。
我在那个大中华区负责产品。
呃，今天呢，
我想给大家分享一下我们，呃，智能体时代里面一个比较重要的话题，就是支付啊。
因为，呃，我们最近也看到，
呃，自从这个Personal Agent出来，呃，那么支付变成一个比较刚需的一个需求，
就是我也前两天看到很多人现在开始在X上面share那个，用那个Grokbot，呃，帮他自己订票啊，或者买东西。
前两天Mask发了一个，转发了一个video，是这个，应该是用Grokbot去全网搜那个一个球鞋吧，好像是Air，然后呢，
帮他找到了以后直接付款啊。
呃，底下可能用的就是我们的Visa的这个credential。
那么我们可以看到说，
呃，现在，
呃，我们实际上Visa是在去年大概是2025年的5月份呢，
我们提出了一个我们叫Visa Intelligent Commerce的一个概念。
呃，
那么当时我们提出的时候呢，
行业里面还是在一个摸索阶段。
那么我们在过去一年中呢，也看到说，呃，除了刚才我提到的这种Personal Agent以外，很多的平台，
还有很多的应用开始，呃，从这个Agent帮忙做一些辅助的这个，呃，搜索，到现在开始真正的做，做这个交易。
呃，一个例子是我们，呃，今年早些时候跟Amazon做的一个，一个合作哈。
那么Amazon大家知道是一个闭环系统，就有点像我们中国的这个生态。
那么实际上前两天这个Muse在发布的时候，Amazon就把Muse给block了，然后前两天好像Grokbot也被Muse block，呃，
被Amazon block。
Amazon自己实际上在experiment这个东西，它，它有一个shopping agent叫Buy for Me，
那以前呢，Buy for Me只是帮它在站内做一个，呃，做一个这个搜索和这个下单。
那么它跟Visa合作以后呢，实际上是在这个open的这个network里面，就是很多的商户也许并不在Amazon体系里面，但是呢，
这个Agent如果找到一个更好的商品，或者说在Amazon上面不卖的商品，那么这个Agent实际上可以帮这个用户去买这个东西。
但问题是你的卡，比如说我们大家有在Amazon买东西，知道你的卡是存在Amazon的，并没有存在那个商户那边。
那么这个Agent就需要用这个，这张卡呢，
去帮他做这个支付。
那这，这就涉及到我们所谓叫open loop的这种，这种，呃，支付方式。
呃，另外一个例子就是我们大家看到的一些coding agent，呃，所以我们也看到说在这个行业里面，
我们现在除了刚才提到的这个Big Tech以外呢，大家开始去，去讨论这个问题，就是传统的我们的互联网也好，移动互联网也好，
它实际上不是为这个Agent打造的，对吧。
那么实际上even today我们的所有的这些Personal Agent实际上是在模仿人，呃，去这些网站里面做搜索，
做这个，做这个交互啊，甚至是有的时候直接就是emulate这个用户的这个点击去做一些操作。
因为这些网站本质上是给这个用户设计的啊。
那么我们也开始有一些更多的一些适合这个Agent去进行这个，呃，呃，
我们叫agentic commerce的一些这个protocol，比如说Google的UCP啊，包括这个Stripe，还有，
还有Shopify，包括Visa，呃，那么这个既有上层的一些commerce的这种discovery，
包括这个订单checkout，以及我们真正涉及到钱的时候，下了订单以后要做支付的一些protocol啊。
那么这是一部分。
另外一部分呢，是说我们也看到我们的这个，呃，我们所谓的自动agentic commerce，就是自动商务嘛。
那么这个自动化呢，实际上目前还没有那么的这个，没有完全自动化。
就有点像我们所谓的这个自动驾驶一样，现在我们可能还是在L3的水平，就是有点像这个Tesla的这个supervised的这个，呃，这个，
这个自动驾驶。
那么这个很多时候需要human in the loop去确认以后才能支付。
但是逐渐的会有一些场景，我们会完全的autonomous。
最后就是一个商业模式的问题，就是说，呃，传统的这个commerce呢，呃，实际上一部分是通过这个，这个，这个，
呃，这个广告啊，那么还有一些这个，呃，引流啊，这些整个的这些商业模式呢，在Agent的时代呢，可能会被重塑啊。
那么以前呢，大家是从search可能跳到，呃，这个商品页，然后做下单，然后商户给回应。
那么今天的这个Agent呢，
它有可能，比如它自己的这个计算逻辑，或者它有它自己的一些，呃，知识体系。
那么当然也衍生出来我们所谓的这个optimize for agent这么一，这么一些方式。
所以整个的这个commerce的这个总结一下，整个的这个commerce的ecosystem现在正在，
正在做一个天翻地覆的一个改变。
那么为了能够这个accommodate我们Agent的这个，呃，更好的帮人类做这个，这个，这个商业啊。
那么，
呃，刚才也提到了有一些early adopters，那么除了这个coding agent也还有这些我们，
我们很多在座的可能也是这个engineer developers以外呢，其实B2B也是另外一个我们看到的，有可能会，呃，
比较适合这个，这个agentic commerce的一个，一个群体。
呃，那么大家这可能是半年前哈，这个比较，比较火的这个vibe coding啊，我，我相信在座很多人都已经试过了。
那么实际上我举一个简单例子啊，那么一个engineer在晚上睡觉前呢，
跟这个agent说这个晚上你帮我做一个这个，这个APP。
那么do whatever you want, I，我，我给你一些prompt和我的一些需求，你帮我把这个东西做了。
那实际上很多，很多就会被这个paywall，对吧，就是有可能有一些版权的这个图片呀，或者你的域名啊，或者一些digital service。
那么这时候呢，就是一个典型的我们所谓的这个叫autonomous agentic payment的一个场景。
就是用户其实并不care，比如说这个整个的total cost可能就20美金的时候，我并不care你在哪买这个图片，
但是你得把这事给我办了，因为我要去睡觉了，对吧。
那这个时候你不能大半夜的说你起来确认一下，加上我们，我们很多的这个在vibe coding的过程中说，哎，你确认吗，
要不要付啊，其实就几分钱或者几块钱。
那么这时候就是一个我们典型的，我们所谓的这个machine，呃，agent to这个agent，
或者agent to这个digital service的一个，一个场景啊。
那么这个呢，就衍生出来我认为是我们，呃，agentic payment的一个刚需场景啊，就是，呃，我们所谓的这个agent payment。
那这个呢，在行业里面也开始形成了一些protocol，包括我们所谓的machine payment protocol。
那么Visa也在里面啊，我们也建立了一些基于卡的一些这个，呃，这个，这个链路啊，当然现在还有一些，呃，
另外的alternative rail，比如说用这个stable coin，或者用这个，
这个blockchain去做啊。
但是，呃，不管用什么方式去支付呢，
它的核心逻辑是说人类逐渐开始把这个控制权交给agent去做跟钱有关的这个decision。This is a big deal。
只是说这个场景其实是一个小众场景啊，那么大部分人其实并不会去做vibe coding或者去做这种development，但是呢，
这个实际上是我们的一个实验场。
那么我们可以看出来这里面你的这个决策并不是一个基于商品的决策，而是一个基于任务的决策，对吧。
然后呢，你会给它一个，一个，比如说一个，一个budget，但是这个budget具体怎么用，
甚至可能是由agent决定的。
那么在这个时候，假设他买错了怎么办，或者说当然买超是不会，因为我们会做限额，但他如果买错了，或者他产生一些纠纷的时候怎么办。
这就是我们在这个，这个network里面需要，需要这个解决的问题。
那么我也看到刚才提到说，呃，就是除了最后的购买的这个行为以外，
实际上在我们的discovery，包括我们的这个刚才最核心的这个决策啊，就是购买决策的这部分，
实际上已经开始由agent来帮这个我们的人类去，呃，去代劳啊。
那么这里面就面临了好几个问题啊。
呃，第一个就是智能体的身份和信任的问题，就是说，呃，尤其是啊，就是我们所谓的open source agent，
就是比如说企业做的agent，像比如说最近比较火的instinct，或者是Muse、Grobot、personal agent的这些，
由公司建立的agent比较好办，对吧。
那我们去找他去担一些责任，就像你这个，这个，这个robotaxi一样，那是这个平台，它可以担一些责。
但如果是个人的agent，就是我自己装一个harness，我用这个，这个，这个MS，或者我用什么，什么open cloud，
那么拿着我的卡出去买东西，那如果买错了，这个，这个，或者甚至是这个agent本身就是一个我，我这个，这个，这个人，他本身做了，
做了一些恶意的行为的时候，那么我们的卡组怎么去和我们的银行，包括我们的商户怎么去杜绝这种行为，这是智能体身份和信任的问题。
那么一部分的智能体，它不是可以信任的。
第二就是刚才说的这个意图和授权的问题。
那么我们的意图会越来越模糊，因为人会越来越懒，因为agent会越来越强大。
那么我跟他说的这句话，他最后做了以后，呃，买了东西以后，你不认账怎么办，对吧。这是意图和授权。
呃，还有就是刚才提到的一些生态系统的成熟度啊，包括商户以后是不是也会被拖没，对吧。
就是说来的都是机器人，买了就走。
那么我们传统商户所谓的这些loyalty怎么办，对吧，积分怎么办，
然后我的这个常客的挽留怎么办，这些都是些需要解决的问题啊。
所以我们在这个，呃，我们看到的这个，我就用刚才的那个例子哈，就比如说我这个engineer晚上睡觉前，
我把这笔交易丢给，呃，把这个任务就交给这个agent去做以后呢，实际上我们在今天的商业社会面临几个问题啊。
第一个就是能不能通信的问题，就是说我们今天，比如说大家知道Cloudflare，Cloudflare，
那么它实际上上来有可能你到一个网站以后，它先问你你是不是个bot。
那如果我的agent去的话，它肯定诚实的说我是个bot，那，
那你连网站的页面都retrieve不了，你就被block，对吧。
那你还做什么shopping。
所以，所以这个infrastructure level呢，我们需要有一个tunnel，有一个通道呢，
能让这个agent能够，能够，尤其是我们在白名单或者在我们认证过的这些好的智智能体，是可以进到这个网站里面的，
包括这个智能体刚才提到的这个认证的问题，包括就是说这个智能体背后的用户是谁，还有就是这个商户是否合法，
包括是怎么去接入的。
那这些每一笔交易里面都有这些问题。
那么包括我们跟我们的生态系统里面，比如说我们的这张，这张卡是银行发的，呃，实际上呃，人和机器的交易是不一样的，
还是刚才那个例子啊，你比如大半夜突然我们的银行收到好好好多笔一分钱、两分钱的这种交易的时候，
在我们传统的信用卡的这个风控模型里面，这肯定是被盗了，对吧。
但实际上是因为我们，我们的engineer去睡觉了，然后让，让我们的agent在帮他半夜再再再build一个小app，
然后再买图片。
那这这时候我们的这个，我们就要区分出来，哎，这个东西到底这笔交易是人发生的，
还是机器发生的，人跟机器的这个，甚至作息和这个，这个行为模式是不一样的。
第二个是说，包括它的上下文，包括它的这个执行速度，呃，很多我们以前的风控规则是要改的，否则我们没有办法去适应这个机器时代的这种，这种，
这种交易频率和它的这个交易的这个，这个，这个pattern啊。
当然反过来呢，我们可能也需要教育我们的消费者，就是说，呃，这个智能体到底，比如说我们，我们下了一个新的这个personal agent，
那么它到底能干什么，不能干什么，我能给给它授权什么，不能授权什么，这些可能都是一些我们需要去，呃，去推进的，在生态系统里面啊，需要解决的问题。
所以围绕这个呢，我们Visa提出来的这个intelligent commerce，给大家简单介绍一下它的几个核心的这个，呃，
思路啊。
第一个就是说，呃，所有的agent本质上，我今天是不可能直接给agent发一张卡的，因为agent它不是一个实体，
它背后挂的还是一个人。
所以呢，我们每个人手上的一个账户，银行账户也好，信用卡也好，借记卡也好啊，那么怎么能够安全的、有控制的，呃，
叫叫有效的付给这个agent，这是一个核心问题，对吧。
那么我们，我们提出的一个概念就是，一个是说它是一个tokenize的一个，就是你不会把卡号直接给到这个，这个，这个智能体。
另外呢，是说它可能是一个scope的一个，呃，一个，一个token。
那么就是说它可能在今天晚上就失效了，它的这个上限是多少，那么这些是可以进行控制的啊。
第二个是控制权的问题，就是说刚才提到的，那么这个token拿去消费的时候，一定要匹配这个用户的意图和他的授权，
而且我们在这个阶段是要明确的授权的，而且在刚开始的时候，因为human in the loop，
那就是每一笔交易我都用户需要进行一次确认。
那么之后有可能在一些小额场景里面，我们可能变成像刚才提到的这种，就是用户只要只要在，比如说我今天晚上最高20块钱，
那么agent问你确认吗，他确认了以后，那么这我们认为也是一个明确的授权啊。
其再再次就是我们所谓的生态的信任，那么就是刚才提到的，我们的这个智能体跟这个商户之间，
实际上是要有一个mapping的啊。
那么它不是一个任何的智能体在任何的商户都可以，呃，是同样的这个信任level。
所以我们做了一些这个，呃，一些一些这个行业跟生态伙伴一起的一些工作啊，呃，包括说，
呃，我们提到一个叫trusty agent protocol，那么在这个里面呢，这个一个是说我们对agent会进行一个认证，第二个呢，
是我们的这个商户呢，是需要有个tunnel能够跟这个agent进行握手。
那么握手以后呢，确认它是一个好的agent啊，呃，第二个是说我们也对商户做一些enablement，
那么我们在旧金山有一个合作伙伴，那在帮这个商户打分，这个分实际上你也可以想象，当年的这个page rank一样，对吧，
就是page rank它它它它它search的是这个relevance，这个呢，
search说你的这个usability，包括你agent到你这来容不容易下单，如果这个score很低的话，
你可以想象agent可能就不来了。
那么对于这个整台整个生态来说，大家还是希望能够更好的帮助这个agent进行这个，呃，进行存在，呃，
做做transaction啊。
这块就是我们提到的这个trusty trusty agent protocol的这个mapping，那么就写说啊，
最后是说我们实际上在刚才提到的这个developer的这个这个scenario里面，
我们也有一些这个CLI的这个接这个这个，呃，这个产品。
那么帮助这个developer可以更好的这个用Visa Visa card去做这个交易啊，
同时呢，我们也在研发一些micro payment的一个solution，因为我们传统的卡机的这个交易的这个这个限额比较，
就是做micro payment不不是很划算，所以我们在这个方面有一些新的solution，之后会会推出啊。
这个案例我就不讲了，呃，那个总结一下实际上啊，总结一下就是说我们呃，最核心的几个问题，一个是说这个凭证，我们是需要呃，
进行这个呃，控制的啊，第二个是说我们的这个用户的控制权在这个阶段还是核心，就是说呃，我们需要让用户知情，
包括我们在整个的交易链路里面要留痕啊，这些东西是比较重要。
第三个就是我们的生态里面啊，那在座的有些呃，有些这个公司可能是在做做这个安全的，
有一些是在做这个生态里面的这个商户的这个enablement，那我们也欢迎大家这个，我们一起共建这个生态。
然后大家事后还有问题的话，我们在外面有一个booth可以可以到我们的booth做更更更多的这个讨论。好，谢谢大家。
好的，感谢感谢。
