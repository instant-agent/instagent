# 优化组织级LLM推理成本：席位订阅、按Token计费、预置容量及更多方案
# Optimizing Organization-Wide LLM Inference Cost: Seat License, Pay-per-Token, or Provisioned, and Beyond

讲者 Speaker：Do Tuan Anh
时间 Time：2026-11-05 17:00–17:12（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

然后下一位我们欢迎这个TA在Techcom Bank。So next let's welcome TA from Techcom Bank。
大家掌声欢迎。
Good afternoon everyone.
I think it's such an amazing day in Shanghai the weather is quite lovely but it's quite late in the day so I will try to make it short in the next 10 or 15 minutes probably you guys have heard a lot about AI models infrastructure a lot about。
接下来的 10 到 15 分钟，我们会和大家分享近期的研究成果。
以及我们一直在积极研究和采用的、降低 AI 推理成本的两大方法之一。
先简单介绍一下自己：大家都叫我 TA。
我目前负责运营越南一家大型商业银行的数据与 AI 平台，以及智能体平台。
接下来这张图……咦，没反应，没反应。
好吧，还是没反应。
这张图应该能引起大家的共鸣。
对吧？
这是一张采用率趋势图。
基本上每个人、每家机构都会经历图上这个过程。
我们基本上会经历三个阶段：首先是试点阶段，
然后是初步推广阶段，最后是规模化阶段。
到了规模化阶段，Token 消耗量就会开始大幅增长。
你的 AI 总拥有成本，也就是整体成本，也会一路飙升，甚至超出这张图的范围。
所以在过去一年里，我们花了大量时间积极研究，思考该如何应对这笔成本。
最后，这一切都归结为一个指标，而我们一直在想办法把它降下来。
当然，还有很多其他有用的指标，比如提高缓存命中率、优化输入与输出的比例，
但这个指标才是我们投入大量精力和时间，着力降低的关键，对吧？
这个每百万 Token 的综合实际成本，基本上涵盖了整个组织的输入和输出成本，
并且已经考虑了缓存命中率，对吧？
对大多数组织来说，我们自己也是如此，这项成本已经略有下降，
但这项成本有时也会呈指数级上升，因为用户往往倾向于使用市面上最好的模型，比如 Opus。
我们现在尽量少用 Sonnet 和 Haiku 了。
所以，这项成本实际上在上升。
为了让大家更全面地了解目前各种付费方式，首先有订阅制，
比如付费使用 Claude Code、AWS 的 Kiro，或者 Ollama 这类 AI 推理服务；还有按 Token 计费的方式，如今大多数公司基本都采用这种方式，
对吧？
另外还有预置容量的计费方式。
预置容量模式下，你基本上是从 AWS 这类超大规模云服务商那里购买或租用 GPU。
去年，我们发表了一篇题为《效率拐点》的研究论文。在这篇论文中，
为了省去大家阅读长篇研究论文的时间，这里直接给大家看背后的计算公式。
分子是预置 GPU 算力的成本，分母则是按 Token 计费的成本。
为了让大家更直观地理解我们如何运用这个公式，我来举个真实的例子。这基本上也是当下大家最关心的问题，对吧？
我们现在应该自行部署 GLM 5.3 吗？
我们做了大量实验，测试过在 AWS 上用 B200、H200 等 GPU 运行模型。就目前来看，B200 的成本效益最高，Token 输出量也最大。
如果大家有机会用上 B300，那当然更好，不过目前还不太容易拿到，对吧？
大多数人还用不上。
使用 B200 时，AWS 的固定费用大约是每小时 140 美元。接下来，我们就用这个配置来看一个实际案例，好吗？
如果你们公司每个月处理 670 亿个 Token，
我该换吗？
右边显示的是每百万 Token 的运行成本，综合算下来大约是 2 美元。
具体来说，这 2 美元是综合成本：目前 GLM 5.3 的价格大约是每百万输入 Token 1 美元、每百万输出 Token 5 美元，对吧？
一般来说，通用场景下，你们公司的输入与输出 Token 比例大约是 4 比 1；而对于工具调用、MCP 这类高负载场景，
RAG 智能体的输入与输出 Token 比例可能在 10 比 1 到 15 比 1 之间。
50 比 1。
左边显示的，基本上是企业层面每个 Token 的成本。
右边则是资源配置成本。
所以我们会部署两个 AWS 节点，每个节点配备 8 张 B200 GPU，总共 16 张，每月费用约为 16.6 万美元。
从这些数字来看，很明显，你们不该切换，对吧？
因为这样一来，你们公司每月会亏损约 3000 美元。
那么问题来了：我应该什么时候切换？
现在，你基本上已经掌握了计算所需的所有数据。
部署这个模型需要 16.6 万美元，
每百万个 Token 的实际成本是 2 美元，因此你可以算出应该切换的 Token 用量临界点，我们称之为“效率临界点”。
所以，效率临界点大约是 8300 万个 Token。
这意味着什么？
也就是说，如果你们机构每月使用超过 8300 万个 Token，就可以考虑切换；从这个用量开始，切换才会更划算。
低于这个用量，你实际上会亏钱，因为 GPU 的利用率还没达到经济高效的水平，但你仍要支付它的全部费用——毕竟你相当于是在租用它，对吧？
一。
我们在实际应用中遇到的问题是，模型部署受到并发能力的限制，
对吧？
并发用户数（CCU）。
我们尝试过很多种 CCU 配置。目前我们仍然坚信，在一台配备 8 张 B200 的服务器上部署 GLM 5.3，支持 8 个并发用户，是最合适的方案。
这一页基本概括了整场演示，图表也很清楚。
低于这个用量门槛，成本会高出很多；一旦超过，成本效率就会显著提升。
在实际应用中，我们发现这基本上是实现最佳成本效益的路径。
所以，从按额度计费切换到按 Token 计费，对你们来说是个显而易见的选择，对吧？
因为我们大多数人用 Claude Code 的 200 美元套餐，额度根本不够，经常会超额。
超额使用的费用很高，改用 GLM 按 Token 计费，成本效益要高得多。
当使用量达到这个成本效益门槛时，就该考虑从按 Token 计费切换到预置容量了。
进入预置容量模式后，就要认真考虑什么时候该扩容。
如果达到最大并发数，
对吧？
那么说到底，你们预计能省多少钱？
对吧？
我们预计，而且坚信，降低 30% 到 50% 的成本是完全可以实现的。这里举个例子算一下。
如果贵公司每月使用 3000 亿个 Token，
如果按 Token 计费，你们每月要花 50 万美元。
如果采用预置容量模式，费用应该是 20 万美元。
这样就能节省 58% 的成本。
不仅如此，我们还发现，由于企业级业务的特点，成本节省幅度甚至可以超过 50%。
这很大程度上取决于你们现有的节省计划，因为你们是从 AWS、GCP 等大型云服务商那里租用 EC2 实例的，
或者 Azure。这其中包括多年期的费用节省计划，以及贵公司谈下来的企业折扣。
所以，这些因素会对价格产生很大影响。
但另一方面，运维人员的成本，以及维护自动扩缩容的成本，也值得考虑。
所以，在考虑从按 Token 计费模式切换到预置容量模式之前，你们需要先解决三个问题。
GPU 资源其实相当紧缺，对吧？
对一些公司来说，想要拿到 GPU 资源相当困难。
所以你们需要提前规划，并与大型云服务商协调，确保拿到所需的 GPU 资源。
所以，这基本上是目前最大的障碍。
第二，我们发现，如果启用自动扩缩容，高峰时段的流量可能会让 GPU 需求从 12 块增加到 15 块。
所以，最好保留按 Token 计费的模式作为备用方案，而不是完全取消它。
所以，通常在我们的配置中，
Databricks 提供了 Unity AI Gateway，所以它作为一个平台已经相当成熟了，对吧？
在这个平台上，我们可以设置故障切换：以预置资源的 GLM 模型为主，按 Token 计费的 GLM 模型作为备用。
在试运行时，我们通常会发现，大约 10% 的请求会调用按 Token 计费的备用模型，而客户并不会察觉它与预置资源模型有什么区别，对吧？
第三，这些数字也只是大致的估算，对吧？
因为这在很大程度上受到企业自身特点的影响，
比如，你们是否与大型云服务商签有协议、享有企业折扣或采用节省计划，这些都会让实际数字发生很大变化。
最后，
我们也坚信，从按 Token 计费切换到预置资源，并不是实现成本效益的唯一途径。
我们现在也开始采用语义模型路由和语言模型路由，并使用新发布的 OpenJev。
因为根据我们新发表的 IPS 研究论文中关于分词标签的研究，
我们发现，语言模型路由和语义模型路由也能将成本降低约 40% 到 50%，对吧？
举个例子，有些模型处理越南语和中文时，效率不如其他模型。
所以我们非常关注分词标签。
那么，今天的会议就到这里。
最后简单总结一下，我给大家留两点要点。
第一点是，存在一个效率临界点。贵公司可以用这个公式计算：到了什么阶段，就该考虑从按量购买 token 转向预留资源。
第二，
这种方法的结果，
我们坚信，实现 30% 到 50% 的成本优化完全可行。
再次感谢大家。我是来自 Techcombank 的 TA。祝大家今晚愉快。
感谢来自 Techcombank 的 TA。
谢谢TA的分享。

## English

Next, let’s welcome TA from Techcombank.
Please give him a warm round of applause.
Good afternoon, everyone.
It’s a lovely day here in Shanghai, but it’s getting late, so I’ll keep this to about 10 or 15 minutes. You’ve probably heard a lot today about AI models and infrastructure...
In the next 10 to 15 minutes, we'll walk through with you guys about our recent research,
and one of the top 2 methods that we actively have been researching and adopting to cut down the cost of AI inferencing.
So a little bit about myself: people call me TA,
I'm now currently owning and running the data and AI platform and the agentic platform of one of the biggest commercial banks in Vietnam.
So this basically this next chart, it's not working, it's not working.
Okay, it's not working.
So this chart basically kind of resonates with everyone,
right?
This is the adoption chart.
Basically everyone goes, every organization goes to this chart.
We have basically 3 phases: the pilot phase,
the adoption phase a little bit, and then scale.
So at the scaling phase, you start seeing massive consumption of tokens.
Your AI TCO, right, basically your cost is growing also off the chart.
So during our last year, we had spent a lot of time actively researching and figuring out what we should do about this cost.
And it's all boiled down to one single metric that we have been trying to find a way to bring it down.
There's a lot of other good metrics, like caching, increasing the rate of caching, optimizing the rate of input to output ratio,
but this is basically the metric that we spend a lot of our energy effort and time into bringing it really down, right?
This effective blended cost per million token is basically the cost of input and output of the whole organization,
and after the caching rate, right,
for most organizations, as with ourselves, we've seen this cost slightly going down,
but from time to time it's actually going up quite exponentially because user behavior we tend to want to use the best model out there, such as Opus.
We opt to not use Sonnet or Haiku that much anymore.
So that cost is actually going up.
Just to give you guys a better perspective, on all the available methods to pay the bill out there, there is subscription-based,
basically paying for Claude Code, Kiro from AWS, or Ollama as an AI inference, and there's a paper token, which basically most companies use nowadays,
right?
And then there's provisioning.
Provisioning basically you own or rent the GPU from hyperscalers such as AWS.
And during the last year, we have published a research paper called "The Efficiency Point," and with the efficiency point,
this is just to save you guys time from reading a very long research paper, this is the math behind it.
The numerator is basically the cost for running provisioning a GPU, and the denominator is basically cost for paper token.
And to give you guys a perspective and a real example of how we apply this math, this is basically the biggest question nowadays, right?
Should we now host GLM 5.3?
We have run a lot of experiments set up, such as running with B200 on AWS, or even H200, but B200 nowadays provides the best cost efficiency, and maximum token output.
And if you guys have a chance to grab your hand on B300, that would be awesome, but it's quite not there yet, right?
It's not available for most people.
So with B200, the AWS flat price is roughly $140 per hour, and with this setup, we'll now go into a real example, right?
If your company runs 67 billion tokens per month,
should I be switching?
On the right-hand side, you see the cost for running paper token, basically the effective blended cost is $2.
To break it down, $2 means GLM 5.3 nowadays charges around $1 per million input, and $5 per million output, right?
And normally your organization input and output ratio should be around 4 to 1 for general purpose, and for heavy use case like tool calling, MCP,
RAG agent, the ratio can range from 10 to 1 to 15 to 1.
50 to 1.
So the left-hand side is basically the cost for paper token on an organization level.
And the right-hand side is the cost for provisioning.
So we will provision 2 nodes of AWS 8B200 GPUs, basically 16 B200 GPUs, and that will cost around $166K per month.
So with this number, it's very evident that you should not be switching, right?
Because you are running a 3K deficit for your organization.
So now begs the question, when should I be switching?
Basically now you have all the number, the ingredient to calculate.
$166K to provision the model,
$2 effective cost per million token, so you can calculate the token point that you should be switching, which we call it the efficiency point.
So the efficiency point is around 83 million.
What does this mean?
So if your organization consumes more than 83 million tokens per month, you should consider switching, and that is the point where you start gaining efficiency.
Below this point, you actually run a deficit because your GPU is not at the efficient consumption rate, and you actually pay for the full price of the GPU because you basically are renting it, right?
One.
Problem that we see in real practice is that provisioning the model is limited by the concurrency unit,
right?
CCU.
So there's a lot of CCU setup that we have tried, for now we still strongly believe that GLM 5.3 at 8 at one node with 8 B200 is the best setup.
And this is basically the whole presentation in just one slide, with the chart is quite clear.
Below the efficiency point, you run a very big deficit, and above the efficiency point, you will gain a lot of efficiency in cost quite dramatically.
And during our practice, we found that this is basically the path to gain best efficiency in cost.
It's quite a no-brainer for you to switch from credit-based to paper token, right?
Because most of us, we run Claude Code with 200 credit plans, and it's just not enough, and we run into overage.
And overage cost is quite high, and just switching to paper token using GLM is much more efficient.
And when you should consider for to switch from paper token to provisioning is when you reach the efficiency point.
And when you start in the provisioning mode, you should really consider when you should be scaling up.
If you reach maximum concurrency,
right?
So at the end of the day, how much money are you expecting to save?
Right?
We expected and we strongly believe that a 30 to 50 percent cost efficiency is quite achievable, and this is an example math.
If your company runs 300 billion tokens per month,
if you run paper tokens, you are spending 500K.
If you run provisioning, you should be spending 200K.
So that is 58 percent cost efficiency.
And more on top of that, we have seen that the cost efficiency can be more than just 50 percent due to the enterprise nature.
Because this is influenced a lot due to the saving plans that you guys have, because you guys rent EC2 from hyperscalers such as AWS, GCP,
or Azure, so it contains multi-year saving plans, and then there's an enterprise discount that your company has negotiated.
So that can influence the price quite a lot.
But on the left-hand right-hand side, the operational staff cost, the cost to maintain auto scaling is also worth considering.
So three problem statements before you guys can consider switching between this model, paper token to provisioning.
GPU is actually quite scarce, right?
You for some company is quite hard for you to get your hand on GPUs.
So it you need to plan ahead and deal with the hyperscaler to get the GPUs.
So basically that is the biggest blocker now.
Secondly, because if we set up auto scaling for us, we have seen that cases we need to grow from 12 GPUs to 15 GPUs due to peak time traffic.
So we best to keep the paper token as a fallback rather than removing it completely.
So usually in our setup,
Databricks provide Unity AI Gateway, so it is quite achieved like as a platform, right?
In the platform, we can set up fallback, GLM provision as a main model, and GLM paper token as a fallback.
When we run trial, it's usually we see that 10 percent of the time the paper token model is invoked, and the customer does not realize any difference between provisioning or paper token, right?
And thirdly, the number are quite the flaw numbers, right?
Because it's influenced a lot by the enterprise nature,
such as if you guys have deals with the hyperscalers, enterprise discount, saving plans. So it can change the number quite drastically.
So lastly,
we also strongly believe that switching from paper token to provisioning is not the only way to achieve cost efficiency.
We are now adopting semantic model routing and linguistic model routing as well, using the newly released OpenJev.
Because due to our new with our new IPS research paper, on tokenization tags,
we found that linguistic model routing and semantic model routing can save the cost by also like 40 to 50 percent, right?
Give you an example, some model is not as efficient in Vietnamese and Chinese as with other models.
So we pay attention to tokenization tags very deeply.
And that will be the end of the meeting.
Just to recap for you guys, I leave you guys two bullet points.
The first one is there is an efficiency point in which your company can use the formula to calculate at this point, I should consider switching from paper token to provisioning.
Secondly,
the output of this method,
we strongly believe that a 30 percent to 50 percent cost optimization is quite achievable.
So thank you guys again. I'm TA from Techcombank. Hope you guys have a wonderful evening ahead.
Thank you, TA, for Techcombank.
Thank you, TA, for sharing your insights.

## 原文 Original

然后下一位我们欢迎这个TA在Techcom Bank。So next let's welcome TA from Techcom Bank。
大家掌声欢迎。
Good afternoon everyone.
I think it's such an amazing day in Shanghai the weather is quite lovely but it's quite late in the day so I will try to make it short in the next 10 or 15 minutes probably you guys have heard a lot about AI models infrastructure a lot about。
In the next 10 to 15 minutes, we'll walk through with you guys about our recent research,
and one of the top 2 methods that we actively have been researching and adopting to cut down the cost of AI inferencing.
So a little bit about myself: people call me TA,
I'm now currently owning and running the data and AI platform and the agentic platform of one of the biggest commercial banks in Vietnam.
So this basically this next chart, it's not working, it's not working.
Okay, it's not working.
So this chart basically kind of resonates with everyone,
right?
This is the adoption chart.
Basically everyone goes, every organization goes to this chart.
We have basically 3 phases: the pilot phase,
the adoption phase a little bit, and then scale.
So at the scaling phase, you start seeing massive consumption of tokens.
Your AI TCO, right, basically your cost is growing also off the chart.
So during our last year, we had spent a lot of time actively researching and figuring out what we should do about this cost.
And it's all boiled down to one single metric that we have been trying to find a way to bring it down.
There's a lot of other good metrics, like caching, increasing the rate of caching, optimizing the rate of input to output ratio,
but this is basically the metric that we spend a lot of our energy effort and time into bringing it really down, right?
This effective blended cost per million token is basically the cost of input and output of the whole organization,
and after the caching rate, right,
for most organizations, as with ourselves, we've seen this cost slightly going down,
but from time to time it's actually going up quite exponentially because user behavior we tend to want to use the best model out there, such as Opus.
We opt to not use Sonnet or Haiku that much anymore.
So that cost is actually going up.
Just to give you guys a better perspective, on all the available methods to pay the bill out there, there is subscription-based,
basically paying for Claude Code, Kiro from AWS, or Ollama as an AI inference, and there's a paper token, which basically most companies use nowadays,
right?
And then there's provisioning.
Provisioning basically you own or rent the GPU from hyperscalers such as AWS.
And during the last year, we have published a research paper called "The Efficiency Point," and with the efficiency point,
this is just to save you guys time from reading a very long research paper, this is the math behind it.
The numerator is basically the cost for running provisioning a GPU, and the denominator is basically cost for paper token.
And to give you guys a perspective and a real example of how we apply this math, this is basically the biggest question nowadays, right?
Should we now host GLM 5.3?
We have run a lot of experiments set up, such as running with B200 on AWS, or even H200, but B200 nowadays provides the best cost efficiency, and maximum token output.
And if you guys have a chance to grab your hand on B300, that would be awesome, but it's quite not there yet, right?
It's not available for most people.
So with B200, the AWS flat price is roughly $140 per hour, and with this setup, we'll now go into a real example, right?
If your company runs 67 billion tokens per month,
should I be switching?
On the right-hand side, you see the cost for running paper token, basically the effective blended cost is $2.
To break it down, $2 means GLM 5.3 nowadays charges around $1 per million input, and $5 per million output, right?
And normally your organization input and output ratio should be around 4 to 1 for general purpose, and for heavy use case like tool calling, MCP,
RAG agent, the ratio can range from 10 to 1 to 15 to 1.
50 to 1.
So the left-hand side is basically the cost for paper token on an organization level.
And the right-hand side is the cost for provisioning.
So we will provision 2 nodes of AWS 8B200 GPUs, basically 16 B200 GPUs, and that will cost around $166K per month.
So with this number, it's very evident that you should not be switching, right?
Because you are running a 3K deficit for your organization.
So now begs the question, when should I be switching?
Basically now you have all the number, the ingredient to calculate.
$166K to provision the model,
$2 effective cost per million token, so you can calculate the token point that you should be switching, which we call it the efficiency point.
So the efficiency point is around 83 million.
What does this mean?
So if your organization consumes more than 83 million tokens per month, you should consider switching, and that is the point where you start gaining efficiency.
Below this point, you actually run a deficit because your GPU is not at the efficient consumption rate, and you actually pay for the full price of the GPU because you basically are renting it, right?
One.
Problem that we see in real practice is that provisioning the model is limited by the concurrency unit,
right?
CCU.
So there's a lot of CCU setup that we have tried, for now we still strongly believe that GLM 5.3 at 8 at one node with 8 B200 is the best setup.
And this is basically the whole presentation in just one slide, with the chart is quite clear.
Below the efficiency point, you run a very big deficit, and above the efficiency point, you will gain a lot of efficiency in cost quite dramatically.
And during our practice, we found that this is basically the path to gain best efficiency in cost.
It's quite a no-brainer for you to switch from credit-based to paper token, right?
Because most of us, we run Claude Code with 200 credit plans, and it's just not enough, and we run into overage.
And overage cost is quite high, and just switching to paper token using GLM is much more efficient.
And when you should consider for to switch from paper token to provisioning is when you reach the efficiency point.
And when you start in the provisioning mode, you should really consider when you should be scaling up.
If you reach maximum concurrency,
right?
So at the end of the day, how much money are you expecting to save?
Right?
We expected and we strongly believe that a 30 to 50 percent cost efficiency is quite achievable, and this is an example math.
If your company runs 300 billion tokens per month,
if you run paper tokens, you are spending 500K.
If you run provisioning, you should be spending 200K.
So that is 58 percent cost efficiency.
And more on top of that, we have seen that the cost efficiency can be more than just 50 percent due to the enterprise nature.
Because this is influenced a lot due to the saving plans that you guys have, because you guys rent EC2 from hyperscalers such as AWS, GCP,
or Azure, so it contains multi-year saving plans, and then there's an enterprise discount that your company has negotiated.
So that can influence the price quite a lot.
But on the left-hand right-hand side, the operational staff cost, the cost to maintain auto scaling is also worth considering.
So three problem statements before you guys can consider switching between this model, paper token to provisioning.
GPU is actually quite scarce, right?
You for some company is quite hard for you to get your hand on GPUs.
So it you need to plan ahead and deal with the hyperscaler to get the GPUs.
So basically that is the biggest blocker now.
Secondly, because if we set up auto scaling for us, we have seen that cases we need to grow from 12 GPUs to 15 GPUs due to peak time traffic.
So we best to keep the paper token as a fallback rather than removing it completely.
So usually in our setup,
Databricks provide Unity AI Gateway, so it is quite achieved like as a platform, right?
In the platform, we can set up fallback, GLM provision as a main model, and GLM paper token as a fallback.
When we run trial, it's usually we see that 10 percent of the time the paper token model is invoked, and the customer does not realize any difference between provisioning or paper token, right?
And thirdly, the number are quite the flaw numbers, right?
Because it's influenced a lot by the enterprise nature,
such as if you guys have deals with the hyperscalers, enterprise discount, saving plans. So it can change the number quite drastically.
So lastly,
we also strongly believe that switching from paper token to provisioning is not the only way to achieve cost efficiency.
We are now adopting semantic model routing and linguistic model routing as well, using the newly released OpenJev.
Because due to our new with our new IPS research paper, on tokenization tags,
we found that linguistic model routing and semantic model routing can save the cost by also like 40 to 50 percent, right?
Give you an example, some model is not as efficient in Vietnamese and Chinese as with other models.
So we pay attention to tokenization tags very deeply.
And that will be the end of the meeting.
Just to recap for you guys, I leave you guys two bullet points.
The first one is there is an efficiency point in which your company can use the formula to calculate at this point, I should consider switching from paper token to provisioning.
Secondly,
the output of this method,
we strongly believe that a 30 percent to 50 percent cost optimization is quite achievable.
So thank you guys again. I'm TA from Techcombank. Hope you guys have a wonderful evening ahead.
Thank you, TA, for Techcombank.
谢谢TA的分享。
