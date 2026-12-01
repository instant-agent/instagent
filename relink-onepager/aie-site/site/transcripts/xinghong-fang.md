# 搭建可靠的多区域LLM网关
# Building a reliable, multi-region LLM gateway

讲者 Speaker：Xinghong Fang
时间 Time：2026-11-05 16:16–16:39（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

and next let's welcome啊，新红 from Optiver啊，下一位上场的是来自Optiver的新红，大家欢迎。
好，谢谢。
好，so LM gateway um it sounds pretty simple right,
so you take a request you forward it to the upstream provider it should be Anthropic OpenAI Ali cloud and so on and you get the stream response back and you forward it to your users what could go wrong。
Well actually quite a lot so as we've learned so I'm Xinhong AI engineer from Optiver and we are a global training firm where performance and reliability really matters so today I want to share our journey setting up an LM gateway for our users should be developers researchers all the business users and um some of the lessons we learned over the process of setting up this gateway and how these lessons shaped our decision on building our own LM gateway within Optiver。
So this is the scale of scale of the system or problem we are trying to solve so every day our LM gateway is serving around 3 million requests 3 million LM requests for our users that's across yeah that's across four of the data centers globally we have and we serve models from multiple upstream providers we have about 22 models that's serving 95% of the request from several providers they all speak different protocols some speak the Anthropic messages protocol some are the standard OpenAI compatible protocols uh Gemini and so on so um we need to reliably serve these requests to our users because we have researchers testing their hypothesis we have developers who is writing important codes or even FPGA codes we have even business users handling their Excel sheets and PowerPoints um but Arrow do happens we do observe around 0.4% of the error rates from upstream providers this may not sound a lot but if you look at the base then it it's actually a lot of errors so to if you are individual users one error will ruin your experience。
Okay so um here we started we started with an open source LM gateway as many of you would probably do and uh it's a practical choice for us because we wouldn't just jumping and build our own gateway it actually give us a very good starting point it support multiple LLM providers without without us having to do any coding it translate between protocols well so you can actually call an upstream provider from any harness of your choice and the gateway will do the translation nicely in between it serves thousands of users internally um everything just works and so mission accomplished right and uh what should I talk for the rest of the talk actually not as we notice that this is what happens next so in the morning when you walk into the office and coffee's in hand and you open your computer and Slack and you see this so I don't know if any anyone here ever hosted LM gateways within your company please raise your hand so okay yeah so you may know what I'm talking about so this message is scary to people who host LM gateways you see someone is saying that。
个人用户面临的问题。
也许是他们写的提示词。
但接着你会看到消息下方那个小加号旁边的数字不断增加：10、20、30，有时甚至会到 100。
你会看到越来越多用户在抱怨同样的问题，这时你才意识到：哦，这不是个别现象，问题其实比想象中严重。
嗯，对。
所以，你们运营大模型网关的定位是：它就像水电一样，正逐渐成为一项基础公共服务。
所以大家都依赖你们的工作。
而一旦你们的网关出了问题，所有人都会知道。
也就是说，他们发现问题的速度可能比你们的监控系统还快。
所以，嗯，
用户在说什么？
他们的意思大致是，请求一直在重试。他们只是想完成一件简单的事，但就是没法成功。嗯。
所以，作为运营方，你知道可能出问题的地方有很多。
问题未必出在网关。
可能是上游服务商出了问题，也可能是某个工具调用失败了，嗯……
等等。
但用户不在乎这些。
对他们来说，这些都一样。
对他们来说，反正就是用不了。
他们不在乎中间到底是哪个环节出了问题。
所以，是的。
所以我们得赶紧介入，弄清楚到底出了什么问题。
嗯，
好，那我们就直接进入正题。
说到 LM 网关，有一点比较棘手：和普通的 Web 代理不同，在这里，HTTP 200 虽然是表示请求成功的标准状态码，却不一定意味着请求真的成功了。
也就是说，上游一开始可能返回了正常的 HTTP 200，但中间环节仍然可能出错。
这类问题我们已经遇到过无数次了。
请求一开始可能流式传输得很顺畅，却突然在中途卡住，用户也就收不到后续的回复了。
呃，我们发现，由于我们在做协议转换，有时候中间的缓存机制会出问题；按理说缓存命中率应该很高，
基本上，呃，这就相当于帮你省钱。
因为缓存命中的请求，费用通常只有普通请求的十分之一。
但如果中间某个环节出了问题，导致缓存失效，你就会发现成本翻倍了，
甚至很快涨到三倍。
呃，我们也遇到过一些不易察觉的故障。
这是最近才遇到的一个问题，嗯，它不会出现在你的任何监控系统里。
我们发现，在部分请求中，Anthropic 的思考内容块如今已不再以明文发送，而是以加密签名的形式发送。
其实就是思考内容本身，外加一段摘要。
所以我们注意到，在某些情况下，响应会悄悄丢掉这些思考内容块。
这就很可怕，因为网关里看不出异常。用户这次请求仍能收到响应，但到了下一次请求，由于思考链实际上已经断了，
网关或上游服务商就得做更多工作，重新生成这些思考内容块。
结果就是延迟增加，成本也随之上升。
我们的一位用户通过自己的智能体发现了这个问题：它检测到了响应中的异常。
不过，他们把这个情况告诉了我们，我们发现这其实是将 Anthropic 协议转换为 OpenAI 协议时的一个 bug。
所以，我理解他们当时是通过兼容 OpenAI 的调用框架来调用 Anthropic 的模型，对吧？
所以，我们……
可以看到，很多这类问题归根结底都与我们在不同调用框架的协议之间进行转换有关。
这让我们开始思考该怎么解决这个问题。
好的，假设现在你们已经解决了协议转换的问题，
你们已经提醒用户，不要通过兼容 OpenAI 的调用框架来调用 Anthropic 模型，反过来也不要这么做，因为还可能出其他问题。再说，上游模型提供商也并非十全十美。
无论是 AWS 还是 Anthropic，如今任何服务提供商都可能偶尔发生故障。
它们可能在处理某些请求时出错，甚至长时间无法恢复。但业务不能因此停摆。
所以，我们从中吸取的教训是：对于每个关键的大语言模型，都要尽量接入至少两家服务提供商，并在一家出故障时切换到另一家。
这样，即使其中一家服务商出了故障，用户也不会察觉，更不需要采取任何操作。
但故障切换该怎么做呢？这和普通的 Web 代理不太一样。
不能简单地在它们之间做负载均衡。
因为大语言模型的请求是有状态的。
所以，我们……
我们需要明确故障切换的处理边界。
如果用户还没看到回复，比如你向一家服务商发送请求后，它立刻返回 429，表示请求受到限流；或者返回 529，表示服务器繁忙。
这时可以尝试切换到第二家服务商。
然后继续处理用户的请求。
但如果流式输出已经开始，
用户看到的就是，回复已经开始出现在屏幕上，但中途出了问题，
这种情况也确实会发生。
呃，那我们别无选择，只能把错误提示给用户。
这样用户会看到错误提示，可以选择重试或采取其他操作。
是吗？
呃，我知道现在有一些更先进的网关，可以在流式输出进行到一半时切换到备用服务商。
比如，它们可以切换到第二家服务提供商，利用其返回的响应继续流式输出。
但我们评估了实现难度，决定暂时不这么做，还是采用更简单的方案：尽早报错，让用户自行决定下一步怎么办。好吗？
但有些情况下，你会发现某家服务提供商直接出故障了。
也就是说，它完全不愿意处理任何请求。
而另一家服务提供商却运行得好好的。
所以在这种情况下，
我们还有一个重要机制，就是熔断器。
所以，我们针对不同类型的错误设置了不同的阈值。
如果触发了熔断器，我们的网关就可以决定在一段时间内完全停止向某家服务提供商发送请求。
好的，
现在有两家服务提供商了，一切应该都没问题了，对吧？
而且你也知道，你……
应该在两家服务提供商之间进行故障切换。
但还是可能出问题。
这又回到了语言模型有状态这一特性。
我们发现，如果只是把流量分给两家服务提供商，即使它们提供的是同一个模型，也很容易导致缓存失效。
再说一次，
命中缓存时，费用会低很多，对吧？
所以，我们从中总结了几点经验。首先，如果你确实想在请求失败时切换服务提供商，
通常会让同一个会话始终由同一家服务提供商处理。
所以，即使同一个模型 ID 背后接了两家服务提供商，也要确保同一用户的同一个会话始终发往同一家。
即使你想把整体流量分配给这两家服务提供商，也要这样做。
可以让两个会话分别调用两个不同的模型，但不要让同一个会话跨两个模型。
有些情况下，某些模型，比如 Anthropic 的部分模型，还会有……
某些功能并非所有服务提供商都支持。
比如 Anthropic 官方服务可能支持一些需要通过 Beta 标志开启的测试功能。
有时候这非常有用。比如，工具搜索功能能大幅减少使用 MCP 工具时消耗的 token。
此外，我们可能还想使用其他功能。
但目前 AWS Bedrock 可能还不支持这些功能。
对吧？
兼容性和功能每天都在变化。
我们还发现，如果想让两个模型共用同一个模型 ID，就得对用户屏蔽其中的复杂性。
而且，你得确保它们在功能上保持一致。
所以，如果某项功能无法在两家服务商的平台上都正常使用，那就直接禁用它。
只向用户提供两家服务商都支持的功能。
明白吗？
我们从服务商故障切换中学到的第三个经验是，你……
要定期启用备用方案，确保它随时可用。
因为备用方案往往一到关键时刻就掉链子。
所以，如果你听说过这个说法，
我们不应该等到主服务商出故障时，才开始向备用服务商发送请求。
即使一切运行正常，我们也应该持续测试备用方案。
所以，我们的做法是始终将 10% 的流量或会话分配给备用模型服务商。
这样，即使暂时用不上备用服务商，我们也能持续获得有价值的数据和指标，了解它的运行情况。
好的，
所以，所有外部事宜都已经处理妥当。
现在我们知道，请求级别的问题也能处理了。
我们可以处理服务商级别的故障切换。
现在，问题又回到我们自己身上了，对吧？
我前面提到过，我们在四个区域，也就是四个数据中心，部署了语言模型网关。
我们遇到了一个问题。
这是因为我们要求对访问权限进行集中管理吗？
我们希望为所有用户统一管理凭证和权限。
所以，如果他们能在一个区域访问某个模型，
他们就应该能在所有区域访问这个模型。
这一点很重要，因为我们的许多应用都部署在全球各地。
我们不能让用户自己应对这种复杂性，比如根据调用的区域保管四个不同的 API 密钥。我们希望让他们用起来尽可能简单。
比如，只需要一个 API 密钥，就能在所有区域使用。
但这也有代价。
我们最初的架构设计比较简单，用一个 PostgreSQL 数据库存储所有这些数据。
更糟的是，合规要求还规定，我们必须记录所有的提示词日志。
基本上，我们收到的所有内容、发给上游服务提供商的内容，以及从他们那里收到的回复，都要记录下来。
我们当时只是在这个开源网关里打开一个开关，让它把这些日志存进 PostgreSQL。
嗯，我看到有些观众已经笑了。你们大概猜到我接下来要讲什么了。
结果就是，大量数据跨越大西洋传输。高峰时，我们每天传输的数据量超过 200 GB。
我们的主数据库容量达到了 4 TB。
这还只是网关的数据库。
这可不是什么市场数据数据库。
这简直太离谱了。
而我们也为此付出了代价。
右边是身份验证延迟的监控图表，大家可以看到。
基本上，这就是用户调用我们的网关时额外承受的延迟。
足足要两秒钟，实在太糟糕了。
所以用户抱怨得越来越多，说这东西根本没法用。明白吧？
所以我们做了两件事。
第一件事，我们立即关闭了数据库中的提示词日志记录。
别再把这么大量的数据传回 PostgreSQL 了。
PostgreSQL 不适合存储这些数据。
我们改为从各个区域直接把数据发送到 S3 对象存储。
我们做的第二件事是优化身份验证。
我们在本地创建副本，从而不再需要跨区域进行身份验证。
这样一来，权限变更或新建的 API 密钥要过几秒钟才能同步到各个区域。
但这让我们把身份验证的延迟从两秒降到了 20 毫秒。
明白吗？
有些要点我已经讲过了：我们的网关采用全局统一的身份标识。
也就是说，一把密钥在任何地方都能用。
但推理仍在本地进行，推理的关键路径不依赖任何远程服务。
还有一个问题需要解释：我们是怎么计费的？
因为我们确实需要知道，每个应用分别花了多少钱。
如果用量超过限额，我们还希望能够加以控制并限制其继续使用。
但在这方面，我们选择采用最终一致性。
这意味着，即使短时间内超出限额几分钟也没关系；比如，如果你持续滥用，我们最终还是能阻止你。
这是一种权衡。
所以，在把用量统计放进关键路径和采用最终一致性之间，我们选择了最终一致性。明白吧？
对。
做完这一切之后，你可能会觉得事情到这里就结束了。
但还是有用户在 Slack 频道里抱怨，说推理速度太慢。
你们到底在干什么？
所以这让人非常沮丧。
感觉我们能做的都已经做了。
那还可能是哪里出了问题呢？
对。
这时我们意识到，该引入更完善的可观测性了。
之前我们已经有了指标和日志。
对吧？
指标能帮助你了解网关的整体运行状况。
它能帮你回答这样的问题：请求量有多少？延迟是多少？
有多少个请求？
错误率是多少？
等等。
日志能帮助你回答合规方面的问题，比如：你发送了什么数据？
但我们还缺少一项：链路追踪。
所以，我们想了解每个请求经过了哪些环节。
它调用了什么工具？
每个环节耗时多久，等等。
链路追踪就是解决这个问题的办法。
所以，我们在所有测试框架中都部署了分布式链路追踪。
还有所有网关。
以及 MCP 工具。
这样一来，我们就能完整了解整个过程。这里我举一个例子。
细节并不重要。
这是那位抱怨响应慢的用户的链路追踪记录。
不知道你们从这个位置能不能看清。
但实际推理只用了 17 秒，可能也不算太慢。
对吧？
但我们的第 95 百分位延迟达到了 1 分钟。
所以，17 秒还不算太慢。
但我们从这条追踪记录中发现，单是一次工具调用就花了三分多钟，这才是这次响应慢的原因。
如果没有这条链路追踪记录，我们很难发现这一点。
明白吗？
所以到头来，我们做了很多工作。
我们把支出计算从支出处理流程中解耦了。
我们也做了自己的成本控制等工作。
我们还发现，协议转换不是我们想要的，因为它会把一些东西搞坏。
所以最终，我们决定自己搭建网关。
只实现我们实际依赖的那一小部分功能。
这也让我们能更好地掌控推理服务的实现方式。
以及监控。明白吗？
这并不是人人都应该做的事。
我觉得，这是基于我们目前对自身需求的理解。
但这并不意味着我们以后会一直沿用自建网关。如果有开源网关能把这些事做得更好，我们也会考虑换用。
我们会毫不犹豫地重新采用开源方案。明白吗？
对吧？
最后总结一下，我想说，协议转换并不容易。
我想说，我们更倾向于采用不依赖特定协议的测试框架，也就是能直接支持多种协议，而不是在协议之间做转换的框架。
我们发现，故障切换可能会破坏缓存机制，还会影响其他功能。
此外，网关的请求路径应当相互隔离，并实现跨区域隔离；我们还需要在所有环节启用链路追踪。
以上就是我们构建推理网关的历程。
如果你也对这个话题感兴趣，欢迎来那边的 Optiverse 展台交流。我是来自 Optiverse 的星宏。非常感谢大家！
好的。
感谢来自 Optiverse 的星宏。

## English

And next, please welcome Xinhong from Optiver. Let’s give Xinhong a warm welcome!
Okay, thank you.
Okay, so LM Gateway—it sounds pretty simple, right?
So you take a request, forward it to an upstream provider—Anthropic, OpenAI, Alibaba Cloud, and so on—get the streamed response back, and pass it on to your users. What could go wrong?
Well, quite a lot, actually—as we learned. I’m Xinhong, an AI engineer at Optiver. We’re a global trading firm where performance and reliability really matter. Today, I’ll share our journey of setting up an LLM gateway for our users—developers, researchers, and business teams—the lessons we learned along the way, and how they shaped our decision to build our own gateway at Optiver.
So that’s the scale of the problem we’re trying to solve. Every day, our LLM gateway handles around three million requests across our four data centers worldwide. We serve models from multiple upstream providers, with about 22 models accounting for 95% of requests. They use different protocols: some use Anthropic’s Messages API, others use OpenAI-compatible APIs, Gemini, and so on.

We need to serve these requests reliably. Researchers are testing hypotheses, developers are writing critical code—including FPGA code—and business users are working on spreadsheets and presentations. But errors do happen: we see an upstream error rate of about 0.4%. That may not sound like much, but at this scale, it adds up to a lot of errors. And for an individual user, even one error can ruin the experience.
Okay, so we started with an open-source LLM gateway, as many of you probably would. It was a practical choice: we weren’t going to jump straight into building our own. It gave us a great starting point. It supported multiple LLM providers without us writing any code, and it translated between protocols, so users could call an upstream provider from whichever client they preferred. It served thousands of users internally, and everything just worked. Mission accomplished, right? What would I talk about for the rest of this presentation?

Well, not quite. Here’s what happened next: you walk into the office in the morning, coffee in hand, open your laptop and Slack, and see this message. Has anyone here hosted an LLM gateway at their company? Please raise your hand. Okay, yes—then you may know what I’m talking about. For anyone running an LLM gateway, this is a scary message. Someone is saying that…
Individual users' problem.
Maybe it's their prompts,
but then you see this little plus icons under the message increasing, 10, 20, 30, sometimes 100.
You see more and more users complaining about the same issues, and then you start realizing, oh, this is not an isolated incident, this is actually a more serious matters here.
Um, right,
so this is your position when operating an LM gateway is that this is like electricity and water, this is becoming utilities.
So everyone is depending on your work,
and if you start having some issues in your gateway, everybody knows.
Like, they can be faster than your monitoring system.
So, um,
what is the user saying?
They're saying, basically, the request is retrying. They're trying to do something simple, um, it just doesn't work for them. Hmm.
So as an operator, you know that many things can go wrong.
It may not be the gateway.
It could be the upstream providers, it could be one of the tool calls that failed, um,
etc.
But to the user, they don't care.
This is the same to them.
Like, to them, the experience is simply broken.
They wouldn't care what's in the middle is broken.
So yeah,
so we need to jump in and figure out what's going on here.
Um,
well, so jumping into this,
LM gateway, one tricky thing about this, if you compare it with a typical web proxy, is that HTTP 200, which is the standard HTTP code for successful requests, does not always mean successful here.
So you can get a perfect HTTP 200 request from upstream, initially, and still get it wrong in the middle.
We've seen countless issues like that.
You can have a request that started streaming nicely and suddenly stalled halfway, and the user stopped receiving the rest of the response.
Uh, we have seen that because we are doing translation of protocols, that sometimes you have broken cache in the middle, that you should have a nice cache rate, a high cache rate,
basically, uh, equal to saving money for you.
Because you are paying one, usually one-tenth of the cost for cache request.
But if your cache is broken due to something is wrong in the middle, then you can see from the cost, it doubles,
triples, quickly.
Uh, we have also seen silent failures.
This one is recent, that, um, it won't show up anywhere in your monitoring system.
So we found in one, some of our requests that Anthropic thinking block, which is nowadays they no longer send in clear text, that they send encrypted signatures.
Which is actually the thinking content itself, with a summary.
So in certain cases, we noticed that the response is actually silently dropping these thinking blocks.
So this is scary, because you don't see it in the gateway, but what happens is user will still see the response in their request, but in the next request, because actually thinking chain is broken,
so the gateway or upstream provider need to do more work to regenerate these thinking blocks.
So in the end, increased latency, and increased the cost.
So one of our user found this with their agent, that detected that this anomaly in the response.
But, uh, they let us know and we found it's actually a bug in translating the protocol from Anthropic to OpenAI.
So I think they were calling Anthropic models from an OpenAI compatible harness, right?
So as we.
Can see, many of these issues eventually they attribute to the fact that we are translating between harness protocols.
So this make us start thinking what we should do about it.
Okay, so assuming now that you solved the translation problem,
you educated your user that never call Anthropic model from OpenAI harnesses and don't do the other way around as well, uh, other things can fail. So upstream providers, they are not perfect.
Should it be AWS, should it be Anthropic, every provider's nowadays they are certain period of time that they can fail.
They can fail for certain requests that they can fail for even extended period of time. But business cannot be stopped by this.
So the lessons learned from here is that for every important language models that we are using, we will try to get at least the two providers and failover between them.
So user won't notice or won't need to do anything in case one broke down.
But how we do failover, this is not, again, this is I'm comparing this with a typical web proxy.
That you cannot simply load balance between them.
Because the nature of LM request is stateful.
So we.
Have a clear boundary here on how we handle the failover.
If the user haven't seen the response yet, like you send a request to one provider and it immediately give you a 429 that's you are rate limited or 529 that server is busy,
you can try the second provider.
And continue serving users request.
But in case that streaming already started,
what your user will see is they started seeing the response coming up on their screen and something went wrong in the middle,
which do happen as well.
Uh, well, we have no choice but to surface the error to the user.
So they will see an error and they can choose to retry or do something else.
Yeah?
Uh, I am aware that now we have some more advanced gateway that can failover midstream.
Like for example, they can continue streaming using the response returned by a second provider.
But we evaluated the complexity and we decided we'll probably not do it for now and we'll stick with the simpler option to just fail it early and let the user decide what they want to do. Okay?
But in certain cases, you will see that one provider simply broke.
That it doesn't serve that it doesn't want to serve requests at all.
While the other one is acting perfectly fine.
So in this case,
another important mechanism we have is a circuit breaker.
So we have threshold set for different type of errors.
And we decide to we can our gateway can decide to stop sending requests to one provider altogether. For a period of time, if the circuit breaker is tripped.
All right,
so now you have two providers, everything should be fine, right?
And you also know you.
Should be failing over between them.
But things can still go wrong.
Again, this is back to this is back to the nature of LM is stateful.
So one thing we noticed that if you simply splitting your traffic between two providers, even if they serve the same model, you can easily break your cache.
Again,
you pay much less when things are cached, right?
So a few lessons we learned here, one thing is if you do want to failover your request,
normally you would keep the session sticky.
So even if you have two providers behind the same model ID, one thing you should do is make sure that single session from single user always hit one model.
Even if you want the actual traffic to split between the two.
You can have two sessions calling two different models, but never one session across the two models.
In some cases, for some model, like some Anthropic models, they also have
Certain featuresets which is not always supported on all providers.
Like on the Anthropic first party, they may support beta features which hides behind beta flags.
Sometimes it can be super helpful, like the tool search can massively save our tokens in MCP tool.
And there are other features as well that we might want to use.
But they may not be supported on AWS bedrock for the moments,
right?
Compatibility or features are changing every day.
And one thing we learned is if you want to have two models serving on the same model ID, that you need to hide this complexity from the users.
And you need to get feature parity between them.
So if a feature doesn't work on both providers, just disable them.
And have the common feature sets for the user to use.
Okay?
The third lesson we learned from provider failover is that you.
Should keep your fallback in exercise.
So this is the one thing is backup always breaks when you need it.
So if you heard about this one,
that we shouldn't start sending requests to the fallback only when the primary fails.
We should keep exercising it even when everything is working fine.
So the way we deal with it is we always split 10% of the traffic or sessions to the secondary model provider here.
So that give us valuable data and metrics to help us understand how this secondary provider is working even when we don't need it at the moment.
Okay,
so all the external matters have been sorted.
Now we know that we can handle request level issues.
We can handle provider level failover.
Now the problem comes back to ourselves. Right?
So I mentioned earlier that we are serving LM gateways across four regions or four data centers.
We have one problem.
Is that because we have a requirement that we want access control to be centrally managed,
we want to have a single set of credentials and permissions for all the users.
So if they can access the model in one region,
they should be able to do so from all the regions.
This is important because many of our applications are deployed globally.
And we can't rely on user to manage the complexity like they have to keep four API keys to depending on where they're calling. We want things to be simple for them.
Like you have one API key and it works everywhere.
But this comes with a cost.
Our initial architecture here was naive that we kept a single Postgres database to keep all these data here.
And what makes the matter worse is because our compliance requirement asked us to keep track of all the prompt logs.
Basically everything we get, we send and we get back from the upstream provider.
We choose to just flip on a switch in this open source gateway to say store this in Postgres.
And yeah, I see some audience are smiling. So you probably know what I'm going to talk about.
The result is we see well, massive amount of data are being sent cross Atlantic we are sending at some point over 200 gigs of data per day.
Our main database is four terabytes large.
This is the gateway database.
This is not any kind of a market data database.
This is just absurd.
And we also pay the price.
As you can see from this is the monitoring charts on the right side on our authentication latency.
Basically this is the overhead added on top of what the user would experience when they call our gateway.
It's two seconds. It's just terrible.
That's our user are just complaining more that it just doesn't work for them. Okay?
So two things we did.
One thing is we immediately turned off the prompt logging in the database.
Just don't send this massive amount of data back to Postgres.
It's the wrong storage.
We sent it to S3 object storage instead directly from each region.
A second thing we did is authentication.
So removed all the authentication locally by creating replicates locally.
So it does give us a few seconds delay in propagating permission change or new API key created.
But it help us to drop the authentication latency from two seconds to 20 milliseconds.
Okay?
So some of the point I already covered our gateway have global identity.
That's a single key works everywhere.
But the inference stays local. We have no remote dependencies on the inference hot paths.
One issue remaining to explain is how do we do accounting?
Because we do want to understand how each of our application how much our application are spending.
And we want to control and cap the usage if they goes over the limits.
But on this part we choose to do eventual consistency.
That does mean that if you are over the limit for a few minutes, that's fine as long as we can stop you eventually if you are misbehaving, for example.
It's a trade off here.
So between having accounting in the hot paths versus eventual consistency, we picked eventual consistency. Okay?
Yeah.
So after we have done all of this, you would think that now it's the end of the story.
But we still have user complaining in the Slack channel to say inference is slow.
What are you guys doing?
So this is very frustrating.
Like we have exhausted all the things that we have done.
What else could be wrong?
Yeah.
This is when we think it's time for us to introduce better observability.
Previously we already have metrics and logs.
Right?
Metrics helps you understand overall gateway health.
You answer questions like how many well, what's the latency?
How many requests?
What's the error rate?
And so on.
Logs help you answer compliance issues like what are you sending?
But one thing we're missing is tracing.
So we want to understand for every given request what's the path it has been through.
What tool is it calling?
How long it takes and so on.
Trace is the answer to this.
So we set up distributed tracing across all the harnesses.
All the gateways.
And MCP tools.
So that allow us to build a full picture of what's going on. I'll just take one example here.
The detail is not important.
This is the trace from the user who complained that it's slow.
I don't know if you can read from I don't know if you can read from here.
But the actual inference time is 17 seconds. Probably not too bad.
Right?
But we have a p95 of one minute.
So 17 seconds is not too bad.
But we did find from this trace that once tool core is taking more than three minutes so this is why the prompt is slow.
Without the trace it would be very difficult for us to tell that.
Okay?
So in the end we have done a lot.
We decoupled our spending pipeline spending calculation.
We have done our own cost control and so on.
And we learned that protocol translation is not something that we want because it breaks things.
So in the end we decided to build our own gateway.
Based on a much leaner feature sets that we relies on.
And it gave us better control on how we want to make inference.
And monitoring. Okay?
It's not something that everyone should do.
I think this one is based on our today's understanding of what we need.
But it doesn't mean that in the future we'll stick with it if there's an open source gateway does these things better.
We'll not hesitate to turn back to open source options. Okay?
Right?
So to wrap up I would say protocol translation is hard.
I would we were leaning more towards protocol independent harness. That's a harness that can speak multiple protocols over translating them.
We learned that failover can break cache and other things.
And also the request paths of a gateway should be isolated, cross regions, and we need to enable tracing everywhere.
So this is our story of building an inference gateway.
If this is something that you're also interested in and welcome to visit the Optiverse stands. Over there. I'm Xinghong from Optiverse. Thanks a lot.
All right.
Thank you Xinghong from Optiverse.

## 原文 Original

and next let's welcome啊，新红 from Optiver啊，下一位上场的是来自Optiver的新红，大家欢迎。
好，谢谢。
好，so LM gateway um it sounds pretty simple right,
so you take a request you forward it to the upstream provider it should be Anthropic OpenAI Ali cloud and so on and you get the stream response back and you forward it to your users what could go wrong。
Well actually quite a lot so as we've learned so I'm Xinhong AI engineer from Optiver and we are a global training firm where performance and reliability really matters so today I want to share our journey setting up an LM gateway for our users should be developers researchers all the business users and um some of the lessons we learned over the process of setting up this gateway and how these lessons shaped our decision on building our own LM gateway within Optiver。
So this is the scale of scale of the system or problem we are trying to solve so every day our LM gateway is serving around 3 million requests 3 million LM requests for our users that's across yeah that's across four of the data centers globally we have and we serve models from multiple upstream providers we have about 22 models that's serving 95% of the request from several providers they all speak different protocols some speak the Anthropic messages protocol some are the standard OpenAI compatible protocols uh Gemini and so on so um we need to reliably serve these requests to our users because we have researchers testing their hypothesis we have developers who is writing important codes or even FPGA codes we have even business users handling their Excel sheets and PowerPoints um but Arrow do happens we do observe around 0.4% of the error rates from upstream providers this may not sound a lot but if you look at the base then it it's actually a lot of errors so to if you are individual users one error will ruin your experience。
Okay so um here we started we started with an open source LM gateway as many of you would probably do and uh it's a practical choice for us because we wouldn't just jumping and build our own gateway it actually give us a very good starting point it support multiple LLM providers without without us having to do any coding it translate between protocols well so you can actually call an upstream provider from any harness of your choice and the gateway will do the translation nicely in between it serves thousands of users internally um everything just works and so mission accomplished right and uh what should I talk for the rest of the talk actually not as we notice that this is what happens next so in the morning when you walk into the office and coffee's in hand and you open your computer and Slack and you see this so I don't know if any anyone here ever hosted LM gateways within your company please raise your hand so okay yeah so you may know what I'm talking about so this message is scary to people who host LM gateways you see someone is saying that。
Individual users' problem.
Maybe it's their prompts,
but then you see this little plus icons under the message increasing, 10, 20, 30, sometimes 100.
You see more and more users complaining about the same issues, and then you start realizing, oh, this is not an isolated incident, this is actually a more serious matters here.
Um, right,
so this is your position when operating an LM gateway is that this is like electricity and water, this is becoming utilities.
So everyone is depending on your work,
and if you start having some issues in your gateway, everybody knows.
Like, they can be faster than your monitoring system.
So, um,
what is the user saying?
They're saying, basically, the request is retrying. They're trying to do something simple, um, it just doesn't work for them. Hmm.
So as an operator, you know that many things can go wrong.
It may not be the gateway.
It could be the upstream providers, it could be one of the tool calls that failed, um,
etc.
But to the user, they don't care.
This is the same to them.
Like, to them, the experience is simply broken.
They wouldn't care what's in the middle is broken.
So yeah,
so we need to jump in and figure out what's going on here.
Um,
well, so jumping into this,
LM gateway, one tricky thing about this, if you compare it with a typical web proxy, is that HTTP 200, which is the standard HTTP code for successful requests, does not always mean successful here.
So you can get a perfect HTTP 200 request from upstream, initially, and still get it wrong in the middle.
We've seen countless issues like that.
You can have a request that started streaming nicely and suddenly stalled halfway, and the user stopped receiving the rest of the response.
Uh, we have seen that because we are doing translation of protocols, that sometimes you have broken cache in the middle, that you should have a nice cache rate, a high cache rate,
basically, uh, equal to saving money for you.
Because you are paying one, usually one-tenth of the cost for cache request.
But if your cache is broken due to something is wrong in the middle, then you can see from the cost, it doubles,
triples, quickly.
Uh, we have also seen silent failures.
This one is recent, that, um, it won't show up anywhere in your monitoring system.
So we found in one, some of our requests that Anthropic thinking block, which is nowadays they no longer send in clear text, that they send encrypted signatures.
Which is actually the thinking content itself, with a summary.
So in certain cases, we noticed that the response is actually silently dropping these thinking blocks.
So this is scary, because you don't see it in the gateway, but what happens is user will still see the response in their request, but in the next request, because actually thinking chain is broken,
so the gateway or upstream provider need to do more work to regenerate these thinking blocks.
So in the end, increased latency, and increased the cost.
So one of our user found this with their agent, that detected that this anomaly in the response.
But, uh, they let us know and we found it's actually a bug in translating the protocol from Anthropic to OpenAI.
So I think they were calling Anthropic models from an OpenAI compatible harness, right?
So as we.
Can see, many of these issues eventually they attribute to the fact that we are translating between harness protocols.
So this make us start thinking what we should do about it.
Okay, so assuming now that you solved the translation problem,
you educated your user that never call Anthropic model from OpenAI harnesses and don't do the other way around as well, uh, other things can fail. So upstream providers, they are not perfect.
Should it be AWS, should it be Anthropic, every provider's nowadays they are certain period of time that they can fail.
They can fail for certain requests that they can fail for even extended period of time. But business cannot be stopped by this.
So the lessons learned from here is that for every important language models that we are using, we will try to get at least the two providers and failover between them.
So user won't notice or won't need to do anything in case one broke down.
But how we do failover, this is not, again, this is I'm comparing this with a typical web proxy.
That you cannot simply load balance between them.
Because the nature of LM request is stateful.
So we.
Have a clear boundary here on how we handle the failover.
If the user haven't seen the response yet, like you send a request to one provider and it immediately give you a 429 that's you are rate limited or 529 that server is busy,
you can try the second provider.
And continue serving users request.
But in case that streaming already started,
what your user will see is they started seeing the response coming up on their screen and something went wrong in the middle,
which do happen as well.
Uh, well, we have no choice but to surface the error to the user.
So they will see an error and they can choose to retry or do something else.
Yeah?
Uh, I am aware that now we have some more advanced gateway that can failover midstream.
Like for example, they can continue streaming using the response returned by a second provider.
But we evaluated the complexity and we decided we'll probably not do it for now and we'll stick with the simpler option to just fail it early and let the user decide what they want to do. Okay?
But in certain cases, you will see that one provider simply broke.
That it doesn't serve that it doesn't want to serve requests at all.
While the other one is acting perfectly fine.
So in this case,
another important mechanism we have is a circuit breaker.
So we have threshold set for different type of errors.
And we decide to we can our gateway can decide to stop sending requests to one provider altogether. For a period of time, if the circuit breaker is tripped.
All right,
so now you have two providers, everything should be fine, right?
And you also know you.
Should be failing over between them.
But things can still go wrong.
Again, this is back to this is back to the nature of LM is stateful.
So one thing we noticed that if you simply splitting your traffic between two providers, even if they serve the same model, you can easily break your cache.
Again,
you pay much less when things are cached, right?
So a few lessons we learned here, one thing is if you do want to failover your request,
normally you would keep the session sticky.
So even if you have two providers behind the same model ID, one thing you should do is make sure that single session from single user always hit one model.
Even if you want the actual traffic to split between the two.
You can have two sessions calling two different models, but never one session across the two models.
In some cases, for some model, like some Anthropic models, they also have
Certain featuresets which is not always supported on all providers.
Like on the Anthropic first party, they may support beta features which hides behind beta flags.
Sometimes it can be super helpful, like the tool search can massively save our tokens in MCP tool.
And there are other features as well that we might want to use.
But they may not be supported on AWS bedrock for the moments,
right?
Compatibility or features are changing every day.
And one thing we learned is if you want to have two models serving on the same model ID, that you need to hide this complexity from the users.
And you need to get feature parity between them.
So if a feature doesn't work on both providers, just disable them.
And have the common feature sets for the user to use.
Okay?
The third lesson we learned from provider failover is that you.
Should keep your fallback in exercise.
So this is the one thing is backup always breaks when you need it.
So if you heard about this one,
that we shouldn't start sending requests to the fallback only when the primary fails.
We should keep exercising it even when everything is working fine.
So the way we deal with it is we always split 10% of the traffic or sessions to the secondary model provider here.
So that give us valuable data and metrics to help us understand how this secondary provider is working even when we don't need it at the moment.
Okay,
so all the external matters have been sorted.
Now we know that we can handle request level issues.
We can handle provider level failover.
Now the problem comes back to ourselves. Right?
So I mentioned earlier that we are serving LM gateways across four regions or four data centers.
We have one problem.
Is that because we have a requirement that we want access control to be centrally managed,
we want to have a single set of credentials and permissions for all the users.
So if they can access the model in one region,
they should be able to do so from all the regions.
This is important because many of our applications are deployed globally.
And we can't rely on user to manage the complexity like they have to keep four API keys to depending on where they're calling. We want things to be simple for them.
Like you have one API key and it works everywhere.
But this comes with a cost.
Our initial architecture here was naive that we kept a single Postgres database to keep all these data here.
And what makes the matter worse is because our compliance requirement asked us to keep track of all the prompt logs.
Basically everything we get, we send and we get back from the upstream provider.
We choose to just flip on a switch in this open source gateway to say store this in Postgres.
And yeah, I see some audience are smiling. So you probably know what I'm going to talk about.
The result is we see well, massive amount of data are being sent cross Atlantic we are sending at some point over 200 gigs of data per day.
Our main database is four terabytes large.
This is the gateway database.
This is not any kind of a market data database.
This is just absurd.
And we also pay the price.
As you can see from this is the monitoring charts on the right side on our authentication latency.
Basically this is the overhead added on top of what the user would experience when they call our gateway.
It's two seconds. It's just terrible.
That's our user are just complaining more that it just doesn't work for them. Okay?
So two things we did.
One thing is we immediately turned off the prompt logging in the database.
Just don't send this massive amount of data back to Postgres.
It's the wrong storage.
We sent it to S3 object storage instead directly from each region.
A second thing we did is authentication.
So removed all the authentication locally by creating replicates locally.
So it does give us a few seconds delay in propagating permission change or new API key created.
But it help us to drop the authentication latency from two seconds to 20 milliseconds.
Okay?
So some of the point I already covered our gateway have global identity.
That's a single key works everywhere.
But the inference stays local. We have no remote dependencies on the inference hot paths.
One issue remaining to explain is how do we do accounting?
Because we do want to understand how each of our application how much our application are spending.
And we want to control and cap the usage if they goes over the limits.
But on this part we choose to do eventual consistency.
That does mean that if you are over the limit for a few minutes, that's fine as long as we can stop you eventually if you are misbehaving, for example.
It's a trade off here.
So between having accounting in the hot paths versus eventual consistency, we picked eventual consistency. Okay?
Yeah.
So after we have done all of this, you would think that now it's the end of the story.
But we still have user complaining in the Slack channel to say inference is slow.
What are you guys doing?
So this is very frustrating.
Like we have exhausted all the things that we have done.
What else could be wrong?
Yeah.
This is when we think it's time for us to introduce better observability.
Previously we already have metrics and logs.
Right?
Metrics helps you understand overall gateway health.
You answer questions like how many well, what's the latency?
How many requests?
What's the error rate?
And so on.
Logs help you answer compliance issues like what are you sending?
But one thing we're missing is tracing.
So we want to understand for every given request what's the path it has been through.
What tool is it calling?
How long it takes and so on.
Trace is the answer to this.
So we set up distributed tracing across all the harnesses.
All the gateways.
And MCP tools.
So that allow us to build a full picture of what's going on. I'll just take one example here.
The detail is not important.
This is the trace from the user who complained that it's slow.
I don't know if you can read from I don't know if you can read from here.
But the actual inference time is 17 seconds. Probably not too bad.
Right?
But we have a p95 of one minute.
So 17 seconds is not too bad.
But we did find from this trace that once tool core is taking more than three minutes so this is why the prompt is slow.
Without the trace it would be very difficult for us to tell that.
Okay?
So in the end we have done a lot.
We decoupled our spending pipeline spending calculation.
We have done our own cost control and so on.
And we learned that protocol translation is not something that we want because it breaks things.
So in the end we decided to build our own gateway.
Based on a much leaner feature sets that we relies on.
And it gave us better control on how we want to make inference.
And monitoring. Okay?
It's not something that everyone should do.
I think this one is based on our today's understanding of what we need.
But it doesn't mean that in the future we'll stick with it if there's an open source gateway does these things better.
We'll not hesitate to turn back to open source options. Okay?
Right?
So to wrap up I would say protocol translation is hard.
I would we were leaning more towards protocol independent harness. That's a harness that can speak multiple protocols over translating them.
We learned that failover can break cache and other things.
And also the request paths of a gateway should be isolated, cross regions, and we need to enable tracing everywhere.
So this is our story of building an inference gateway.
If this is something that you're also interested in and welcome to visit the Optiverse stands. Over there. I'm Xinghong from Optiverse. Thanks a lot.
All right.
Thank you Xinghong from Optiverse.
