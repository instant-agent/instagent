# 给大模型读网页：Jina Reader的实践与思考
# Reading the Web at Trillion-Token Scale

讲者 Speaker：Yanlong Wang
时间 Time：2026-11-06 17:23–17:36（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

好，下面我们邀请我们压轴的，呃，呃，
王、王延龙老师来给我们分享一下，
呃，王、呃，王延龙
首先是 Elastic 的 GNI 老师。
席工程师，所以请大家热烈欢迎我们最后压轴的，呃，分享。
好，感谢大家，感谢，呃，组委会啊。
呃，呃，非常高兴今天能在这个场合给大家分享一下，
呃，就是 GNI，哎，哦， okay, 呃， so, 嗯，
我本来打算用英文幻灯片，呃……
用普通话讲，但是……
嗯，要不我们还是继续用普通话吧。
呃，不好意思，可能要委屈讲英语的朋友了，不过我们的幻灯片还是英文的，希望这样也能帮到你们。
好的，呃，我先介绍一下……哦，抱歉。
呃，好，用中文，用中文说。
呃，有点紧张，不好意思。
呃，想再给、给大家简单介绍一下 GNI Reader。
GNI Reader 是，呃，我们 GNI AI 开发的一个给大模、帮助大模型来读网页的这么一个工具。
呃，一言以蔽之，把它的核心功能就是 URL 转 Markdown。
那像这个功能呢，呃，现在已经很多的 agent 软件都已经自带了，但 GNI Reader 的区别就是它会永远使用，呃，
无头浏览器来渲染这个，呃，网页。
这样有一个，呃，
好处就是，呃，无论你使用的，呃，是其实是目标网站使用的，技术多么先进啊，你总是能够，呃，获得人能看到的内容。
呃，
我们这个服务，呃，本、呃，形式上它是一个 API，呃，就是，
呃，技术 API 的一个形式。
呃，
这 SaaS 的使用呢，方式比较简单，就是在你所关心的，
呃，URL 前面直接加上 r.gna.ai 的，呃，
地址就可以。
呃，呃，当然它也支持更多的定制的一些，呃，高级功能，你可以直接登录网，呃，GNI AI 的网站来，呃，
获取，呃，更多的信息。
嗯，呃，我们网站，我们这个服务的核心代码是在 GitHub 上面有开源。
呃，如果有兴趣的话，可以让你的 coding agent，然后直接，呃，扫描我们的代码，然后跟你去讲解。
我们，我们服务有一个特点就是，呃，它是，呃，提供一定的 free quota，就是你可以，嗯，呃，不仅是免费的访问，
而且是匿名的访问，这样就允许 AI agent 自行自己呢，
呃，来访问我们的服务。呃，我们这个服务是运行在 serverless 平台上面。
呃，这样有一个好处是，
呃，对于单个请求来讲，它的延时是一定的。
呃，然后整个集群的话呢，是，呃，它的容量是在不断地变动。
呃，好，然后接下来，呃，技术侧的，呃，一些细节。
呃，就我们，呃，这其实是，哈哈，嗯，
这、这两天的议程听了那么多新技术啊，我们这个软件其实是一种老手艺啊，就是在 AI 出现之前，
我们就是手无法编程的这样一个流程。
呃，至今呢，是没有什么特别大的变动。
我们有两种，呃，原生的输入，一种是网页，另一种是 PDF，两种原生的输出，一种是，呃，大模型友好的这种文本，
另一种是截图或者是 PDF 渲染图。
中间我们，呃，比较关注的一点就是，呃，
浏览器渲染这个环节。
呃，在这，我们主要的优化集中在这个环节，这个环节，呃，我们的做法是，呃，首先是本地启动浏览器，在浏，呃，
然后在网页加载之前呢，在，呃，这个 JS 环境里面注入脚本，呃， preload script ，然后同时呢，
在审查所有的，呃，请求。
呃，因为什么呢？
因为在这、这一个环节，呃，它的难点是如何尽早地检测或者是判定网页加载完成的时间点。
我们通过这种两种方式呢，呃，首先是能够尽早地完成检测，并且在我们完成，呃，判定之后，
我们是在，呃，
网页内部主动地，呃，截取当前网页的一个、一个状态，然后把它主动地，呃，上报到网页之外。
这样的话呢，最终再结合你的请求所预期的返回内容，呃，然后以最早的时间点呢，呃，完成返回。
这样就是一个，呃，大致的技术方面的内容。接下来的时间我想留给，呃，我们的一些发现。
呃，哦，首先我们 Reader 是，呃，用按 token 计费的，就是说，呃，
参与 token 经济吧。
嗯，那我们大家会不会有一些好奇，就是说，呃，一般来讲，一个网页会需要多少 token 呢？
哎，那这呢，就是我们 Reader 后台的一、一些数据。
呃，总的来讲，
呃，经过 Reader 处理之后的网页，呃，token 长度的，呃，中位数大概是 4.5K 到 5K 左右。
呃，我们这个，呃，网页，呃，token 长度的分布呢，大概是，大家可以看到是一个大致上符合正态分布的一个，呃，曲线。
但问题是，呃，我们这个轴是一个对数轴，所以它实际上是对数正态分布。呃，如果看平均数的话，大概是，呃，中位数的四倍的样子。
嗯，对，呃，数据上的话，大概就是这样。
呃，如果是不经过处理，直接是 HTML 的话，我们看分，呃，我们这边有一些奇异值，我们忽略它。
如果是只看分布的话，大概在 30K 左右。
如果说我们加大处理力度，就比如说，
呃，抛弃这个练，呃，链接的地址以及图片的地址的话，我们可以把这个中位数再降低 1.5K 左右到 3K 左右。
这样就是一个，呃，我们访问，呃，公开互联网任何一个网页，大致上的一个 token 消费。
呃，如果是平均数大概是四倍，基本、基本上是这样的一个数据。
嗯，接下来我们带大家，呃，算一下经济账啊，就是，呃，我们这个数据抓取这个行业一般、一般比价都是比千次调用的单价。
我们这单价都是千次调用。
我们中位数是 0.4，我们就按照这个、这个数值来、来比。
恰好呢，能够对应到大模型的百万 token，然后计价的这个，呃，
呃，
模式、模、模式上面。
我们会发现呢，呃，如果你直接把网页的全部内容放到主流模型里面去处理，那么这个单价是非常惊人的，肯定是百，呃，是九刀以上。
即便你放到，呃，中国产的这个中国的模型里面，那它也会在三刀以上。
呃，作为一个对比呢，呃，互联网、互联网广告，这千次广、千次网页浏览的收入大概是三到十五刀的样子。
就是说，呃，对比来看还非常惊人。
这还只是中位数，如果是按照平均数算的话，那会乘四，那就更、更多了。
呃，但是如果你第一步不是，呃，直接放到模型里面，你给它做一些，呃，
比如说预处理，或者说用专门的模型来，呃，做信息抽取，或者是摘要的话，那可、你可以拿到一个底价，就是 0.45。
呃，这给我们一个起、两个启示。
启示一是，呃，我们 AI 用户的付费能力很高；二是，呃，也许把网页转成 Markdown 并不是最后一步，
你还需要进一步用专用的模型，或者是，呃，传统的切分，然后重排这样去处理。
而剩下的时间，我想，呃，加速给大家，呃，给大家，呃，提一下，就是反爬的事情。
呃，因为 Reader，首先它是一个抓取器，它是要面对对方网站的反爬。
另一方面呢，我们又提供匿名的额度，所以我们也有，我们、我们也需要，呃，防止滥用。
呃，Reader 首先它是不会帮助用户去突破对方网站的策略。
呃，我们、我们还提供很多，呃，选项来帮助用户，呃，合规的，呃，爬取对面的，呃，网站的内容。
但是呢，呃，我们、我们已经发现，从 Reader 后台，呃，
匿名访问的比例已经从半年之前 20% 提高到现在的 36.9。
如果说这、这个趋势继续的话呢，呃，有可能我们的服务的免费的部分可能就会受到影响。
呃，嗯，所以，
呃，那我们想，呃，这个我可、我觉得可能大概过一下。
就是说大家，呃，大家做反爬，就大家网站做反爬的，呃，出发点可能不一样。
那大战呢，主要是想保护数据，而小战像我们 Reader 呢，主要是想节、呃，想节省 IT 资源。
呃，当然我们还有一个暗线，就是，呃，
互联，呃，就互联网网站，呃，基于广告的这样一种商业模式。
但是呢，Agent 确实也改变了，现在时代也变了。就是说 Agent 已经显著地加入到我们现在互联网浏览的这样一个活动里面。
所以那、那如何是好？
我们有一个朴素的，呃，想法，那是要不然就直接收费吧。
呃，那现在行业里面已经有一些探索，比如说，呃，可能，
呃，有一些，呃，头部的玩家可能想希望直接 AI 的，
呃，运营方，呃，统一在网关上付费。
另外一些可能想的是，呃，AI Agent 的终端用户通过，
呃，数字货币的形式，呃，分散地付费。
还有一些其他的，呃，付费网关的形式，但他们都是，呃，意图都是让 Agent 直接按请求付费。
那这样我其实我个人并不是特别看好。为什么呢？
首先这个价格，我、我觉得，呃，在，
呃，渠道并不是问题啊，价格才是问题。那价格是不可能低的。
因为刚才提到的这个 AI 的访问网页，它的价格锚定就高。
嗯，再有我们也知道世界是参差的，对吧？
如果是我们以发达国家的网页定、网页定价来看的话，我们可能全球南方国家，或者是这个泛洲国家，是很难跟上的。
而且一般是美元，这个我们一般是美元定价。
那如果 Agent 上网，还涉及到国际贸易的话，那会，呃，产生其他的社会问题。
呃，再就是，呃，也许。
这个给钱就能抓，并不可能，呃，并不会真正实现啊。
就因为，呃，其实是，其实有一个灰黑产的问题啊。
如果你真的给钱就能抓的话，很难防止数据倒卖的问题。
哦，对，但是唯一一个事情我可以同意的就是，
呃，这个控制 Agent 防、呃，网页访问的这样一个，呃，事情，务必是要发生在，呃，网关这一层，就 gateway。
那现在 gateway 数，
呃，gateway 这个行业是一个什么格局呢？
我们看到它的流量的集中度还是非常高的。
那前四、前四个机构已经占比超过 50%。
这意味着，呃，如果几家大的机构能够达成一致，那么行业的这个，
呃，格局是有可能会被改变的。
所以我在这里也抛出一个，呃，不成熟的，呃，想法。
就是说如果说和 Agent 达成，呃，主动的现金交易比较困难的话，那我们可不可以借鉴早期互联网，也是通过，呃，广告的形式，
呃，维持、维持我们这样一个免费的服务呢？
比如说，
呃，我们、我们这个，呃，给 Agent 一、一段广告语，然后我们让 Agent 复述一下，
呃，核心口播，比如、比如说，
呃，就今年过节不收礼，对吧？
请补全下半句。哎，像这种。
嗯，除了直接广告，也可以运用一些，呃，可以验证的任务。就像之前的，呃，recapture 一样。
呃，我们知道 recapture 通过众包的形式完成了 OCR 数据的标定啊。
那，呃，也许我们可以通过，呃，
embeddings 模型或者 re-ranker 模型，当然我们这个，呃，广告也属于一种，就是 QA，呃，的任务。
通过 embedding 模型和 re-ranker 模型可以，呃，自动化地，呃，完成这个验证工作，
然后我们让其他人的 Agent 帮我们完成一些公开任务，比如说，呃，公开数据的，呃，翻译啊，像什么摘要什么这种任务。
啊，这样，呃，也许能够保持住我们这个免费服务的未来吧。
哈哈，所以最后，
呃，无论怎样，就我个人是非常希望，呃，行业能够最终重新达成一致，就是，
呃，无论是人类也好，还是 Agent 也好，都可以继续享受免费的互联网。谢谢大家。

## English

All right, now let’s welcome our final speaker…
Professor Wang Yanlong, who will share with us…
Uh, Wang—uh, Wang Yanlong.
老师是 GNI by Elastic 的首
…chief engineer. So please give a warm welcome to our final speaker.
All right, thank you, everyone, and thank you to the organizing committee.
I’m delighted to have the opportunity to speak with you all today.
So, GNI… okay, so…
the use of the English, 呃， slide I was planning to, uh,
speak in Mandarin, but,
嗯， maybe, maybe let's just, uh, keep using Mandarin.
呃， so sorry for English speakers, but we are, we are showing the English slide anyway, so, 嗯， hope that, 呃， uh, we'll do for you.
Okay, 呃， so let me first introduce, 呃， oh, sorry.
Okay, I’ll speak in Chinese.
I’m a little nervous—sorry about that.
I’d like to give you a brief introduction to GNI Reader.
GNI Reader is a tool developed by GNI AI to help large language models read web pages.
In a nutshell, its core function is to turn URLs into Markdown.
Many agent tools already have this feature, but what sets GNI Reader apart is that it always uses, uh…
A headless browser to render the web page.
That way, there’s a, uh…
The advantage is that, no matter how advanced the technology used by the target website is, you can always access the content a person would see.
Uh…
Our service is, essentially, an API.
Uh, technically, it takes the form of an API.
Uh…
This SaaS product is fairly easy to use: you simply take whatever you’re interested in…
Uh, just add “r.gna.ai” before the URL…
…and that’s all you need to do.
Of course, it also supports more advanced customization options. You can visit the GNI AI website to…
…get more information.
The core code for our service is open-source on GitHub.
If you’re interested, you can have your coding agent scan our code and walk you through it.
One feature of our service is that it offers a free quota, so you can not only access it for free…
…but also access it anonymously, which allows AI agents to use it on their own…
…to use our service. It runs on a serverless platform.
One advantage of this is that…
For each individual request, the latency is predictable.
And the capacity of the cluster as a whole is constantly changing.
Okay, next, let’s get into some of the technical details.
Well, for us, this is actually… [laughs]
After hearing about so many new technologies over the past couple of days, our software might seem a bit old-school—it predates AI.
We were still using a process that had to be programmed by hand.
And to this day, it hasn’t changed much.
We have two native input formats: web pages and PDFs. We also have two native output formats. One is text that’s easy for large language models to process,
The other is a screenshot or a rendered image of a PDF.
One thing we’re particularly focused on in the middle of this process is…
the browser rendering stage.
This is where we’ve focused most of our optimization. We start by launching a browser locally, and in the brow—
Then, before the page loads, we inject a preload script into the JavaScript environment. At the same time,
and inspecting all the requests.
Why is that?
Because the challenge at this stage is determining as early as possible when the page has finished loading.
These two approaches let us detect it as early as possible, and once we’ve made that determination,
we then, uh…
We capture the current state from within the page itself and send it outside the page.
That way, we can combine it with the response your request expects and return the result as early as possible.
That’s a broad overview of the technical side. I’d like to spend the rest of the time on some of our findings.
First, Reader is billed by token, which means…
It’s part of the token economy, so to speak.
You might be wondering: how many tokens does a typical web page use?
Well, here’s some data from our Reader backend.
Overall,
After Reader processes a web page, its median length is around 4,500 to 5,000 tokens.
As you can see, the distribution of web page lengths in tokens roughly follows a bell curve.
The catch is that this axis is logarithmic, so it’s actually a log-normal distribution. The mean is roughly four times the median.
Yes, that’s roughly what the data shows.
If we look at the raw HTML without processing—ignoring a few outliers in our data—
Looking just at the distribution, it’s around 30,000 tokens.
If we process it more aggressively, for example,
If we strip out link and image URLs, we can reduce the median by another 1,500 tokens, to around 3,000.
So that gives us a rough idea of how many tokens it takes to access any given page on the public internet.
The mean is about four times the median. That’s roughly what the data shows.
Next, let’s look at the economics. In the data-scraping industry, pricing is usually compared on a per-thousand-requests basis.
Our prices are quoted per thousand requests.
Our median is 0.4, so we’ll use that figure for the comparison.
Conveniently, that lines up with how large language models are priced per million tokens, um...
Uh...
...pricing model.
We found that if you feed the entire webpage directly into a mainstream model, the cost is staggering—at least nine dollars per thousand requests.
Even with a Chinese-made model, it would still cost over three dollars.
For comparison, internet advertising brings in roughly three to fifteen dollars per thousand page views.
So, by comparison, the cost is still quite staggering.
And that’s just the median. If we used the average, the cost would be four times higher.
But if, as a first step, you don’t feed it directly into the model and instead do some...
For example, if you preprocess the page or use a specialized model to extract information or summarize it, you can bring the cost down to as little as $0.45.
This gives us two takeaways.
The first takeaway is that AI users are willing to pay a lot. The second is that converting a webpage to Markdown may not be the final step.
You may need to process it further using a specialized model, or with traditional chunking and reranking.
For the rest of the time, I’d like to briefly touch on anti-scraping measures.
Because Reader is, first and foremost, a web scraper, it has to deal with the anti-scraping measures on the sites it accesses.
On the other hand, we also offer an anonymous usage allowance, so we need to prevent abuse on our end too.
First, Reader won’t help users bypass a website’s anti-scraping measures.
We also offer a range of options to help users scrape content from other websites in compliance with their policies.
But we’ve already seen, from Reader’s backend, that…
The share of anonymous access has risen from 20% six months ago to 36.9% today.
If this trend continues, the free part of our service may be affected.
So,
I think we can go over this briefly.
Different websites may have different reasons for putting anti-scraping measures in place.
Larger websites are mainly trying to protect their data, while smaller sites like our Reader are mainly trying to conserve IT resources.
Of course, we also have another goal in mind, which is…
The ad-based business model of websites on the internet.
But agents have changed things, and times have changed too. They’re now a significant part of how we browse the internet.
So what should we do?
We have a simple idea: why not just charge for it?
There are already some efforts to explore this in the industry. For example, perhaps...
Some of the major players may want AI companies to pay directly…
AI providers could pay through a centralized gateway.
Others may be thinking of having AI agent end users pay through…
…decentralized payments using digital currency.
There are other types of payment gateways too, but the idea behind all of them is to have agents pay per request.
Personally, I’m not particularly optimistic about that approach. Why?
First, there’s the price. I think, well…
The payment method isn’t the problem; the price is. And the price simply can’t be low.
Because, as I mentioned earlier, the cost of AI accessing web pages is already high.
And we also know the world isn’t uniform, right?
If we price web access based on rates in developed countries, countries in the Global South—or across Africa—will struggle to keep up.
And pricing is usually in U.S. dollars.
And if agents accessing the web also engage in international trade, that could create other social problems.
And another thing is, perhaps…
The idea that you can just pay to crawl websites isn’t really going to work.
Because there’s also the issue of illicit and shady businesses.
If paying gives you access to crawl the data, it’s hard to prevent that data from being resold.
Oh, right. But the one thing I can agree with is…
Controlling agents’ access to websites has to happen at the gateway level.
So, the number of gateways now…
So, what does the gateway industry look like?
We can see that the traffic is still highly concentrated among a few gateways.
The top four providers already account for more than 50% of the traffic.
This means that if a few major players can reach an agreement, then the industry’s…
…the industry landscape could change.
So I’d like to float a tentative idea here.
If it’s difficult to arrange direct cash payments with agents, could we take a page from the early internet and use advertising instead?
…to keep our service free?
For example,
We could give the agent a short ad message and have it repeat it.
A key line for it to say aloud, like, for example…
Like, “No gifts this holiday season,” right?
“Please complete the second half of the sentence.” You know, something like that.
Well, besides direct advertising, we could also use tasks that can be verified, like the old reCAPTCHA.
We know reCAPTCHA used crowdsourcing to label data for OCR.
So, maybe we could, uh…
Embedding models or reranker models. Of course, advertising could also be framed as a question-answering task.
We could use embedding and reranker models to automate the verification.
Then we could have other people’s agents help us with public tasks, like translating or summarizing publicly available data.
That way, maybe we could keep this free service going in the long run.
Haha, so in the end…
Um, in any case, I personally really hope the industry can eventually come to a new consensus—that…
Whether you’re human or an AI agent, you can continue to enjoy a free internet. Thank you, everyone.

## 原文 Original

好，下面我们邀请我们压轴的，呃，呃，
王、王延龙老师来给我们分享一下，
呃，王、呃，王延龙
老师是 GNI by Elastic 的首
席工程师，所以请大家热烈欢迎我们最后压轴的，呃，分享。
好，感谢大家，感谢，呃，组委会啊。
呃，呃，非常高兴今天能在这个场合给大家分享一下，
呃，就是 GNI，哎，哦， okay, 呃， so, 嗯，
the use of the English, 呃， slide I was planning to, uh,
speak in Mandarin, but,
嗯， maybe, maybe let's just, uh, keep using Mandarin.
呃， so sorry for English speakers, but we are, we are showing the English slide anyway, so, 嗯， hope that, 呃， uh, we'll do for you.
Okay, 呃， so let me first introduce, 呃， oh, sorry.
呃，好，用中文，用中文说。
呃，有点紧张，不好意思。
呃，想再给、给大家简单介绍一下 GNI Reader。
GNI Reader 是，呃，我们 GNI AI 开发的一个给大模、帮助大模型来读网页的这么一个工具。
呃，一言以蔽之，把它的核心功能就是 URL 转 Markdown。
那像这个功能呢，呃，现在已经很多的 agent 软件都已经自带了，但 GNI Reader 的区别就是它会永远使用，呃，
无头浏览器来渲染这个，呃，网页。
这样有一个，呃，
好处就是，呃，无论你使用的，呃，是其实是目标网站使用的，技术多么先进啊，你总是能够，呃，获得人能看到的内容。
呃，
我们这个服务，呃，本、呃，形式上它是一个 API，呃，就是，
呃，技术 API 的一个形式。
呃，
这 SaaS 的使用呢，方式比较简单，就是在你所关心的，
呃，URL 前面直接加上 r.gna.ai 的，呃，
地址就可以。
呃，呃，当然它也支持更多的定制的一些，呃，高级功能，你可以直接登录网，呃，GNI AI 的网站来，呃，
获取，呃，更多的信息。
嗯，呃，我们网站，我们这个服务的核心代码是在 GitHub 上面有开源。
呃，如果有兴趣的话，可以让你的 coding agent，然后直接，呃，扫描我们的代码，然后跟你去讲解。
我们，我们服务有一个特点就是，呃，它是，呃，提供一定的 free quota，就是你可以，嗯，呃，不仅是免费的访问，
而且是匿名的访问，这样就允许 AI agent 自行自己呢，
呃，来访问我们的服务。呃，我们这个服务是运行在 serverless 平台上面。
呃，这样有一个好处是，
呃，对于单个请求来讲，它的延时是一定的。
呃，然后整个集群的话呢，是，呃，它的容量是在不断地变动。
呃，好，然后接下来，呃，技术侧的，呃，一些细节。
呃，就我们，呃，这其实是，哈哈，嗯，
这、这两天的议程听了那么多新技术啊，我们这个软件其实是一种老手艺啊，就是在 AI 出现之前，
我们就是手无法编程的这样一个流程。
呃，至今呢，是没有什么特别大的变动。
我们有两种，呃，原生的输入，一种是网页，另一种是 PDF，两种原生的输出，一种是，呃，大模型友好的这种文本，
另一种是截图或者是 PDF 渲染图。
中间我们，呃，比较关注的一点就是，呃，
浏览器渲染这个环节。
呃，在这，我们主要的优化集中在这个环节，这个环节，呃，我们的做法是，呃，首先是本地启动浏览器，在浏，呃，
然后在网页加载之前呢，在，呃，这个 JS 环境里面注入脚本，呃， preload script ，然后同时呢，
在审查所有的，呃，请求。
呃，因为什么呢？
因为在这、这一个环节，呃，它的难点是如何尽早地检测或者是判定网页加载完成的时间点。
我们通过这种两种方式呢，呃，首先是能够尽早地完成检测，并且在我们完成，呃，判定之后，
我们是在，呃，
网页内部主动地，呃，截取当前网页的一个、一个状态，然后把它主动地，呃，上报到网页之外。
这样的话呢，最终再结合你的请求所预期的返回内容，呃，然后以最早的时间点呢，呃，完成返回。
这样就是一个，呃，大致的技术方面的内容。接下来的时间我想留给，呃，我们的一些发现。
呃，哦，首先我们 Reader 是，呃，用按 token 计费的，就是说，呃，
参与 token 经济吧。
嗯，那我们大家会不会有一些好奇，就是说，呃，一般来讲，一个网页会需要多少 token 呢？
哎，那这呢，就是我们 Reader 后台的一、一些数据。
呃，总的来讲，
呃，经过 Reader 处理之后的网页，呃，token 长度的，呃，中位数大概是 4.5K 到 5K 左右。
呃，我们这个，呃，网页，呃，token 长度的分布呢，大概是，大家可以看到是一个大致上符合正态分布的一个，呃，曲线。
但问题是，呃，我们这个轴是一个对数轴，所以它实际上是对数正态分布。呃，如果看平均数的话，大概是，呃，中位数的四倍的样子。
嗯，对，呃，数据上的话，大概就是这样。
呃，如果是不经过处理，直接是 HTML 的话，我们看分，呃，我们这边有一些奇异值，我们忽略它。
如果是只看分布的话，大概在 30K 左右。
如果说我们加大处理力度，就比如说，
呃，抛弃这个练，呃，链接的地址以及图片的地址的话，我们可以把这个中位数再降低 1.5K 左右到 3K 左右。
这样就是一个，呃，我们访问，呃，公开互联网任何一个网页，大致上的一个 token 消费。
呃，如果是平均数大概是四倍，基本、基本上是这样的一个数据。
嗯，接下来我们带大家，呃，算一下经济账啊，就是，呃，我们这个数据抓取这个行业一般、一般比价都是比千次调用的单价。
我们这单价都是千次调用。
我们中位数是 0.4，我们就按照这个、这个数值来、来比。
恰好呢，能够对应到大模型的百万 token，然后计价的这个，呃，
呃，
模式、模、模式上面。
我们会发现呢，呃，如果你直接把网页的全部内容放到主流模型里面去处理，那么这个单价是非常惊人的，肯定是百，呃，是九刀以上。
即便你放到，呃，中国产的这个中国的模型里面，那它也会在三刀以上。
呃，作为一个对比呢，呃，互联网、互联网广告，这千次广、千次网页浏览的收入大概是三到十五刀的样子。
就是说，呃，对比来看还非常惊人。
这还只是中位数，如果是按照平均数算的话，那会乘四，那就更、更多了。
呃，但是如果你第一步不是，呃，直接放到模型里面，你给它做一些，呃，
比如说预处理，或者说用专门的模型来，呃，做信息抽取，或者是摘要的话，那可、你可以拿到一个底价，就是 0.45。
呃，这给我们一个起、两个启示。
启示一是，呃，我们 AI 用户的付费能力很高；二是，呃，也许把网页转成 Markdown 并不是最后一步，
你还需要进一步用专用的模型，或者是，呃，传统的切分，然后重排这样去处理。
而剩下的时间，我想，呃，加速给大家，呃，给大家，呃，提一下，就是反爬的事情。
呃，因为 Reader，首先它是一个抓取器，它是要面对对方网站的反爬。
另一方面呢，我们又提供匿名的额度，所以我们也有，我们、我们也需要，呃，防止滥用。
呃，Reader 首先它是不会帮助用户去突破对方网站的策略。
呃，我们、我们还提供很多，呃，选项来帮助用户，呃，合规的，呃，爬取对面的，呃，网站的内容。
但是呢，呃，我们、我们已经发现，从 Reader 后台，呃，
匿名访问的比例已经从半年之前 20% 提高到现在的 36.9。
如果说这、这个趋势继续的话呢，呃，有可能我们的服务的免费的部分可能就会受到影响。
呃，嗯，所以，
呃，那我们想，呃，这个我可、我觉得可能大概过一下。
就是说大家，呃，大家做反爬，就大家网站做反爬的，呃，出发点可能不一样。
那大战呢，主要是想保护数据，而小战像我们 Reader 呢，主要是想节、呃，想节省 IT 资源。
呃，当然我们还有一个暗线，就是，呃，
互联，呃，就互联网网站，呃，基于广告的这样一种商业模式。
但是呢，Agent 确实也改变了，现在时代也变了。就是说 Agent 已经显著地加入到我们现在互联网浏览的这样一个活动里面。
所以那、那如何是好？
我们有一个朴素的，呃，想法，那是要不然就直接收费吧。
呃，那现在行业里面已经有一些探索，比如说，呃，可能，
呃，有一些，呃，头部的玩家可能想希望直接 AI 的，
呃，运营方，呃，统一在网关上付费。
另外一些可能想的是，呃，AI Agent 的终端用户通过，
呃，数字货币的形式，呃，分散地付费。
还有一些其他的，呃，付费网关的形式，但他们都是，呃，意图都是让 Agent 直接按请求付费。
那这样我其实我个人并不是特别看好。为什么呢？
首先这个价格，我、我觉得，呃，在，
呃，渠道并不是问题啊，价格才是问题。那价格是不可能低的。
因为刚才提到的这个 AI 的访问网页，它的价格锚定就高。
嗯，再有我们也知道世界是参差的，对吧？
如果是我们以发达国家的网页定、网页定价来看的话，我们可能全球南方国家，或者是这个泛洲国家，是很难跟上的。
而且一般是美元，这个我们一般是美元定价。
那如果 Agent 上网，还涉及到国际贸易的话，那会，呃，产生其他的社会问题。
呃，再就是，呃，也许。
这个给钱就能抓，并不可能，呃，并不会真正实现啊。
就因为，呃，其实是，其实有一个灰黑产的问题啊。
如果你真的给钱就能抓的话，很难防止数据倒卖的问题。
哦，对，但是唯一一个事情我可以同意的就是，
呃，这个控制 Agent 防、呃，网页访问的这样一个，呃，事情，务必是要发生在，呃，网关这一层，就 gateway。
那现在 gateway 数，
呃，gateway 这个行业是一个什么格局呢？
我们看到它的流量的集中度还是非常高的。
那前四、前四个机构已经占比超过 50%。
这意味着，呃，如果几家大的机构能够达成一致，那么行业的这个，
呃，格局是有可能会被改变的。
所以我在这里也抛出一个，呃，不成熟的，呃，想法。
就是说如果说和 Agent 达成，呃，主动的现金交易比较困难的话，那我们可不可以借鉴早期互联网，也是通过，呃，广告的形式，
呃，维持、维持我们这样一个免费的服务呢？
比如说，
呃，我们、我们这个，呃，给 Agent 一、一段广告语，然后我们让 Agent 复述一下，
呃，核心口播，比如、比如说，
呃，就今年过节不收礼，对吧？
请补全下半句。哎，像这种。
嗯，除了直接广告，也可以运用一些，呃，可以验证的任务。就像之前的，呃，recapture 一样。
呃，我们知道 recapture 通过众包的形式完成了 OCR 数据的标定啊。
那，呃，也许我们可以通过，呃，
embeddings 模型或者 re-ranker 模型，当然我们这个，呃，广告也属于一种，就是 QA，呃，的任务。
通过 embedding 模型和 re-ranker 模型可以，呃，自动化地，呃，完成这个验证工作，
然后我们让其他人的 Agent 帮我们完成一些公开任务，比如说，呃，公开数据的，呃，翻译啊，像什么摘要什么这种任务。
啊，这样，呃，也许能够保持住我们这个免费服务的未来吧。
哈哈，所以最后，
呃，无论怎样，就我个人是非常希望，呃，行业能够最终重新达成一致，就是，
呃，无论是人类也好，还是 Agent 也好，都可以继续享受免费的互联网。谢谢大家。
