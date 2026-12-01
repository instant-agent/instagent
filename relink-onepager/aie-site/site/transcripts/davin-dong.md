# Agentic Harness: 实时音视频 AI 访谈
# Agentic Harness: Real-Time Audio and Video AI Interviews

讲者 Speaker：Davin YC Dong
时间 Time：2026-11-05 15:13–15:28（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

接下来我们有请 Cookie Labs 的董永超老师分享的内容是 Agentic Harness 实时音视频 AI 实时音视频 AI 访谈，有请。
好。
呃大家好我叫 Devon 然后我的中文名叫董永超有没有的有超人的超呃然后有个 fun fact 让大家记让大家记住我就是永超的英文简写是 YC 然后我在很小很小的时候大家就叫我 YC 了呃我的朋友然后呢你也能知你也能想象我 13 年去了美国然后 15 年底搬去了湾区之后我在想卧槽我这名字怎么犯了大忌 why combinator 的名字我也敢乱叫所以我后来 15 年啊 11516 年的时候我就加了个新的英文名我叫 Devon 所以现在请大家叫我 Devon 我不敢叫自己叫 YC 了好然后那个呃给大家介绍一下我们就是呃呃我我自己就是非常经典的这个就是国内读了本科然后去美国读了研究生然后很早的时候就加入了 Instagram 大大概当时也就 100 号人然后后来我去了腾讯深圳去了 TikTok 新加坡然后后来我就自己出来创业了我整我的 10 年的职业生涯正好前面 7 年是在做 C 端的产品负责过产品啊呃运营啊增长啊商业化啊呃后来 3 年做过 to be 的营销相关的工作那呃我们公司现在我们的 CTO 也是一位老 Meta 老 Airbnb 然后也创业过 3 年做 voice agent 然后我们的 CRO 久问从尼尔森出来干了很多年然后我们在呃我们是一家美国公司然后我们在美国融了大概呃 7.3 个 million 然后总部在新加坡然后在呃在呃 sorry 我们总部在那个旧金山然后新加坡我们也放了一个小 office 呃那我们做的是一个很古老的生意呃叫用户访谈用户访谈啥意思呢就比如说有一个消费品他想知道你为什么买它为什么不买它于是他把你请到了呃他们的 office 或者是线上给你一笔报酬然后呢他们去问你说哎你为什么买这个为什么不买那个你是怎么决定的你是怎么想的那这个模式其实几百年前就有了疫情前呢基本上都是线下的主持的形式请注意啊这个访谈它其实是多对一它不是一对一因为呢主持人他要负责提问那主持人所代表的那个业务方他一般都会在这个单向进的后面单向进的后面他还有一堆的 observer 因为他们会观察这个受访人在说什么然后表情是什么然后去增加一些追问那疫情来了之后再加上 AI 来了之后大家不得不把这个访谈切换回了线上所以这就有了一个线上访谈的机会那我们本质上我们这家公司就是把线下访谈的整套的能力呃尝试去搬到线上那目前呃 TLD 啊我们可能只做到了线下场景的可能一半的效果但是呢呃这个整个行业都在往这个方向去努力我们待会会提到有很多的难点那么在这个行业里面呃跟这个呃大家可能想象的很不一样的地方是即便我们已经用了呃 AI 来。
较高的，这成本主要是在受访者，因为受访者你要给他很多钱，他才愿意去给你这个老老实实地分享一个小时，甚至两个小时。
所以对于我们这个行业来讲，我们最关键的不是用AI进一步地降低AI访谈员的成本，
而是利用这个AI来尽可能地达到一个高效的人类访谈员。
所以我们优化的最终的指标叫做insight per minute，因为站在客户的视角上，
他要用尽量少的钱买到尽量多的insight，才能drive他的business，他才能去访谈更多的轮数等等等等。
所以这个是我们的优化的指标。
所以大家待会儿可以看到，我们用模型的时候，很多时候我们是尽可能地用最好最贵的模型，达到最好的效果。
我们其实没有那么care模型的成本，因为模型相对就是AI访谈员相比于人类访谈员，其实已经省了很多了，
那里面不需要再省。对吧？
好，那么接下来看哈，就是呃，我们用的技术栈其实跟那个AI客服的系统基本上是很类似的，大家都知道什么VA、VAD、STT、LLM、TTS的整条管线。
然后你在Agora啊、什么LiveKit、Pipekat上都大同小异，然后呢，1.3秒之内要完成那个下一轮的time to first spoken word，对吧？
然后呢，需要能，比如说你做得好一点，全窗工啊，做得差一点，你就全随时打断等等，这些基本上呃，技术上我觉得呃，没有太大的区别。
那区别在哪呢？
是在我们的模型需要看见人，需要看见能in in terms of two ways，一个呢是我们的是一个视频访谈，
所以需要模型能看到这个人在呃，镜头面前，他到底是，在开小差呢，玩手机呢，还是在认真地回答，然后他高兴了，然后他思考了，对吧？
他不耐烦了等等等等。
另外呢，就是说我们很多时候是需要这个受访者去共享他的屏幕的，呃，然后我们的AI还要去一边看着他的脸，
一边看着他分享的屏幕，然后呢，去追问一些问题，就比如说，
哎，你刚才做了这个操作，能不能跟我解释一下，这是为什么？
然后还要继续追问。
所以这个对呃，context window对于这个实时的效果是要求很高的。
另外一个要求呢，是刚才我提到这是一个多对一的访谈，所以我们还需要去允许有observer，就是不是提问，
但是坐在边上偷偷看着的那些observer，他要能继续地呃，向这个AI，比如说塞个小纸条说，
哎，刚才那个人回答这个问题的时候，我觉得非常有意思，你能不能再问一个问题，呃，这个呃，挖得更深入一点，
或者，哎，刚才有一个点我可能没有听清，能不能请这位受访者再解释一下。
所以这个AI它不仅要实时地思考，不仅要实时地提问，它还要实时地听到背后这个这个这个researcher啊，
或者是业务方提过来的诉求。
好，所以这里面有比较多的差异化的能力，呃，当我们仔细研究之后发现跟AI客服还是不太一样的，呃，我我这里就不细讲了，呃，大家大大概能想象。
好，呃，那我们走过很多弯路哈，第一条弯路呢，就是大家所有人的脑子里第一想法就是，好，那我用大小模型配合不就行了吗？
那个呃，包括那个呃，GPT live，包括那个thinking machine的那个interactive model，
不都是大小模型配合吗？
听上去super works but in reality it doesn't optimize for our like long term goal for the insight per minute。为什么呢？
是因为那个大模型它的思考，为什么它大，就是就是它太慢了。
所以呢，就是说大模型思考出来说，我下一个问题应该问什么，是不是应该跳过，是不是应该结束的时候，小模型早就在聊下一个话题了。
然后很多时候大模型会被小模型带偏，你不管怎么调，这东西我们就是调不好。
如果有人能帮我们调好的话，我们愿意出一十万美金吧，不说一百万美金，十万美金帮我们调一调，
但是我们目前为止没有特别好的解法。
嗯，好，然后呢，第二个呢，就是很所有人都能想象，对吧，端到端的模型，对吧，特别牛逼，
现在各种开源的、闭源的项目都很牛逼，但是，在这个场景下，他不work。为什么呢？
他没有办法做屏幕共享，没有办法做各个这个复杂的多模态的音频的输入，对吧，呃，这个文字的输入，然后呢，那个复杂的指令遵循你也做不到。
所以就是说实时模型的thinking的能力，它确实比较差，所以就做不到。
那怎么办呢？
大家肯定听过Jeff，大家肯定听过呃，那个decisions API，对吧，这个东西是我们最后发现work的方式，
就是说把判断这件事情和下一步应该要做什么的actions，以及是具体怎么回的这个response，
这三个东西拆开来，拆成三个，就是三大类的子agent，每一大类的子agent都给一堆的最好的模型，最快的模型，
然后让它去本质上这东西是集连的。
但为什么集连效果可能比前面的反而更好呢？
因为它是集连，所以它不太容易串信息，其次是你前面这两个能够做得很快很快很快，你可以做很多很多的优化来让它变得很快很快很快。
其中有一个最傻最笨的办法，是我们可以给大家share的，就是同一个模型，你完全一样的那个输入去call它，
它的那个那个latency是不一样的。
我们因为成本不受限制，所以我可以同一个模型我就call五次，我就看谁最快，
对吧，我甚至可以call多家的同一个API，我就call五次，每一家我都call五次，我call我看谁最快。
就类似于这种方式，我们可以去解决很多很多的，比如说模型突然抽风了，它的那个输出的那个JSON格式不对了，就导致后面的很多东西不不好计算啊，
或者是速度慢啦等等等等，就这里面有好多问题，你都是暴力可以解决这个问题。
但下一步还有，就是这个访谈的场景下，什么叫做有效的insight？
我们跟很多的优秀的researcher、academia、researchers，
特别是social science，还有像尼尔森的这些优秀的user researcher们讨论过，
人人类对于好的insight的定义是很不一样的。
所以我们怎么样对我们的这个AI访谈员问出来的这个有效的insight，这东西是比较难定义到底好不好的。
就算你问同一个，就是你把同一个问题问两个不同的user researchers，他们对于这个好的定义都不一样。
所以我们在我们在呃，就是去定benchmark的时候，就很难呢，我们工程方面就很难去做到说，哎，我这次prompt调了一下，
那边harness调了一下，这个模型优化一下，或者那个场景优化一下，它就是能让这个业务真的变得更好吗？
很多时候是我们觉得更好，但是客户不一定觉得更好。
有的时候客户觉得好了，但我们觉得，哎，好像不太对。
所以就是我们现在怎么办呢？
我们可我做了个很笨的办法，就是我们把历史以来，要么是客户觉得不好，要么是我们自己觉得不好的所有场景，全部把它抓下来。
那个场景细到什么程度？
就是一个30分钟的访谈，其中在第15分钟、20秒的时候，人类回了一句话，然后AI问了那个问题，
然后那个问题客户觉得你问的好像不太对。
好，我们把所有这种场景全部抓下来，历史以来我们可能积累了几千个这样的案例，然后我们把这样的样例做成我们的benchmark，
诚然每一次的优化就是就是就像打地鼠一样，你这里优化，对吧，这个东西好了，那个东西就下去了。
但是呢，整体来说，我们再给它一个大概的weight，然后呢，再让它测很多次，所以综合来看，
能够得到一个相对来讲就是大家能align说，啊，这样调一下好像是更好的。
那我们后来呢，演进到了所谓的半自动的RSI，因为你看啊，
一个好的reward，一个好的benchmark，看上去有了，然后呢，呃，一个能够自动去找问题的能力，好像也有了。
所以呢，它就能自己转起来，但这东西是一个很危险的方式，因为它很容易去呃，优化到一个局部的最优，
然后那个局部最优可能是一个很奇怪的一种方式。
但是这里面有一个我们能够呃，
这个leverage的一个好的优势是什么呢？
我们的对话虽然发生在实时，也就是说模型在此时此刻的1.3秒之内，你就得要想出来到底要问什么问题，还是要结束这个对话。
但是整个访谈结束之后，比如说30分钟、1个小时的访谈结束之后，
我们能把整个访谈的所有的音频和文字全都塞给一个更大的模型，你直接扔给Claude Code，你让它慢慢分析，它总是能分析出来，啊，
刚才那个问题提的好像不是很对，啊，这个好像可以变得更优化。
所以这里面总是有一些能做得更好的地方，靠我们在离线的用更大的模型去分析它的优势。
然后用离线的分析，再去改那个，就是改那个实时的那个场景下的那个harness，然后然然后再再再再做这一套，
这一套那个半自动的RSI效果就会好一点。
OK，那我们有一些比较重要的learnings是什么呢？
第一个是system prompt，这个system prompt你加的越多，
而且我发现我的unfortunately我有几个工程师英语不是特别好，所以他们用中文写的prompt，
然后用中文写prompt的时候，有一个巨大的问题是，你你写一个8000字的prompt，
它很多时候它中间有一些指令是相互冲突的，然后呢，模型在尤其是一个相对小的模型，在这种指令冲突的时候，
它就没它就不知道什么是什么是对的，然后它就不仅是latency变大了，而且它很多时候会有很多mal behavior。
所以我们最后把prompt本身砍到大概1/3的时候，
呃，速度变快，效果还变得更好。
然后呢，这个这个呃，反正这里都列了，刚才刚才前一位讲到一半被cut off了，我有点害怕，我得赶紧。
好，然后呃，那个呃，我们这里有一个很坚定的认知哈，我既然呃容了少少的钱去做一个application layer，
我就希望我跟我的团队，我们就老老实实的去做这个呃，上面的application，不要说，
哎，这个这个harness到头了，我们就自己去post train一个模型，post train模型多牛逼呢，我们磨硬一体，
不，我们坚持不做这件事情。
我坚定的相信harness本身能有好大好大的发挥空间，因为你想我有那么多的优秀的模型，实时的模型，那么多优秀的供应商，
能给我提供服务，我老我我我高高我我现在用他们用得很高兴，我不觉得我不觉得在接下来一年之内我需要自己去fine tune，
或者就是呃，post train任何的模型，因为这里面有大量的空间，我是能看到的。
不过话虽如此。
是未来有没有一些场景，我们确实观察到了一些场景，你是不用post train，你好像不行，好像没办法改变这个模型的性格，
这个我们可能呃，等以后有了更多的insights之后再给大家分享。
但不管怎么说，就是呃，呃，那个呃，呃，
我我觉得post training不是不是那个post training看上去很爽，不是一个不是一个好的解法。
OK，然后呃，快快结束了，就是在北美做创业呢，我觉得大家都这个能想象，就是我们做技术肯定不不差的，但是呢，呃，
作为一家北美的B2B SaaS的company，技术反而在里面我觉得是一个很小的很小的部分，因为最差情况下，我给客户我人工仿现象，
我完全可以，我完全可以，因为说实话，我现在堆了这么多模型，呃，我去菲律宾找一个英语巨好的人类访谈员，其实每笔模型贵多少，
时间到了，好，谢谢大家，正好是最后一页。
好，感谢老师，呃，我们大家，我们稍微休息一下，因为就是刚才讲了挺久的了，然后休息到35的时候，我们准时开始，大家可以稍微活动一下。

## English

Next, please welcome Yongchao Dong from Cookie Labs, who will speak on “Agentic Harness: Real-Time Audio and Video AI Interviews.”
Okay.
Hi, everyone. I’m Devon. My Chinese name is Dong Yongchao—the “chao” is the same character as in “superhero.” Here’s a fun fact to help you remember me: Yongchao abbreviates to YC, and my friends have called me YC since I was little. Then I moved to the US in 2013 and to the Bay Area at the end of 2015, and I thought, “Oh no—how can I go around calling myself YC when that’s Y Combinator?” So around 2015 or 2016, I adopted the English name Devon. Please call me Devon now. I don’t dare call myself YC anymore.

A little about us: I followed a fairly typical path—undergraduate studies in China, then graduate school in the US. I joined Instagram quite early, when it had around a hundred employees. Later I worked at Tencent in Shenzhen and TikTok in Singapore before starting my own company. For the first seven years of my ten-year career, I worked on consumer products across product, operations, growth, and monetization. For the past three years, I’ve worked on B2B marketing.

Our CTO is also a veteran of Meta and Airbnb, and spent three years building voice agents at his own startup. Our CRO came from Nielsen and has many years of experience. We’re a US company that has raised about $7.3 million. We’re headquartered in San Francisco and have a small office in Singapore.

What we do is a very old business: user interviews. Say a consumer brand wants to know why you bought its product—or why you didn’t. It invites you to its office or meets you online, pays you for your time, and asks how you made your decision and what you were thinking. This has been around for centuries. Before the pandemic, these were mostly moderated in-person sessions.

And importantly, an interview is often many-to-one, not one-to-one. The moderator asks the questions, while people from the business sit behind a one-way mirror, observing what the participant says and how they react, and suggesting follow-up questions.

Then the pandemic—and later AI—pushed interviews online, creating an opportunity. Our company is essentially trying to bring the full in-person interview experience online. The short version is that we’ve probably achieved only about half the effectiveness of an in-person session so far, but the whole industry is working toward that goal. I’ll get into the many challenges shortly.

One thing that may surprise you about this industry is that, even though we’re already using AI to…
The cost is quite high, mainly because of the participants. You have to pay them well to get them to sit down and share their honest thoughts for an hour, or even two.
So in our industry, the priority isn’t to use AI to further reduce the cost of AI interviewers.
It’s to use AI to get as close as possible to the effectiveness of a skilled human interviewer.
So the metric we’re ultimately optimizing for is “insights per minute,” because from the client’s perspective,
They want to get as many insights as possible for as little money as possible, so they can make better business decisions and run more rounds of interviews.
So that’s the metric we’re optimizing for.
So as you’ll see in a moment, we often use the best, most expensive models we can to get the best results.
We’re not that concerned about model costs, because using AI interviewers instead of human interviewers already saves us a lot of money.
There’s no need to cut costs any further there, right?
Okay, next, let’s look at the tech stack. It’s very similar to an AI customer service system: the full pipeline of voice activity detection, speech-to-text, an LLM, and text-to-speech.
Whether you build it on Agora, LiveKit, or Pipecat, it’s more or less the same. You need to get the first spoken word of the next response out within 1.3 seconds, right?
And it needs to support things like turn-taking—if you do it well—and interruptions at any time. Technically, I don’t think there’s much difference between these systems.
So where’s the difference?
It’s that our model needs to see the person in two ways. First, this is a video interview.
So the model needs to see whether the person on camera is distracted, playing with their phone, or answering thoughtfully—and whether they’re happy or thinking something over, right?
Whether they’re getting impatient, and so on.
Also, we often need the interviewee to share their screen, and our AI needs to watch their face at the same time.
While also watching the screen they’re sharing, so it can ask follow-up questions. For example,
Hey, you just did that—could you walk me through why?
And then it needs to keep asking follow-up questions.
So this places heavy demands on the context window for real-time performance.
Another requirement is that, as I mentioned, this is a many-to-one interview, so we also need to allow observers—people who aren’t asking questions—
But those observers watching quietly from the sidelines need to be able to pass the AI a little note, so to speak, saying,
That person’s answer just now was really interesting. Could you ask a follow-up question and dig a little deeper?
Or, “I might have missed something they said just now. Could you ask the interviewee to explain it again?”
So the AI not only has to think and ask questions in real time; it also has to listen to the researcher behind the scenes in real time.
Or requests coming from the business team.
So this requires quite a few specialized capabilities. When we looked into it closely, we found it’s quite different from AI customer service. I won’t go into the details here, but you can probably imagine why.
Okay, so we went down quite a few wrong paths. The first was what everyone thought of right away: “Why not just use a large model together with a smaller one?”
You know, things like GPT Live and Thinking Machines’ interactive model.
Aren’t they all using large and small models together?
It sounds like it would work really well, but in reality it doesn’t optimize for our long-term goal of maximizing insights per minute. Why is that?
Because the large model takes too long to think. That’s the problem: it’s too slow.
So by the time the large model has figured out what question to ask next, whether to skip ahead, or whether to wrap up, the smaller model has already moved on to the next topic.
And a lot of the time, the smaller model leads the larger one astray. No matter how we tuned it, we just couldn’t get it to work reliably.
If someone can help us get it working, we’d pay $100,000. I won’t say a million dollars, but we’d pay $100,000 to help us tune it.
But so far, we haven’t found a particularly good solution.
Okay, so the second approach is one everyone can imagine: an end-to-end model. It sounds incredibly powerful, right?
There are some incredibly impressive open-source and closed-source projects out there right now, but they don’t work for this use case. Why not?
It can’t handle screen sharing or complex multimodal inputs like audio and text. And it can’t reliably follow complex instructions, either.
So the real-time model just isn’t very good at reasoning, and that’s why it can’t do it.
So what do we do?
You’ve probably all heard of Jeff, and you’ve probably heard of the Decisions API, right? That’s the approach we eventually found that works.
Basically, we separate the decision-making—what action to take next—from the response—what exactly to say.
We split those three things into three main categories of sub-agents, each with a range of the best and fastest models.
Then we let them work together—essentially, they’re connected in a pipeline.
But why might this pipeline actually work better than the earlier approach?
Because they’re chained together, information is less likely to get mixed up. And you can make the first two stages extremely fast through a lot of optimization.
One of the simplest tricks we can share is to call the same model with exactly the same input.
You’ll get different latency each time.
Since cost isn’t a constraint for us, I can call the same model five times and just use whichever response comes back first.
Right? I could even call the same API through multiple providers—five times per provider—and use whichever response comes back fastest.
With an approach like this, we can handle a lot of issues. For example, if a model suddenly glitches and outputs malformed JSON, that can make it hard for downstream stages to process the result.
Or it might just be slow. There are all sorts of problems like that, and you can solve many of them by brute force.
But the next question is: in an interview setting, what counts as a useful insight?
We’ve spoken with many excellent researchers, including academics.
We’ve discussed this with excellent researchers, especially in the social sciences, as well as user researchers at companies like Nielsen.
People have very different ideas about what makes a good insight.
So it’s hard to define what counts as a good, useful insight from our AI interviewer.
Even if you ask two different user researchers the exact same question, they’ll have different ideas about what makes an insight good.
So when we’re setting benchmarks, it’s hard from an engineering perspective to say, “Okay, I tweaked the prompt this time…”
“…tweaked the harness, improved the model, or optimized that scenario—but does any of that actually make the business better?”
A lot of the time, we think it’s better, but the customer doesn’t necessarily agree.
Sometimes the customer thinks it’s better, but we feel like something’s not quite right.
So what do we do now?
We’ve taken a pretty simple, brute-force approach: we’ve collected every past case where either the customer or we ourselves felt the result wasn’t good enough.
How granular are those scenarios?
Take a 30-minute interview: at 15 minutes and 20 seconds, the participant gave an answer, and then the AI asked a follow-up question.
And the customer felt the AI’s question wasn’t quite right.
So we collected every case like that. Over time, we’ve built up thousands of them, and we’ve turned those examples into our benchmark.
Every optimization is like a game of whack-a-mole: you fix one thing, and something else gets worse.
But overall, we assign each case a rough weight and run the tests many times, so when you look at the results as a whole…
We can reach a rough consensus that, yes, this adjustment seems to make things better.
Later, we moved toward what we call semi-automated RSI, because, you see…
We seemed to have a good reward function and a good benchmark, as well as a way to automatically identify problems.
So the system can run on its own. But that’s risky, because it can easily optimize its way into a local optimum.
And that local optimum might take a very strange form.
But there’s one thing here that we can, uh…
So what’s the key advantage we can leverage here?
Even though the conversation is happening in real time, the model has just 1.3 seconds to decide what question to ask next—or whether to end the conversation.
But once the interview is over—say, after 30 minutes or an hour—
We can feed all the audio and text from the interview into a larger model—just hand it to Claude Code and let it take its time analyzing everything. It’ll eventually figure out…
That question I asked earlier wasn’t quite right. I think it could be improved.
So there’s always room for improvement, and we can take advantage of a larger model to analyze the interview offline.
Then we can use that offline analysis to refine the harness for the real-time setting, and run the whole process again.
That should make the whole semi-automated RSI process work a bit better.
Okay, so what are some of the key things we’ve learned?
First is the system prompt. The more you add to it,
And unfortunately, I’ve found that a few of my engineers aren’t particularly fluent in English, so they write their prompts in Chinese.
And there’s a huge problem with writing prompts in Chinese: if you write an 8,000-character prompt,
Often, some of the instructions in it conflict with each other. And when that happens, the model—especially a relatively small one—
It can’t tell which instruction to follow. That not only increases latency, but often leads to all kinds of undesirable behavior.
So when we eventually cut the prompt down to about a third of its original length,
Uh, it got faster, and the results actually improved.
And, uh, anyway, it’s all listed here. The previous speaker got cut off halfway through, so I’m a little nervous—I’d better hurry.
Okay, so we have a very firm belief here: since I’ve put a bit of money into building something at the application layer,
I want my team and me to focus on building the application layer, rather than...
“Oh, we’ve taken this harness as far as it can go. Let’s post-train a model ourselves—post-training is so powerful, and we’ll integrate the model with the hardware.”
No, we’re committed to not doing that.
I firmly believe there’s enormous room to improve the harness. Just think: we have access to so many excellent models, including real-time models, from so many great providers.
They can provide everything I need, and I’m very happy using them. I don’t think I’ll need to fine-tune a model myself in the next year.
Or post-train any model, for that matter, because I can see there’s still so much room to improve the harness.
But that being said 就
Could there be scenarios down the road where we’d need to post-train? We have seen some cases where, without it, you just can’t seem to change a model’s behavior.
We can share more about that once we’ve gained further insights.
But anyway...
I think post-training may look appealing, but it’s not a good solution.
Okay, I’m almost done. I think you can all imagine what it’s like building a startup in North America: we’re certainly strong on the technical side, but...
As a B2B SaaS company in North America, I think technology is actually a very small part of the business. Worst case, I can deliver the service manually for the customer.
I absolutely could. To be honest, with all the models I’m using now, how much more would it really cost per interview to hire someone in the Philippines with excellent English to conduct it?
That’s my time. Thank you, everyone—and that was the last slide.
Thank you to our speaker. Let’s take a short break—we’ve been going for quite a while. We’ll start again promptly at 35 past the hour, so please feel free to get up and stretch.

## 原文 Original

接下来我们有请 Cookie Labs 的董永超老师分享的内容是 Agentic Harness 实时音视频 AI 实时音视频 AI 访谈，有请。
好。
呃大家好我叫 Devon 然后我的中文名叫董永超有没有的有超人的超呃然后有个 fun fact 让大家记让大家记住我就是永超的英文简写是 YC 然后我在很小很小的时候大家就叫我 YC 了呃我的朋友然后呢你也能知你也能想象我 13 年去了美国然后 15 年底搬去了湾区之后我在想卧槽我这名字怎么犯了大忌 why combinator 的名字我也敢乱叫所以我后来 15 年啊 11516 年的时候我就加了个新的英文名我叫 Devon 所以现在请大家叫我 Devon 我不敢叫自己叫 YC 了好然后那个呃给大家介绍一下我们就是呃呃我我自己就是非常经典的这个就是国内读了本科然后去美国读了研究生然后很早的时候就加入了 Instagram 大大概当时也就 100 号人然后后来我去了腾讯深圳去了 TikTok 新加坡然后后来我就自己出来创业了我整我的 10 年的职业生涯正好前面 7 年是在做 C 端的产品负责过产品啊呃运营啊增长啊商业化啊呃后来 3 年做过 to be 的营销相关的工作那呃我们公司现在我们的 CTO 也是一位老 Meta 老 Airbnb 然后也创业过 3 年做 voice agent 然后我们的 CRO 久问从尼尔森出来干了很多年然后我们在呃我们是一家美国公司然后我们在美国融了大概呃 7.3 个 million 然后总部在新加坡然后在呃在呃 sorry 我们总部在那个旧金山然后新加坡我们也放了一个小 office 呃那我们做的是一个很古老的生意呃叫用户访谈用户访谈啥意思呢就比如说有一个消费品他想知道你为什么买它为什么不买它于是他把你请到了呃他们的 office 或者是线上给你一笔报酬然后呢他们去问你说哎你为什么买这个为什么不买那个你是怎么决定的你是怎么想的那这个模式其实几百年前就有了疫情前呢基本上都是线下的主持的形式请注意啊这个访谈它其实是多对一它不是一对一因为呢主持人他要负责提问那主持人所代表的那个业务方他一般都会在这个单向进的后面单向进的后面他还有一堆的 observer 因为他们会观察这个受访人在说什么然后表情是什么然后去增加一些追问那疫情来了之后再加上 AI 来了之后大家不得不把这个访谈切换回了线上所以这就有了一个线上访谈的机会那我们本质上我们这家公司就是把线下访谈的整套的能力呃尝试去搬到线上那目前呃 TLD 啊我们可能只做到了线下场景的可能一半的效果但是呢呃这个整个行业都在往这个方向去努力我们待会会提到有很多的难点那么在这个行业里面呃跟这个呃大家可能想象的很不一样的地方是即便我们已经用了呃 AI 来。
较高的，这成本主要是在受访者，因为受访者你要给他很多钱，他才愿意去给你这个老老实实地分享一个小时，甚至两个小时。
所以对于我们这个行业来讲，我们最关键的不是用AI进一步地降低AI访谈员的成本，
而是利用这个AI来尽可能地达到一个高效的人类访谈员。
所以我们优化的最终的指标叫做insight per minute，因为站在客户的视角上，
他要用尽量少的钱买到尽量多的insight，才能drive他的business，他才能去访谈更多的轮数等等等等。
所以这个是我们的优化的指标。
所以大家待会儿可以看到，我们用模型的时候，很多时候我们是尽可能地用最好最贵的模型，达到最好的效果。
我们其实没有那么care模型的成本，因为模型相对就是AI访谈员相比于人类访谈员，其实已经省了很多了，
那里面不需要再省。对吧？
好，那么接下来看哈，就是呃，我们用的技术栈其实跟那个AI客服的系统基本上是很类似的，大家都知道什么VA、VAD、STT、LLM、TTS的整条管线。
然后你在Agora啊、什么LiveKit、Pipekat上都大同小异，然后呢，1.3秒之内要完成那个下一轮的time to first spoken word，对吧？
然后呢，需要能，比如说你做得好一点，全窗工啊，做得差一点，你就全随时打断等等，这些基本上呃，技术上我觉得呃，没有太大的区别。
那区别在哪呢？
是在我们的模型需要看见人，需要看见能in in terms of two ways，一个呢是我们的是一个视频访谈，
所以需要模型能看到这个人在呃，镜头面前，他到底是，在开小差呢，玩手机呢，还是在认真地回答，然后他高兴了，然后他思考了，对吧？
他不耐烦了等等等等。
另外呢，就是说我们很多时候是需要这个受访者去共享他的屏幕的，呃，然后我们的AI还要去一边看着他的脸，
一边看着他分享的屏幕，然后呢，去追问一些问题，就比如说，
哎，你刚才做了这个操作，能不能跟我解释一下，这是为什么？
然后还要继续追问。
所以这个对呃，context window对于这个实时的效果是要求很高的。
另外一个要求呢，是刚才我提到这是一个多对一的访谈，所以我们还需要去允许有observer，就是不是提问，
但是坐在边上偷偷看着的那些observer，他要能继续地呃，向这个AI，比如说塞个小纸条说，
哎，刚才那个人回答这个问题的时候，我觉得非常有意思，你能不能再问一个问题，呃，这个呃，挖得更深入一点，
或者，哎，刚才有一个点我可能没有听清，能不能请这位受访者再解释一下。
所以这个AI它不仅要实时地思考，不仅要实时地提问，它还要实时地听到背后这个这个这个researcher啊，
或者是业务方提过来的诉求。
好，所以这里面有比较多的差异化的能力，呃，当我们仔细研究之后发现跟AI客服还是不太一样的，呃，我我这里就不细讲了，呃，大家大大概能想象。
好，呃，那我们走过很多弯路哈，第一条弯路呢，就是大家所有人的脑子里第一想法就是，好，那我用大小模型配合不就行了吗？
那个呃，包括那个呃，GPT live，包括那个thinking machine的那个interactive model，
不都是大小模型配合吗？
听上去super works but in reality it doesn't optimize for our like long term goal for the insight per minute。为什么呢？
是因为那个大模型它的思考，为什么它大，就是就是它太慢了。
所以呢，就是说大模型思考出来说，我下一个问题应该问什么，是不是应该跳过，是不是应该结束的时候，小模型早就在聊下一个话题了。
然后很多时候大模型会被小模型带偏，你不管怎么调，这东西我们就是调不好。
如果有人能帮我们调好的话，我们愿意出一十万美金吧，不说一百万美金，十万美金帮我们调一调，
但是我们目前为止没有特别好的解法。
嗯，好，然后呢，第二个呢，就是很所有人都能想象，对吧，端到端的模型，对吧，特别牛逼，
现在各种开源的、闭源的项目都很牛逼，但是，在这个场景下，他不work。为什么呢？
他没有办法做屏幕共享，没有办法做各个这个复杂的多模态的音频的输入，对吧，呃，这个文字的输入，然后呢，那个复杂的指令遵循你也做不到。
所以就是说实时模型的thinking的能力，它确实比较差，所以就做不到。
那怎么办呢？
大家肯定听过Jeff，大家肯定听过呃，那个decisions API，对吧，这个东西是我们最后发现work的方式，
就是说把判断这件事情和下一步应该要做什么的actions，以及是具体怎么回的这个response，
这三个东西拆开来，拆成三个，就是三大类的子agent，每一大类的子agent都给一堆的最好的模型，最快的模型，
然后让它去本质上这东西是集连的。
但为什么集连效果可能比前面的反而更好呢？
因为它是集连，所以它不太容易串信息，其次是你前面这两个能够做得很快很快很快，你可以做很多很多的优化来让它变得很快很快很快。
其中有一个最傻最笨的办法，是我们可以给大家share的，就是同一个模型，你完全一样的那个输入去call它，
它的那个那个latency是不一样的。
我们因为成本不受限制，所以我可以同一个模型我就call五次，我就看谁最快，
对吧，我甚至可以call多家的同一个API，我就call五次，每一家我都call五次，我call我看谁最快。
就类似于这种方式，我们可以去解决很多很多的，比如说模型突然抽风了，它的那个输出的那个JSON格式不对了，就导致后面的很多东西不不好计算啊，
或者是速度慢啦等等等等，就这里面有好多问题，你都是暴力可以解决这个问题。
但下一步还有，就是这个访谈的场景下，什么叫做有效的insight？
我们跟很多的优秀的researcher、academia、researchers，
特别是social science，还有像尼尔森的这些优秀的user researcher们讨论过，
人人类对于好的insight的定义是很不一样的。
所以我们怎么样对我们的这个AI访谈员问出来的这个有效的insight，这东西是比较难定义到底好不好的。
就算你问同一个，就是你把同一个问题问两个不同的user researchers，他们对于这个好的定义都不一样。
所以我们在我们在呃，就是去定benchmark的时候，就很难呢，我们工程方面就很难去做到说，哎，我这次prompt调了一下，
那边harness调了一下，这个模型优化一下，或者那个场景优化一下，它就是能让这个业务真的变得更好吗？
很多时候是我们觉得更好，但是客户不一定觉得更好。
有的时候客户觉得好了，但我们觉得，哎，好像不太对。
所以就是我们现在怎么办呢？
我们可我做了个很笨的办法，就是我们把历史以来，要么是客户觉得不好，要么是我们自己觉得不好的所有场景，全部把它抓下来。
那个场景细到什么程度？
就是一个30分钟的访谈，其中在第15分钟、20秒的时候，人类回了一句话，然后AI问了那个问题，
然后那个问题客户觉得你问的好像不太对。
好，我们把所有这种场景全部抓下来，历史以来我们可能积累了几千个这样的案例，然后我们把这样的样例做成我们的benchmark，
诚然每一次的优化就是就是就像打地鼠一样，你这里优化，对吧，这个东西好了，那个东西就下去了。
但是呢，整体来说，我们再给它一个大概的weight，然后呢，再让它测很多次，所以综合来看，
能够得到一个相对来讲就是大家能align说，啊，这样调一下好像是更好的。
那我们后来呢，演进到了所谓的半自动的RSI，因为你看啊，
一个好的reward，一个好的benchmark，看上去有了，然后呢，呃，一个能够自动去找问题的能力，好像也有了。
所以呢，它就能自己转起来，但这东西是一个很危险的方式，因为它很容易去呃，优化到一个局部的最优，
然后那个局部最优可能是一个很奇怪的一种方式。
但是这里面有一个我们能够呃，
这个leverage的一个好的优势是什么呢？
我们的对话虽然发生在实时，也就是说模型在此时此刻的1.3秒之内，你就得要想出来到底要问什么问题，还是要结束这个对话。
但是整个访谈结束之后，比如说30分钟、1个小时的访谈结束之后，
我们能把整个访谈的所有的音频和文字全都塞给一个更大的模型，你直接扔给Claude Code，你让它慢慢分析，它总是能分析出来，啊，
刚才那个问题提的好像不是很对，啊，这个好像可以变得更优化。
所以这里面总是有一些能做得更好的地方，靠我们在离线的用更大的模型去分析它的优势。
然后用离线的分析，再去改那个，就是改那个实时的那个场景下的那个harness，然后然然后再再再再做这一套，
这一套那个半自动的RSI效果就会好一点。
OK，那我们有一些比较重要的learnings是什么呢？
第一个是system prompt，这个system prompt你加的越多，
而且我发现我的unfortunately我有几个工程师英语不是特别好，所以他们用中文写的prompt，
然后用中文写prompt的时候，有一个巨大的问题是，你你写一个8000字的prompt，
它很多时候它中间有一些指令是相互冲突的，然后呢，模型在尤其是一个相对小的模型，在这种指令冲突的时候，
它就没它就不知道什么是什么是对的，然后它就不仅是latency变大了，而且它很多时候会有很多mal behavior。
所以我们最后把prompt本身砍到大概1/3的时候，
呃，速度变快，效果还变得更好。
然后呢，这个这个呃，反正这里都列了，刚才刚才前一位讲到一半被cut off了，我有点害怕，我得赶紧。
好，然后呃，那个呃，我们这里有一个很坚定的认知哈，我既然呃容了少少的钱去做一个application layer，
我就希望我跟我的团队，我们就老老实实的去做这个呃，上面的application，不要说，
哎，这个这个harness到头了，我们就自己去post train一个模型，post train模型多牛逼呢，我们磨硬一体，
不，我们坚持不做这件事情。
我坚定的相信harness本身能有好大好大的发挥空间，因为你想我有那么多的优秀的模型，实时的模型，那么多优秀的供应商，
能给我提供服务，我老我我我高高我我现在用他们用得很高兴，我不觉得我不觉得在接下来一年之内我需要自己去fine tune，
或者就是呃，post train任何的模型，因为这里面有大量的空间，我是能看到的。
But that being said 就
是未来有没有一些场景，我们确实观察到了一些场景，你是不用post train，你好像不行，好像没办法改变这个模型的性格，
这个我们可能呃，等以后有了更多的insights之后再给大家分享。
但不管怎么说，就是呃，呃，那个呃，呃，
我我觉得post training不是不是那个post training看上去很爽，不是一个不是一个好的解法。
OK，然后呃，快快结束了，就是在北美做创业呢，我觉得大家都这个能想象，就是我们做技术肯定不不差的，但是呢，呃，
作为一家北美的B2B SaaS的company，技术反而在里面我觉得是一个很小的很小的部分，因为最差情况下，我给客户我人工仿现象，
我完全可以，我完全可以，因为说实话，我现在堆了这么多模型，呃，我去菲律宾找一个英语巨好的人类访谈员，其实每笔模型贵多少，
时间到了，好，谢谢大家，正好是最后一页。
好，感谢老师，呃，我们大家，我们稍微休息一下，因为就是刚才讲了挺久的了，然后休息到35的时候，我们准时开始，大家可以稍微活动一下。
