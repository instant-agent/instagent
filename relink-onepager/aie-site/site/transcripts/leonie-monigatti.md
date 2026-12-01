# 我们如何构建面向端侧Agent的开放决策模型
# How We're Building Open Decision Models for On-Device Agents

讲者 Speaker：Leonie Monigatti
时间 Time：2026-11-06 14:45–15:01（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

感谢 Gavin 带来的精彩演讲，也感谢你分享这个模型。
很高兴能和大家分享这个出色的模型。好。
接下来，让我们有请来自 Liquid AI 的 Leonie。
她是 Liquid AI 的技术人员，将为我们介绍一个非常有意思的新模型——决策模型。这可是当下硅谷最热门的话题。
太好了。大家能听到我说话吗？
太好了。
能把幻灯片调出来吗？
哦，我可以开始讲了吗？
我只需要把幻灯片调出来。
好的。
太好了！非常感谢大家邀请我来。
马上就会开始。
太好了。
好了，大家能听清我说话吗？
太好了。
太好了！非常感谢大家邀请我来。
我叫莱奥妮。
我在 Liquid AI 的后训练团队工作。
在 Liquid AI，我们开发能够在边缘设备上高效运行的模型。
我原本打算讲讲我们是如何为端侧智能体开发开放模型的。
但后来出现了这个。听说过 GEV 或决策模型的请举手。嗯，还真不少。太好了。
如果还没听说过，简单介绍一下：今年九月中旬，Typesafe AI 发布了 GEV。GEV 是一种新型的前沿模型。
Typesafe 称之为“系统一模型”。
目前业内其他人都称之为“决策模型”。
那么，为什么大家都对这类模型如此兴奋呢？
仔细想想，如今我们在软件中使用大语言模型，并不只是让它生成文本或进行聊天。
还会用它来做很多小决策。
比如在工具调用中，我们会让模型生成结构化输出。
所以，它本质上还是在生成词元。
但这样做成本高、耗时，还容易出错。
决策模型只需运行一次，就能返回一个带有类型信息的答案和一个置信度分数。
这样一来，决策就更快了，
成本更低，也比较可靠。
于是，大家自然而然地争相构建自己的决策模型。
我们也不例外。
所以，在过去六七周里，我们发布了一系列不同的决策模型。
嗯，我们既有通过 API 提供的高性能模型，也有适用于边缘设备、体量更小的开放模型。
我今天早上查看时，我们的 D1 Ultra 模型在人工智能决策指数榜单上位居榜首。
而且它与 GEV 相比也很有竞争力。所以我决定把这次演讲改为介绍它。
那么，
在演讲前一周，临时把主题换成一个全新的、而且随时可能过时的话题，真的是个好主意吗？
嗯，
让我们问问决策模型吧。
那么，决策模型是这样工作的。
你给它输入一个当前状态，比如这里的情况。
我一周后要做一场演讲。
呃，我在考虑把演讲主题换成一个全新的、而且每天都在变化的内容。
呃，
然后，我会针对这个情况向它提一个问题。
那么，这样做是个好主意吗？
然后，模型进行一次前向计算，呃，返回一个特定类型的答案。
在这种情况下，
它非常确定这绝对不是个好主意。
嗯，
这只是与决策模型交互的一种方式。
这些叫作基本操作。
呃，这个叫作“空值”（null）。
所以这是一个是非题。
但还有一种叫作“评分”（score）的基本操作。
所以我可以问它：从 1 到 5 分来看，这个主意有多好？
这次它给了 1 分，意思是非常糟糕。
呃，还有一种叫作“选择”（choice）的基本操作。
所以我可以给它不同的选项。
所以我可以问：“我应该继续用原来的主题吗？”
我应该……吗？
呃，改用新主题吗？
还是应该做点完全不同的事？
注意，这里模型还返回了一个置信度分数。
而这种置信度分数正是这些模型如此有用的原因：决策模型可能会出错，但它们会告诉你自己什么时候没有把握。
所以你可以自行决定把置信度阈值设在哪里。
所以你可以说，比如：
如果模型有九成把握，就直接采用它的结果；否则，就请人来判断。
所以。
这对智能体的应用场景特别有用，对吧？
所以，显然大家都对这些模型感到非常兴奋。
我们究竟该怎么构建这些模型呢？
不过遗憾的是，我们没法直接照搬 GEV，因为我们对它的了解都来自发布博客，而博客里只说了类似“这是一种新的模型架构”这样的话。
他们用的是一种叫作“面向校准决策的强化学习”的方法。说实话，这到底是什么意思，我们也完全搞不懂。
呃，
但这不是在批评他们，对吧？
该肯定的还是得肯定。
我们得好好感谢一下 Typesafe AI 团队。
是他们让整个行业重新思考：要实现真正的自动化，我们究竟该如何构建这些模型。
好的。
GEV 为我们指明了目标，却没有告诉我们具体怎么做。没关系。
这正是开放生态系统发挥作用的地方。
所以，接下来的演讲也可以叫作《开放生态系统如何逆向解析 GEV》。
呃，
接下来我会重点介绍 Liquid 是如何构建决策模型的，不过你也会看到，其中一些思路同样体现在开放生态系统中。
那么，
Typesafe 花了两年时间秘密研发 GEV。
而发布之后，不到一周就出现了一个复刻版。
事实证明，构建决策模型只需要任意一个大语言模型，再加上这么几行代码就够了。不用细看代码。
看看，代码就这么几行。
所以，这叫作纯推理技术。
它的核心思路是，你可以使用任何大语言模型，
我们这里针对端侧运行做了优化，所以使用的是自家的 LFM3 系列模型，然后以一种非常特定的方式向模型提问。
这里可以看到，我们先向模型提供当前状态，然后提出问题，
接着，我们给每个选项都加上一个对应的标记，也就是 A、B 和 C。
然后，我们要求模型只回答对应选项的标记。
这样来看，剩下的代码就更容易理解了。
所以，我们只做一次前向计算，然后只看最后一个位置的 logits，因为我们只关心下一个 token。
然后，我们只关注各个选项代码对应的 token。
这里就是 A、B 和 C。
接着对这些值做 Softmax 归一化，好了，一个决策模型就有了。
就是这个。
这种方法确实有效，但显然比较粗糙。
它是个不错的基准，但显然，正如你能想到的，这种方法也存在很多问题。
那么，第一个问题是，
大家都知道，
大语言模型训练的目标是预测下一个 token，而不是真正做决策。
所以这意味着不同。
问题。
比如这个。
在这种情况下，只要我调整选项的顺序，模型每次给出的答案就会不一样。这显然是个问题。
很明显，在这个例子中，模型偏向于选择 B，所以我们需要训练它，让它真正学会做决策。那么具体该怎么做呢？
我们选取一系列不同的分类任务，把它们转换成我刚才展示的提示词模板。
然后，我们用这些数据进行监督微调。
有些团队会进行全参数微调。
有些团队则会使用 LoRA 微调。
在我们的实验中，我们发现 LoRA 比全参数微调效果更好，而且成本也更低。
所以，我们用这些分类任务来训练模型，把它培养成一个通用分类器。
说到通用分类器，决策模型究竟更像分类器，还是更像能生成结构化输出的大语言模型呢？
实际上，开源生态在这一点上逐渐分化成了两条路线。
所以，我们有基于编码器的方法，也有基于解码器的方法。
幸运的是，在 Liquid，我们两种方案都有。
所以在我们发布的第一个版本中，
呃，我们决定同时采用基于编码器和基于解码器的方案。
上周，我们发布了新一代决策模型。这一次，我们决定融合两种方案各自的优势。
那这意味着什么呢？
现在我们采用基于解码器的方案，然后去掉因果注意力掩码。
因为仔细想想，训练来预测下一个词元的大语言模型，本来只能看到之前的所有词元，
而不能看到后面的任何词元。
所以，它才需要因果注意力掩码。
但对决策模型来说，这就不太合理了。
为什么决策模型不能查看所有词元呢？
所以我们去掉因果注意力掩码，让模型具备双向注意力，能够像编码器一样查看所有词元，对吧？
现在，我们有了一个经过训练、能够做出决策的模型。
还有一个问题。
刚训练完时，这些模型往往过于自信。
这意味着，模型可能声称自己有 90% 的把握，实际却只有 70% 的正确率。
还记得吗？我之前说过，置信度分数正是这些模型如此实用的关键。
所以，当模型说自己有 90% 的把握时，出错的概率就应该只有十分之一。那么，我们该如何校准这些置信度分数呢？
显然，Typesafe 使用了一种叫作强化学习的方法来校准决策的置信度。
但事实证明，我们根本不需要强化学习。
目前，开放生态中的许多团队采用的是一种叫作“温度缩放”的方法。
呃，说到温度参数，你可能会想到那个用来调节大语言模型输出创造性的参数。
但你可能不知道，它还可以用来调整各个 token 的概率分布。
所以，如果调高温度参数，就可以让概率分布变得更平坦。
如果把它调低，
就可以让概率分布更加集中。
这样一来，我们就能校准置信度分数，而无需改变各个 token 的排序。
所以，这个……
这基本就是我们用来构建决策模型的方法。
正如你刚才看到的，
这些方法非常强大，性能足以媲美原始的 GeF 模型。那么，接下来该怎么做呢？
那么——
我们要不要把模型做得足够小，让它能在设备端运行？
我们是不是该开始加入新的模态？
我们是不是该开始考虑新的基础组件了？
所以，在上周发布的最新版本中，我们决定以上几点全都要做。
最终，我们推出了两个新的决策模型，
它们的参数量都在20亿左右，因此足够轻巧，
可以轻松地在手机或笔记本电脑上运行。
两者都支持多模态。
其中一个支持文本和视觉两种模态，另一个则支持文本、视觉和音频三种模态。
我们也开始加入新的基础组件。
所以，接下来应该很快就能看到，
看到了吗？
再等一下……不行，加载不出来。
好。
是这样吗？
好的。
我们要播放一下。
你还需要再来一个吗？
不用吗？
好，很遗憾，演示就到这里。非常感谢。
这里你会看到我的同事，我们的决策模型主要靠他在背后做了大量工作。
他正在自己的 MacBook 笔记本上运行我们的 D1、2B 模型。
这个模型实际上正在接收他摄像头的视频流，并进行识别。
呃，识别他指定的不同物体，并在它们周围画出边界框。
这是我们最近刚加入的一项新基础能力。
所以——
我需要——
好的。
所以很显然，我们才刚刚起步。
呃，还有很多事情要做。
对吧？
所以，这些成果都只是最近几周才有的，说不定下周我今天讲的内容就过时了。
所以我觉得，现在正是思考应用场景、探索还能加入哪些新基础能力的绝佳时机。
所以，如果这些内容有任何一点让你感兴趣，
我们的决策模型可以在 Hugging Face 上获取。
快去下载，装到手机或笔记本电脑上试试吧。
看看你能用它做些什么。
如果你试了，欢迎在社交媒体上标记我。我常用 X 和领英。非常感谢！

## English

Thank you, Gavin, for a great talk, and thank you for sharing this model.
Great model with everyone. Okay.
Now, next we're going to invite Leonie from Liquid AI.
Um, technical staff of, uh, Liquid AI that's going to share us with really this really interesting new model, uh, about decision model, which is literally the hottest topic in Silicon Valley right now.
Awesome. Can you hear me?
Great.
Can we get those slides?
Oh, can I speak?
I just need the slides.
Okay.
Awesome. Thank you so much for having me.
It'll start in a second.
Awesome.
All right. Can everybody hear me all right?
Great.
Awesome. Thank you so much for having me.
I'm Leonie.
I work on the post-training team at Liquid AI.
And at Liquid, we build efficient models for the edge.
So initially, my talk was going to be about how we're building open models for on-device agents.
But then this happened, raise your hand if you've heard of GEV or decision models. Yes, quite a few. Awesome.
If you haven't, in mid-September, Typesafe AI released GEV. And GEV is a new type of frontier model.
Typesafe calls them system one models.
Everyone else in the industry currently calls them decision models.
Now, why is everyone so excited about them?
So if you think about it, how we're using LLMs today in our modern software is not only for text generation or chat.
It's also to make a lot of small decisions.
So in the form of tool calling, for example, you have the model generate structured outputs.
So it's generating tokens.
And that's expensive, takes time, and it can lead to mistakes.
A decision model does one pass and returns you a typed answer and a confidence score.
So that makes the decisions fast,
cheap, and somewhat reliable.
So naturally, everyone then rushed to build their own decision models.
Including us.
So in the last six or seven weeks, we've released a bunch of different decision models.
Um, so we have very powerful API-hosted ones, and we have smaller, uh, open ones for edge devices.
So last time I checked this morning, our D1 Ultra model is leading the decision index, the artificial intelligence decision index.
And it's very competitive with GEV. So that's why I decided to change my talk to this.
Now,
is it a good idea to change your talk the week before to something completely new and that could be outdated anytime?
Well,
let's ask a decision model.
So here's how a decision model works.
You give it a state, in this case.
I'm saying I'm giving a talk in a week.
Uh, I'm thinking about changing the topic to something completely new that's changing every day.
Uh,
and I give it a question about this state.
So is this a good idea?
And then the model does a forward pass, uh, and returns a typed answer.
In this case,
it was very sure that this is a very bad idea.
Um,
this is just one way to interact with a decision model.
These are called primitives.
Uh, this one is, um, called a null.
So it's a yes or no question.
But there's also something called score.
So I can ask it, uh, on a scale from 1 to 5, how good of an idea is this?
In this case, it said 1, very bad.
Uh, then there's also choice.
So I can give it different options.
So I can say, should I stay with my original topic?
Should I,
uh, change to the new topic?
Should I do something completely different?
And notice how here the model's also returning me a confidence score.
And this confidence score is what makes these models so useful because decision models can be wrong, but they will tell you when they're unsure.
So you get to decide where you want to put that threshold.
So you can say, for example,
if the model is 90% confident, then just run with it. And otherwise, ask a human for the input.
So.
This is super useful for agent use cases, right?
So obviously, everyone's super excited about these models.
How do we actually build these?
So unfortunately, we can't really copy GEV because all we know about GEV is from their release blog, and there they say something like, it's a new model architecture.
They're using something called reinforcement learning for calibrated decisions. And to be honest, we have no idea what any of that means.
Uh,
but this is not criticism, right?
Credit where credit is due.
We have to give a huge shout-out to the Typesafe AI team.
For making an entire industry rethink how we should be building these models to achieve true automation.
Okay.
GEV gives us a target, but not the recipe. That's fine.
This is where the open ecosystem is coming in.
So the rest of this talk could also be titled How the Open Ecosystem is Reverse Engineering GEV.
Uh,
I'm going to be focusing on how we at Liquid build our decision models, but you'll see some of these points reflected in the Open Ecosystem as well.
Now,
Typesafe has spent two years in stealth building GEV.
And then after the release, it took less than a week for a copy to appear.
Turns out all you need to make a decision model is any LLM and about this many lines of code. Don't read the code.
Just look at how few lines of code that is.
So this is called an inference-only technique.
And the idea is that you can use any LLM,
in our case since we're optimizing for on-device, we're using our LFM3 family, and then you prompt the model in a very specific way.
So here you can see we give it the state, then the question,
and then for each option, we attach an option-level token. So A, B, and C.
And then we tell the model to only answer with the option-level token.
The rest of this code is easier to understand if we look at it like this.
So we do one forward pass, and then we're only looking at the logits of the last position because we're only interested in the next token.
And then we're only looking at the tokens of the possible option, option codes.
So A, B, and C in this case.
Then we do softmax over it, and boom, we have a decision model.
This.
This actually works, but it's clearly a naive approach.
It's a good baseline to beat, but clearly, as you can guess, this comes with a lot of problems.
So problem number one,
as all of you know,
LLMs are trained to predict the next token, not really to make decisions.
So that means different.
Problems.
For example, this one.
When I change the order of the options in this case, the model returns me a different answer every time. Well, this is bad.
Clearly, here in this example, the model is biased towards the letter B, so we need to train the model to actually make decisions. So how does that work?
We take a bunch of different classification tasks, and we convert them into the prompt template that I just showed you earlier.
And then we do SFT over it.
Some teams do full fine-tuning.
Some teams do, uh, LoRA.
In our case, we found that LoRA was more effective than full fine-tuning, and it's also cheaper.
So we train the model over these classification tasks into a general-purpose classifier.
So speaking of general-purpose classifiers, now is a decision model more like a classifier or more like an LLM for structured outputs?
This is actually where the Open Ecosystem kind of split into two.
So we have encoder-based approaches, and we have decoder-based approaches.
Luckily, at Liquid, we have both.
So in our first release,
uh, we decided to do both an encoder-based approach and a decoder-based approach.
Last week, we released our newest generation of decision models, and for this, we decided to take the best of both worlds and combine it.
So what does that mean?
We now take a decoder-based approach, and then we lift the causal mask.
Because if you think about it, an LLM that's trained to predict the next token is only supposed to look at all the past tokens,
but not at any future tokens.
So that way, that's why it has a causal mask.
For a decision model, that doesn't make much sense.
Why shouldn't the decision model not be allowed to look at all of the tokens?
So we lift the causal mask and give it bidirectional attention so it can look at all of the tokens, kind of in an encoder, right?
Now, we have a model that's trained to make predict, uh, make decisions.
There's another problem.
Right after training, these models are overconfident.
That means a model can say, I'm 90% confident, but can be right only 70% of the time.
And remember, earlier I said the confidence score is actually what makes these models so useful.
So when a model says it's 90% confident, it should only be wrong 1 out of 10 times. So how do we calibrate these confidence scores?
So apparently, Typesafe uses something called reinforcement learning for calibrated decisions.
But it turns out we actually don't need any reinforcement learning at all.
So at the moment, what a lot of teams are doing in the Open Ecosystem is called temperature scaling.
Uh, and if you think about the temperature parameter, maybe you're thinking about the parameter that's used to kind of tune the creativity of your LLM outputs.
But what you may not know is that it's also useful to kind of shape the distribution of, over your tokens.
So if you increase the, the temperature parameter, you can kind of flatten out the distribution.
And if you decrease it,
you can kind of sharpen it.
And that allows us to calibrate the confidence scores without actually touching the order of the tokens.
So this.
Is kind of the recipe we're using to make our decision models.
And as you saw earlier,
these are super powerful and competitive with the original GeF model. Now, where do we go from here?
So—
Should we make it small enough to fit on-device?
Should we start adding new modalities?
Should we start thinking about new primitives?
So in our last release from last week, we decided to do all of the above.
And the result of that is two new decision models,
both are in the 2 billion parameter count, so they're fit,
they fit really comfortably on your phone or your laptop.
Both are multimodal.
So we have one that's multimodal across text and vision, and one that's omnimodal across text, vision, and audio.
And we started adding new primitives.
So here in a second, hopefully,
see?
In a second, no. It's not loading.
Okay.
Is it.
Okay.
We're going to play.
Do you need to one more?
No?
Okay. Unfortunately, that's like the demo. Thank you so much.
So here you'll see my colleague who's doing a lot of the heavy lifting behind our decision models.
He is running our D1, 2B on his laptop, on his MacBook.
And the, the, the model is actually taking in the video stream of his camera and detecting,
uh, different objects he specified and drawing bounding boxes around them.
So this is a new primitive we've just recently added.
So—
I need—
Okay.
So clearly, we're just getting started.
Uh, there's still so much to do,
right?
So all of this is just a few weeks old, and the chances of this talk being outdated next week are very high.
So I think this is such an exciting time to start thinking about the use cases and how, like, what kind of new primitives we can add.
So if any of this is interesting to you,
our decision models are available on Hugging Face.
Go download them and put them on your phone or your laptop.
See what you can do with it.
And if you do, please tag me on socials. I'm active on X and LinkedIn. Thank you very much.

## 原文 Original

Thank you, Gavin, for a great talk, and thank you for sharing this model.
Great model with everyone. Okay.
Now, next we're going to invite Leonie from Liquid AI.
Um, technical staff of, uh, Liquid AI that's going to share us with really this really interesting new model, uh, about decision model, which is literally the hottest topic in Silicon Valley right now.
Awesome. Can you hear me?
Great.
Can we get those slides?
Oh, can I speak?
I just need the slides.
Okay.
Awesome. Thank you so much for having me.
It'll start in a second.
Awesome.
All right. Can everybody hear me all right?
Great.
Awesome. Thank you so much for having me.
I'm Leonie.
I work on the post-training team at Liquid AI.
And at Liquid, we build efficient models for the edge.
So initially, my talk was going to be about how we're building open models for on-device agents.
But then this happened, raise your hand if you've heard of GEV or decision models. Yes, quite a few. Awesome.
If you haven't, in mid-September, Typesafe AI released GEV. And GEV is a new type of frontier model.
Typesafe calls them system one models.
Everyone else in the industry currently calls them decision models.
Now, why is everyone so excited about them?
So if you think about it, how we're using LLMs today in our modern software is not only for text generation or chat.
It's also to make a lot of small decisions.
So in the form of tool calling, for example, you have the model generate structured outputs.
So it's generating tokens.
And that's expensive, takes time, and it can lead to mistakes.
A decision model does one pass and returns you a typed answer and a confidence score.
So that makes the decisions fast,
cheap, and somewhat reliable.
So naturally, everyone then rushed to build their own decision models.
Including us.
So in the last six or seven weeks, we've released a bunch of different decision models.
Um, so we have very powerful API-hosted ones, and we have smaller, uh, open ones for edge devices.
So last time I checked this morning, our D1 Ultra model is leading the decision index, the artificial intelligence decision index.
And it's very competitive with GEV. So that's why I decided to change my talk to this.
Now,
is it a good idea to change your talk the week before to something completely new and that could be outdated anytime?
Well,
let's ask a decision model.
So here's how a decision model works.
You give it a state, in this case.
I'm saying I'm giving a talk in a week.
Uh, I'm thinking about changing the topic to something completely new that's changing every day.
Uh,
and I give it a question about this state.
So is this a good idea?
And then the model does a forward pass, uh, and returns a typed answer.
In this case,
it was very sure that this is a very bad idea.
Um,
this is just one way to interact with a decision model.
These are called primitives.
Uh, this one is, um, called a null.
So it's a yes or no question.
But there's also something called score.
So I can ask it, uh, on a scale from 1 to 5, how good of an idea is this?
In this case, it said 1, very bad.
Uh, then there's also choice.
So I can give it different options.
So I can say, should I stay with my original topic?
Should I,
uh, change to the new topic?
Should I do something completely different?
And notice how here the model's also returning me a confidence score.
And this confidence score is what makes these models so useful because decision models can be wrong, but they will tell you when they're unsure.
So you get to decide where you want to put that threshold.
So you can say, for example,
if the model is 90% confident, then just run with it. And otherwise, ask a human for the input.
So.
This is super useful for agent use cases, right?
So obviously, everyone's super excited about these models.
How do we actually build these?
So unfortunately, we can't really copy GEV because all we know about GEV is from their release blog, and there they say something like, it's a new model architecture.
They're using something called reinforcement learning for calibrated decisions. And to be honest, we have no idea what any of that means.
Uh,
but this is not criticism, right?
Credit where credit is due.
We have to give a huge shout-out to the Typesafe AI team.
For making an entire industry rethink how we should be building these models to achieve true automation.
Okay.
GEV gives us a target, but not the recipe. That's fine.
This is where the open ecosystem is coming in.
So the rest of this talk could also be titled How the Open Ecosystem is Reverse Engineering GEV.
Uh,
I'm going to be focusing on how we at Liquid build our decision models, but you'll see some of these points reflected in the Open Ecosystem as well.
Now,
Typesafe has spent two years in stealth building GEV.
And then after the release, it took less than a week for a copy to appear.
Turns out all you need to make a decision model is any LLM and about this many lines of code. Don't read the code.
Just look at how few lines of code that is.
So this is called an inference-only technique.
And the idea is that you can use any LLM,
in our case since we're optimizing for on-device, we're using our LFM3 family, and then you prompt the model in a very specific way.
So here you can see we give it the state, then the question,
and then for each option, we attach an option-level token. So A, B, and C.
And then we tell the model to only answer with the option-level token.
The rest of this code is easier to understand if we look at it like this.
So we do one forward pass, and then we're only looking at the logits of the last position because we're only interested in the next token.
And then we're only looking at the tokens of the possible option, option codes.
So A, B, and C in this case.
Then we do softmax over it, and boom, we have a decision model.
This.
This actually works, but it's clearly a naive approach.
It's a good baseline to beat, but clearly, as you can guess, this comes with a lot of problems.
So problem number one,
as all of you know,
LLMs are trained to predict the next token, not really to make decisions.
So that means different.
Problems.
For example, this one.
When I change the order of the options in this case, the model returns me a different answer every time. Well, this is bad.
Clearly, here in this example, the model is biased towards the letter B, so we need to train the model to actually make decisions. So how does that work?
We take a bunch of different classification tasks, and we convert them into the prompt template that I just showed you earlier.
And then we do SFT over it.
Some teams do full fine-tuning.
Some teams do, uh, LoRA.
In our case, we found that LoRA was more effective than full fine-tuning, and it's also cheaper.
So we train the model over these classification tasks into a general-purpose classifier.
So speaking of general-purpose classifiers, now is a decision model more like a classifier or more like an LLM for structured outputs?
This is actually where the Open Ecosystem kind of split into two.
So we have encoder-based approaches, and we have decoder-based approaches.
Luckily, at Liquid, we have both.
So in our first release,
uh, we decided to do both an encoder-based approach and a decoder-based approach.
Last week, we released our newest generation of decision models, and for this, we decided to take the best of both worlds and combine it.
So what does that mean?
We now take a decoder-based approach, and then we lift the causal mask.
Because if you think about it, an LLM that's trained to predict the next token is only supposed to look at all the past tokens,
but not at any future tokens.
So that way, that's why it has a causal mask.
For a decision model, that doesn't make much sense.
Why shouldn't the decision model not be allowed to look at all of the tokens?
So we lift the causal mask and give it bidirectional attention so it can look at all of the tokens, kind of in an encoder, right?
Now, we have a model that's trained to make predict, uh, make decisions.
There's another problem.
Right after training, these models are overconfident.
That means a model can say, I'm 90% confident, but can be right only 70% of the time.
And remember, earlier I said the confidence score is actually what makes these models so useful.
So when a model says it's 90% confident, it should only be wrong 1 out of 10 times. So how do we calibrate these confidence scores?
So apparently, Typesafe uses something called reinforcement learning for calibrated decisions.
But it turns out we actually don't need any reinforcement learning at all.
So at the moment, what a lot of teams are doing in the Open Ecosystem is called temperature scaling.
Uh, and if you think about the temperature parameter, maybe you're thinking about the parameter that's used to kind of tune the creativity of your LLM outputs.
But what you may not know is that it's also useful to kind of shape the distribution of, over your tokens.
So if you increase the, the temperature parameter, you can kind of flatten out the distribution.
And if you decrease it,
you can kind of sharpen it.
And that allows us to calibrate the confidence scores without actually touching the order of the tokens.
So this.
Is kind of the recipe we're using to make our decision models.
And as you saw earlier,
these are super powerful and competitive with the original GeF model. Now, where do we go from here?
So—
Should we make it small enough to fit on-device?
Should we start adding new modalities?
Should we start thinking about new primitives?
So in our last release from last week, we decided to do all of the above.
And the result of that is two new decision models,
both are in the 2 billion parameter count, so they're fit,
they fit really comfortably on your phone or your laptop.
Both are multimodal.
So we have one that's multimodal across text and vision, and one that's omnimodal across text, vision, and audio.
And we started adding new primitives.
So here in a second, hopefully,
see?
In a second, no. It's not loading.
Okay.
Is it.
Okay.
We're going to play.
Do you need to one more?
No?
Okay. Unfortunately, that's like the demo. Thank you so much.
So here you'll see my colleague who's doing a lot of the heavy lifting behind our decision models.
He is running our D1, 2B on his laptop, on his MacBook.
And the, the, the model is actually taking in the video stream of his camera and detecting,
uh, different objects he specified and drawing bounding boxes around them.
So this is a new primitive we've just recently added.
So—
I need—
Okay.
So clearly, we're just getting started.
Uh, there's still so much to do,
right?
So all of this is just a few weeks old, and the chances of this talk being outdated next week are very high.
So I think this is such an exciting time to start thinking about the use cases and how, like, what kind of new primitives we can add.
So if any of this is interesting to you,
our decision models are available on Hugging Face.
Go download them and put them on your phone or your laptop.
See what you can do with it.
And if you do, please tag me on socials. I'm active on X and LinkedIn. Thank you very much.
