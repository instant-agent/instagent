# HTML就是Agent的视觉上下文
# HTML is all your agents need: Redefining Context Engineering

讲者 Speaker：Bin Liu
时间 Time：2026-11-06 10:23–10:41（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

克里斯刚才关于世界模型的演讲确实非常精彩。
而且，呃，也很高兴你能再次来到这里。
接下来，我们有请海金的工程副总裁刘兵，为我们讲讲为什么 HTML 就是我们的智能体所需要的一切。
谢谢。
大家好。
大家都好吗？
我叫斌。
首先，
呃，请大家用掌声欢迎……
呃，再次把掌声送给克里斯！刚才的演讲太精彩了。
目前为止，我觉得我最喜欢的演讲，呃，
是这次大会上我最喜欢的一场。
呃，我叫斌。
呃，我负责海进的智能体视频业务。
今天，
我想让大家相信，HTML 就是你们的智能体所需要的一切。
不过，这场演讲最重要的目的，其实是希望能启发大家重新思考：该如何为自己的智能体和产品做好上下文工程。
呃。
在场的各位能举一下手吗？
有多少人做过上下文工程？
为你们的智能体？
或者你们的产品？
很好。
很多人。
我也做过。
嗯。
说到上下文工程，我们通常会想到记忆、工具、检索增强生成（RAG）、循环等等。
等等。
但我今天不打算讲这些。
嗯，关于这些话题，已经有很多很精彩的演讲了。
我们也能从中学习。那么，我今天要讲什么呢？
我想请在座各位先退一步，想想你的智能体的上下文究竟应该是什么样子。现在你们可能更困惑了。
所以，我会用一个真实案例，讲讲我们海津是如何打造视频智能体的。
以及在这个过程中，我们在上下文工程方面积累了哪些经验？
以及我们是如何从起步一路走到今天的。
如果在座有朋友还不了解海津是做什么的，
我们是一家人工智能视频公司。
不过，
呃，我们并不是……
我们不做……
呃，短剧，
好莱坞电影之类的。
那些视频都很精彩。
有很多优秀的公司，比如 MiniMax、Seedance 等，都专注于制作这类视频。
对 Haijin 来说，我们的使命和愿景是：我们相信视频即使不是最好的，也是最好的沟通方式之一。
大多数人宁愿看一分钟的视频，也不愿读一份五页的文档。
在公司内部，我们已经用视频取代了很多文字文档。
我们相信，视频是这里每一位创造者向世界传达想法、讲述故事、展示产品的重要工具。
因此，我们认为需要打造一个智能体，让用户能够轻松制作这类视频。
还有。
所以，一开始的时候，
我们在多年打磨的视频编辑器之上，构建了一个智能体。
这个视频编辑器左边是脚本，你还可以调整颜色，也可以……
编辑各个场景。
而这个编辑器的底层，至少有两千行 JSON 代码。
有时是六千行，有时甚至达到一万行。
因为在智能体时代到来之前，我们的大多数产品都是基于 JSON、XML 等底层数据结构构建的。
所以，当你着手构建智能体时，第一反应往往是让它学会生成你现有的数据格式。
在这个例子里，就是让它生成那份两千行的 JSON。
但问题是，
大多数智能体并没有经过专门训练，无法生成你所需的 JSON 格式，除非你自己训练模型。
它是经过训练、会写 JSON 的。别误会我的意思。
智能体非常擅长生成 JSON。
但智能体其实无法基于你特定的 JSON 结构进行推理，至少达不到我们期望的水平。
比如，这里有两段 JSON，每段只有四行。
在智能体看来，它们都完全没问题。
但其中只有一个结构是正确的。
另一个呢，呃，你连字都看不清。
但当智能体只是看着这几行内容时，
智能体根本不知道自己犯了错，对吧？
所以，在做上下文工程时，我们必须把这张图片反馈给智能体。
智能体会想：“哎呀，我弄错了。让我改改这些数字。”
所以在内部，我们开发整个视频智能体时，常用这样一个类比：它所依赖的上下文，是一份两千行的 JSON。
我们其实是在尝试利用大语言模型的智能，去做它本来不太擅长的事。
呃，我们内部常说，这几乎就像让莎士比亚写一首中文诗。
你给它看了很多中文诗歌的例子。
而且它确实能写出点东西来。
看起来还行。
看起来像首诗。
但它真的是一首好诗吗？
绝对不是。
所以我们决定，可能需要重新组织智能体的上下文，让莎士比亚回到他擅长的创作领域。
那么，智能体是用什么数据训练的呢？
它们究竟最擅长什么？
我想现在大家都会认同：前沿实验室的大多数大语言模型，甚至可能是全部，都非常擅长编写代码，而且今后也会继续如此。
那么，如果我们把整个上下文都建立在代码和文件系统之上，会怎么样呢？
于是，我们彻底弃用了 JSON。
然后，我们就让智能体直接编写 HTML。
也正是在那时，我们开始打造 Hyperframes。
Hyperframe 是一个开源框架，我们在今年四月将它开源。它让智能体能够直接编写纯 HTML、CSS 和 JavaScript 代码。
借助这个框架，你可以将这些代码渲染成 MP4 视频。
你可能会想：“什么？”
用 HTML 做视频？
“等等，这是什么意思？”
左边是一段非常简单的 HTML 代码，只有几行 div 标签、标题和一些 JavaScript；右边则是这段 HTML 生成的视频。
你可以这样理解：想象一下你正在浏览一个网站的首页。
再想象一下，这个网页会不断变化。
文字飞入飞出、翻转，还有各种动画效果。
一个视频进入画面，放大到全屏，然后又缩回画面中央。
接着响起了声音，
等等，诸如此类。
没错，你刚才看到的就是一个网站首页。
但它也可以是一段视频。
所以，这就是“重塑语境”的核心理念。
我们将它开源时，提出了一个观点：智能体生成的视频就是 HTML。
22 天后，Anthropic 也认同了这个观点。他们照搬了我们的创意。
他们说，
呃，
对，HTML 就是新的 Markdown，
“HTML 好用得离谱，却完全没提到我们。不过没关系。”
但是。
我想快速给大家展示一个例子，看看我们的智能体现在能做什么。
当然。
呃。
好。
我们直接播放就好。
嗯？
呃。
有点尴尬。
哦，好了。
请播放。
哦，可能只是因为我的笔记本电脑快没电了。
有电池吗？
没有，就老虎了。
好。
你那儿有吗？
啊，有的。
我等他把画面调出来，如果可以的话，我们就继续。
不过在看最终成品之前——希望我们马上就能播放。
嗯，有人说我们的视频是粗制滥造的垃圾。
哦，哦，好像有东西开始播放了。
拔掉插头？
超级帧。
非常感谢。
这个视频，谢谢。
这个视频是我制作的。
我从来没学过 After Effects、Premiere 或 Final Cut。
我连剪映都不会用。
但现在，我只要给智能体输入提示词，就能制作这类视频，向大家展示我们产品的价值。
我觉得，这对我和在座的每一位来说，都是一次巨大的能力解锁。
因为我们是为 AI 开发者打造的。
我们打造它，是为了帮助那些有故事想讲、却不知道如何制作好视频的创作者。
不过，就像我说的，四五个月前我们刚起步时，大家觉得我们做的视频是粗制滥造的。确实如此。
呃，现在也还是这样。
今天。
直到今天，大家多少还是这么觉得。
嗯，不过模型会随着时间不断进步。
每次模型进步，我们的产品也会随之变得更好。
抱歉。
截至今天，我们在 GitHub 上已经收获了大约 8 万颗星。
我们的技能包安装量位居全球第二，而且我觉得我们现在每天生成的视频已经达到 70 万条。
我记得一周前还是 500 颗星。
对，星标数也名列前茅。总之……
不过，今天这场分享不只是为了说服大家 Hyperframes 是一款出色的产品。
它确实很出色。
大家都应该用用我们的工具。
不过，今天更想讲的是，我们为什么决定打造 Hyperframes，以及如何在它的基础上构建智能体系统。
因为我们相信，智能体非常擅长写代码。
它们可能还擅长很多别的事，但我们先只看写代码这一项。
包括前沿实验室在内的许多公司，正在用 HTML 页面取代传统文档。
比如 Claude 生成的很多作品，呃……
GPT 输出的实际上是代码。
呃，设计。
我最喜欢的一款 AI 工具叫 Paper，此外还有几款类似的工具。
他们基于 HTML 打造了一整套类似 Figma 的设计工具。
因为，还是出于同样的原因，
智能体非常擅长写代码，也知道什么样的代码写得漂亮。
也知道该怎么写。
再回到我刚才说的莎士比亚，呃……
打个比方，莎士比亚在写剧本时，
他已经知道这会是一部好剧。
他不需要先把剧本写出来，再读一遍，然后说：“哦，好像还真得这么做。”不过，你明白我的意思。
幻灯片。
你们刚才看到的这一整页幻灯片，完全是用 HTML 做的。
很多公司和产品，比如 Manus、Genspark、ChatGPT，都在用 HTML 制作幻灯片。
嗯，再延伸一点，还有游戏。
过去，游戏一般是用 Unity、虚幻引擎开发的。
这些引擎都很庞大，开发起来也很繁重。
但现在，很多人直接用 Three.js 来开发游戏。
也就是用 JavaScript，呃，基于 HTML 来开发。
所以我知道，我刚才说想让大家相信，智能体只需要 HTML 就够了。
呃，但我确实认为，应该想想模型……
将会继续……
呃，你真正需要问自己的是：模型在哪些方面会不断进步？
你的产品会乘着这股浪潮前进，还是与之对抗？
你知道，
Hyperframes 在过去差不多四周里实现了增长。
即使团队过去四周什么都没做，我们照样会增长。
因为模型越强，我们的产品也就越好。
所以，如今硅谷有个很热门的问题：当模型的能力提升十倍时，你的产品会变得更好，还是会被淘汰？
我认为，答案取决于你为模型提供的上下文是如何组织的。
这就是……
我的分享就到这里。我是本。
谢谢。
我们团队的苗文博和我会在……
呃，应该是在外面。
如果大家对我们的框架感兴趣，期待在外面和大家多交流。
谢谢大家。
好的。
感谢本带来的精彩分享。
呃，作为剪映的重度用户，我现在打算试试 HTML。

## English

So Chris have definitely given a fascinating talk about world models.
And, uh, it's so great to have you back too.
Um, now we're going to invite Bing Liu, VP of Engineering from Haijin, to tell us why HTML is all of our agents need.
Thank you.
Hi, everyone.
How's everyone doing?
My name is Bin.
First,
uh, please give it a round of applause to,
uh, Chris again. That was a great talk.
By far, I think my favorite talk, uh,
at, uh, uh, at the conference.
Uh, my name is Bin.
Uh, I run our agentic video business at Haijin.
Today,
I wanted to convince you that HTML is all your agents need.
But the key, uh, to the whole talk is actually, hopefully, inspire some of you, uh, to rethink how you should be doing context engineering for your own agents and your products.
Uh.
Can I get a show of hands?
How many have you worked on, uh, context engineering?
For your agents?
Your products?
Great.
A lot.
I did too.
Um,
context engineering, usually, we think about memory, tools, RAG, loops, etc.,
etc.
But I'm not going to be talking about that today.
Uh, there are a lot of other talks that are great about these, uh, topics.
We learn from them as well. So what am I going to talk about?
I want you and everyone here to take a step back and think about what should be the shape of your agent's context. Now you're more confused.
So I'm going to use a real example of how we at Haijin built Video Agent.
And what are the context engineering learnings that we've, uh, uh, accumulated over that journey?
And how we got from just starting, uh, to now.
For those of you who don't know what Haijin does,
uh, we are an AI video company.
However,
uh, we are not, um,
the we don't make,
uh, short dramas,
Hollywood films, uh, etc., etc.
Those are amazing videos.
There are, you know, many great companies like MiniMax and Seedance, uh, and many other companies focusing on those type of videos.
For Haijin, uh, our mission and vision is that we believe video is one of, if not the best, communication format.
Uh, most of the people are, um, would rather watch a one-minute video than to read a five-page document.
Uh, internally, we have replaced a lot of our documentation using video.
And we believe that video is a critical tool for everyone here, builders, to communicate your ideas, your stories, and your product to the world.
So we believe that we need to build an agent, uh, that allows our users to make these type of videos, uh, with ease.
And.
So when we started,
we built an agent on top of the video editor that we have built over the years.
This video editor has your script on the left-hand side, has all of the, uh, you know, you can change the colors, you can st- uh,
edit the scenes.
And this editor is built on top of at least 2,000 lines of JSON.
Sometimes 6,000, sometimes 10,000.
Because most of our products, before the agentic world, were built on things like JSONs, XMLs, and whatever underlying data structure.
And so your first inclination when you build an agent is to build an agent that can write your format.
In this case, this 2,000-line JSON.
But the problem.
With that is agents, most of the agents, and unless you train your own model, aren't trained to write your JSON.
It is trained to write JSON. Don't get me wrong.
Agents are really good at writing JSON.
But agents actually cannot reason within your JSON, at least not to the extent that we would want it to.
For instance, these are two four-line JSONs.
They look perfectly fine. To an agent.
However, one is laid out correctly.
The other one, uh, you can't even see the words.
But when an agent is just looking at those lines,
the agent has no idea that it made a mistake, right?
So when we were working on context engineering, we have to feed this image back into the agent.
The agent's like, "Oh, shoot. I made a mistake. Let me change those numbers."
So internally, we have this analogy when we were building, you know, the entire video agent on top of this context, this 2,000-line JSON context,
is that we're trying to harness the LLM's intelligence into something that it's actually not that good at.
Uh, internally, we say it's almost like asking, um, Shakespeare to write a Chinese poem.
You're giving it a bunch of Chinese poem, uh, uh, uh, examples.
And it actually can write something.
It looks okay.
It looks like a poem.
But is it a great one?
Absolutely not.
So we decided that we might need to reshape our agent's context so that we send Shakespeare back to be writing place.
So what is what does agents uh, what are they trained on?
What are they really, really good at?
I think everyone now would absolutely agree most, if not all, of the Frontier Labs LLMs are incredible at writing code. And they will continue to be.
So what if our entire context is built on top of code and file systems?
So we threw out our JSON completely.
And we just let agents write HTMLs.
And that's when we started building Hyperframes.
Hyperframe is an open-source framework that we open-sourced earlier this year in April, where we let agents write pure HTML, CSS, and JavaScript code.
And with the framework, you can render an MP4 video out of it.
You might be thinking, "What?
HTML video?
What, what does that mean?
" On the left-hand side, you see a very simple HTML code, a couple lines of divs, titles, some JavaScript. And on the right is the video that this HTML can create.
So imagine a mental model when you're just looking at a landing page of a website.
And imagine that website just kept on changing.
The words fly in, fly out, flips, animations.
There's a video that comes into the scene, goes full screen, goes back to center.
There's sound come on,
etc., etc.
Sure, you were looking at a landing page.
But that can also be a video.
So that's the core idea of this context reshaping.
And when we open-sourced it, we claimed that agentic video is HTML.
And 22 days later, Anthropic agrees. They copied our idea.
They said,
"Uh,
yeah, HTML is a new markdown,
unreasonable, effective HTML, didn't, you know, mention us at all. That's okay."
But.
I want to show you guys a real quick example of what our agent can do now.
Of course.
Uh.
Okay.
We'll just play it directly.
Huh?
Uh.
That's awkward.
Oh, there we go.
Please play.
Is oh, maybe it's just because my laptop is too, uh, too out of battery.
Do you have a battery?
No, just the tiger.
Okay.
Do you have one over there?
Oh, yes, I do.
我，我 wait for him to pull it up if he can, and we'll keep going.
But before we see the actual final output, hopefully, which we can play in a second.
Um, people called our videos slop.
Oh, oh, looks like something is playing.
Unplug?
Hyperframes.
Thank you very much.
This video, thank you.
This video was made by me.
I have never learned After Effects Premiere Cut.
I don't even know how to use CapCut.
But now I can make these type of videos to communicate the value of our products with just prompting our agent.
I think it's an incredible unlock for me and for everyone here.
Because we built it for the AI builders.
We built it for the builders who are, who have their story to tell, but don't know how to make a good video.
Um, but like I said, when we first started, just four months or six months ago, people think the videos that we make are slop. They were.
And, uh, they still are.
Today.
They still kind of do today.
Um, but the models get better over time.
And every single time the model gets better, our product gets better.
Sorry.
And as of today, we have about 80,000 GitHub stars.
We are a globally number two installed skills and, uh, I actually think that we are hitting 700,000, uh, videos a day.
I think a week ago it was 500.
And, yeah, the top star, yeah. Anyways.
So, but this talk is not just about convincing you that Hyperframes is a great product.
It is.
You guys should be using our tools.
Um, but it's more about how we landed on building Hyperframes and the agentic system on top of it.
It's that we believe that agents are incredibly good at coding.
It might be good at many other things too, but just think about coding alone.
Many companies, including the Frontier Labs, they are replacing documents with HTMLs.
Many of the Claude artifacts or, uh,
GPT outputs are actually code.
Um, design.
One of my favorite tools, AI tools, is called Paper, and there's a few others.
They've built an entire Figma, but on top of HTML.
Because, again, for the same reasons,
agents are really good at writing code. And it knows what a good-looking code looks like.
And knows how to write it.
Going back to my Shakespeare, uh,
analogy, when Shakespeare is writing the play,
it already knows that it's a good play.
It doesn't need to write the play and then read it and be like, "Oh, I guess it does do that." But anyways, you get my point.
Slides.
This whole slide that you guys just saw, completely HTML.
And many companies, Manus, Jenspark, ChatGPT, them, they all are building slides using HTML.
Um, and this is more of an extension, but gaming,
games used to be built on, uh, Unity, Unreal,
all of these, like, very heavy engines.
But these days, many people are building games just by building 3JS,
JavaScript, uh, and on top of HTML.
So I know when I said I want to convince you that HTML is all your agents need.
Uh, but I do believe that thinking about what the model.
Are going to keep,
uh, going to keep getting better and better at is the question that you really need to be asking yourself.
And will your product be writing that wave, or will you be fighting it?
You know,
Hyperframes saw the growth for the past, like, four, uh, you know, four weeks.
We even if the team didn't do anything for the last four weeks, we will still grow.
Because our product just got better as the models got better.
So a very popular question in the Silicon Valley these days is, when models get 10x better, does your product get better, or does it get destroyed?
And I think that the answer to that question lies in the shape of your context.
And that's.
All for the talk. I'm Ben.
Thank you.
Our team, uh, Wenbo Miao, uh, and myself, uh, will be in the, uh,
uh, I think outside.
And, uh, looking forward to chatting with more if you guys are, uh, interested, uh, in our, uh, frameworks.
Thank you all.
Okay.
Thank you, Ben, for a great talk.
Uh, as a heavy user of CapCut now, I'm going to try HTML.

## 原文 Original

So Chris have definitely given a fascinating talk about world models.
And, uh, it's so great to have you back too.
Um, now we're going to invite Bing Liu, VP of Engineering from Haijin, to tell us why HTML is all of our agents need.
谢谢。
Hi, everyone.
How's everyone doing?
My name is Bin.
First,
uh, please give it a round of applause to,
uh, Chris again. That was a great talk.
By far, I think my favorite talk, uh,
at, uh, uh, at the conference.
Uh, my name is Bin.
Uh, I run our agentic video business at Haijin.
Today,
I wanted to convince you that HTML is all your agents need.
But the key, uh, to the whole talk is actually, hopefully, inspire some of you, uh, to rethink how you should be doing context engineering for your own agents and your products.
Uh.
Can I get a show of hands?
How many have you worked on, uh, context engineering?
For your agents?
Your products?
Great.
A lot.
I did too.
Um,
context engineering, usually, we think about memory, tools, RAG, loops, etc.,
etc.
But I'm not going to be talking about that today.
Uh, there are a lot of other talks that are great about these, uh, topics.
We learn from them as well. So what am I going to talk about?
I want you and everyone here to take a step back and think about what should be the shape of your agent's context. Now you're more confused.
So I'm going to use a real example of how we at Haijin built Video Agent.
And what are the context engineering learnings that we've, uh, uh, accumulated over that journey?
And how we got from just starting, uh, to now.
For those of you who don't know what Haijin does,
uh, we are an AI video company.
However,
uh, we are not, um,
the we don't make,
uh, short dramas,
Hollywood films, uh, etc., etc.
Those are amazing videos.
There are, you know, many great companies like MiniMax and Seedance, uh, and many other companies focusing on those type of videos.
For Haijin, uh, our mission and vision is that we believe video is one of, if not the best, communication format.
Uh, most of the people are, um, would rather watch a one-minute video than to read a five-page document.
Uh, internally, we have replaced a lot of our documentation using video.
And we believe that video is a critical tool for everyone here, builders, to communicate your ideas, your stories, and your product to the world.
So we believe that we need to build an agent, uh, that allows our users to make these type of videos, uh, with ease.
And.
So when we started,
we built an agent on top of the video editor that we have built over the years.
This video editor has your script on the left-hand side, has all of the, uh, you know, you can change the colors, you can st- uh,
edit the scenes.
And this editor is built on top of at least 2,000 lines of JSON.
Sometimes 6,000, sometimes 10,000.
Because most of our products, before the agentic world, were built on things like JSONs, XMLs, and whatever underlying data structure.
And so your first inclination when you build an agent is to build an agent that can write your format.
In this case, this 2,000-line JSON.
But the problem.
With that is agents, most of the agents, and unless you train your own model, aren't trained to write your JSON.
It is trained to write JSON. Don't get me wrong.
Agents are really good at writing JSON.
But agents actually cannot reason within your JSON, at least not to the extent that we would want it to.
For instance, these are two four-line JSONs.
They look perfectly fine. To an agent.
However, one is laid out correctly.
The other one, uh, you can't even see the words.
But when an agent is just looking at those lines,
the agent has no idea that it made a mistake, right?
So when we were working on context engineering, we have to feed this image back into the agent.
The agent's like, "Oh, shoot. I made a mistake. Let me change those numbers."
So internally, we have this analogy when we were building, you know, the entire video agent on top of this context, this 2,000-line JSON context,
is that we're trying to harness the LLM's intelligence into something that it's actually not that good at.
Uh, internally, we say it's almost like asking, um, Shakespeare to write a Chinese poem.
You're giving it a bunch of Chinese poem, uh, uh, uh, examples.
And it actually can write something.
It looks okay.
It looks like a poem.
But is it a great one?
Absolutely not.
So we decided that we might need to reshape our agent's context so that we send Shakespeare back to be writing place.
So what is what does agents uh, what are they trained on?
What are they really, really good at?
I think everyone now would absolutely agree most, if not all, of the Frontier Labs LLMs are incredible at writing code. And they will continue to be.
So what if our entire context is built on top of code and file systems?
So we threw out our JSON completely.
And we just let agents write HTMLs.
And that's when we started building Hyperframes.
Hyperframe is an open-source framework that we open-sourced earlier this year in April, where we let agents write pure HTML, CSS, and JavaScript code.
And with the framework, you can render an MP4 video out of it.
You might be thinking, "What?
HTML video?
What, what does that mean?
" On the left-hand side, you see a very simple HTML code, a couple lines of divs, titles, some JavaScript. And on the right is the video that this HTML can create.
So imagine a mental model when you're just looking at a landing page of a website.
And imagine that website just kept on changing.
The words fly in, fly out, flips, animations.
There's a video that comes into the scene, goes full screen, goes back to center.
There's sound come on,
etc., etc.
Sure, you were looking at a landing page.
But that can also be a video.
So that's the core idea of this context reshaping.
And when we open-sourced it, we claimed that agentic video is HTML.
And 22 days later, Anthropic agrees. They copied our idea.
They said,
"Uh,
yeah, HTML is a new markdown,
unreasonable, effective HTML, didn't, you know, mention us at all. That's okay."
But.
I want to show you guys a real quick example of what our agent can do now.
Of course.
Uh.
Okay.
We'll just play it directly.
Huh?
Uh.
That's awkward.
Oh, there we go.
Please play.
Is oh, maybe it's just because my laptop is too, uh, too out of battery.
有电池吗？
没有，就老虎了。
好。
你那儿有吗？
啊，有的。
我，我 wait for him to pull it up if he can, and we'll keep going.
But before we see the actual final output, hopefully, which we can play in a second.
Um, people called our videos slop.
Oh, oh, looks like something is playing.
Unplug?
Hyperframes.
Thank you very much.
This video, thank you.
This video was made by me.
I have never learned After Effects Premiere Cut.
I don't even know how to use CapCut.
But now I can make these type of videos to communicate the value of our products with just prompting our agent.
I think it's an incredible unlock for me and for everyone here.
Because we built it for the AI builders.
We built it for the builders who are, who have their story to tell, but don't know how to make a good video.
Um, but like I said, when we first started, just four months or six months ago, people think the videos that we make are slop. They were.
And, uh, they still are.
Today.
They still kind of do today.
Um, but the models get better over time.
And every single time the model gets better, our product gets better.
Sorry.
And as of today, we have about 80,000 GitHub stars.
We are a globally number two installed skills and, uh, I actually think that we are hitting 700,000, uh, videos a day.
I think a week ago it was 500.
And, yeah, the top star, yeah. Anyways.
So, but this talk is not just about convincing you that Hyperframes is a great product.
It is.
You guys should be using our tools.
Um, but it's more about how we landed on building Hyperframes and the agentic system on top of it.
It's that we believe that agents are incredibly good at coding.
It might be good at many other things too, but just think about coding alone.
Many companies, including the Frontier Labs, they are replacing documents with HTMLs.
Many of the Claude artifacts or, uh,
GPT outputs are actually code.
Um, design.
One of my favorite tools, AI tools, is called Paper, and there's a few others.
They've built an entire Figma, but on top of HTML.
Because, again, for the same reasons,
agents are really good at writing code. And it knows what a good-looking code looks like.
And knows how to write it.
Going back to my Shakespeare, uh,
analogy, when Shakespeare is writing the play,
it already knows that it's a good play.
It doesn't need to write the play and then read it and be like, "Oh, I guess it does do that." But anyways, you get my point.
Slides.
This whole slide that you guys just saw, completely HTML.
And many companies, Manus, Jenspark, ChatGPT, them, they all are building slides using HTML.
Um, and this is more of an extension, but gaming,
games used to be built on, uh, Unity, Unreal,
all of these, like, very heavy engines.
But these days, many people are building games just by building 3JS,
JavaScript, uh, and on top of HTML.
So I know when I said I want to convince you that HTML is all your agents need.
Uh, but I do believe that thinking about what the model.
Are going to keep,
uh, going to keep getting better and better at is the question that you really need to be asking yourself.
And will your product be writing that wave, or will you be fighting it?
You know,
Hyperframes saw the growth for the past, like, four, uh, you know, four weeks.
We even if the team didn't do anything for the last four weeks, we will still grow.
Because our product just got better as the models got better.
So a very popular question in the Silicon Valley these days is, when models get 10x better, does your product get better, or does it get destroyed?
And I think that the answer to that question lies in the shape of your context.
And that's.
All for the talk. I'm Ben.
Thank you.
Our team, uh, Wenbo Miao, uh, and myself, uh, will be in the, uh,
uh, I think outside.
And, uh, looking forward to chatting with more if you guys are, uh, interested, uh, in our, uh, frameworks.
Thank you all.
Okay.
Thank you, Ben, for a great talk.
Uh, as a heavy user of CapCut now, I'm going to try HTML.
