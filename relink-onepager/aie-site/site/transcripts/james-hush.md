# 读不懂的评测，如何信任？
# Trusting Evals I Can’t Read

讲者 Speaker：James Hush
时间 Time：2026-11-06 11:26–11:38（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

下面有请来自 Daily Call 的 James Hosh，分享他作为开发者，如何信任那些自己看不懂的评估结果。这是个非常有意思的故事。
哦，大家好，我叫James，
我的中文差不多就这些了，不过咱们还是能顺利讲下去的。
呃，
我有点不好意思。
我有个秘密要告诉大家。
嗯，我看不懂。
好吧，这话只说对了一半。
我能读懂英语。
我
'd answer with 真的看不懂中文。
如果我还住在西方，这倒没什么大不了的，可我已经在亚洲生活了大约六年。
大家也知道，
几乎每个街角都有一家奶茶店。
而每家奶茶店的菜单上，都有上百种饮品。
可我只会点一种。
一杯珍珠奶茶。
为什么要死？
就这样。
呃，
不过我太太是台湾人，她可是奶茶专家。
所以每次我跟她一起去奶茶店，她都会给我点一杯特别高级的。
她会说：“我给你点个……嗯，点个什么来着。”
中杯
然后呢。
呃，外带。
所以我也不知道这到底是什么，但真的很好喝。
所以，如果你来这儿，一定要拍下这张幻灯片，真的特别棒。
所以在此之前。
以前没有 AI 的时候，我只能到店里练习点奶茶。但我一周只喝一杯，所以一直没什么进步。
呃，不过自从 ChatGPT 出来以后，我就找到办法了。
我得做一个语音助手，教我怎么用中文点奶茶。
呃，可问题是我看不懂中文。
但这跟在场的各位有什么关系呢？
呃，因为没人看得懂。
这个房间里没人识字。
不管你的中文有多好，英文有多好，你都看不懂。
这是因为大语言模型让写作变得非常廉价。
我们被海量的代码合并请求淹没了，微信私信、Slack 私信也多得看不过来，大家都在互相发送 AI 生成的内容。
所以，就算我们都能毫无障碍地读懂英文和中文，要核查的信息也实在太多了。
那该怎么解决呢？
我们不能再逐一检查工作成果本身，而要开始检查负责把关的人。
我们得用大语言模型来检查其他大语言模型的输出。
所以，我把这种方法叫作“评测驱动开发”。
我用英语写好检查标准，然后让 Claude 或 ChatGPT 用 Python 编写代码。
我觉得到了 2027 年，几乎所有应用开发者都会用这种方式写软件。
我们先退一步看。
我来简单解释一下语音智能体是如何工作的。
可以把语音智能体理解为一条处理流水线。
音频从一端输入，然后经过逐步处理。
一个基本的语音智能体可能会用 Daily 来传输音频，再通过语音转文字模块把音频转成文本，然后用大语言模型生成回复文本。
接着，再通过文字转语音模块生成语音，并通过音频传输通道把语音送回给用户。
而我参与开发的开源库 Pipecat，就是把这一整套流程串起来的粘合剂。
所以，你可以使用任何你想用的处理模块。
呃，
比如，我在 Deepgram 工作，所以你可以用 Deepgram 把语音转成文字，也可以用它把文字转成语音。
或者，你想在设备端运行一个中文大模型；也可能想用 MiniMax 来做语音转文字和文字转语音。
Pipecat 不挑，用什么都行。
它是完全开源的。
完全不依赖任何特定厂商，而且完全免费。
现在，回到我们的奶茶语音助手。
我们得解决三个问题。
第一，我不太清楚该测试什么。
我以前从来没在奶茶店工作过。
菜单上有上百种菜品，光是各种特殊情况就够让人头疼的。
不同的甜度、不同的冰量，
人们拿不定主意，不知道自己想要什么。
第二个问题，
即使我知道该测试什么，
我也没法检查测试结果是否正确，因为我看不懂中文。
第三，就算我看得懂中文，手动测试语音功能也很慢，甚至比在网页上逐个点击还慢。
因为每次只要做一点小改动，你就得把整段对话一遍又一遍地重新走一遍。
这根本不是一个可扩展的解决方案。
好在 Pipecab 提供了后端和前端开发库，可以用来构建、测试和评估语音智能体。
所以我用 Claude，差不多半小时就凭感觉把这个应用的第一版写出来了。当时用的提示词大概是：
“嘿，读一下 Pipecab AI 的文档，做一个支持英语和中文的语音智能体，教我怎么做珍珠奶茶。”下面来看看第一版是什么样子、听起来又如何。
好的，我在测试。
好的，我先暂停。
所以很显然，这还远远不够。
这样的测试还不足以用于生产环境。
而我能做的测试也只有这一项。
所以接下来得换个办法了。我一个人已经没法继续开发这个应用了，能力到顶了。
所以我可以换个办法：搭建一个智能体循环，让它替我开发这个应用。
智能体循环就是让智能体执行任务、检查结果，然后持续迭代，直到满足某个条件。
这有点类似测试驱动开发：我们先手动编写单元测试，再编写代码，看看能否通过测试。
这里棘手的是：如果没有明确的标准答案，我们该怎么测试？尤其内容还是中文的时候。
这时候就轮到评判模型和评估机制上场了。
所谓评判模型，就是一个读取完整对话后，针对对话中的某个问题给出“是”或“否”判断的大语言模型。
比如说，单元测试检查的是：“1 加 1 等于 2 吗？”
比如，评判模型要回答的问题可能是：“这个语音智能体有礼貌吗？”
呃，
所以，你会用一个大语言模型来读取回复，并判断它是否符合要求。
评估则更进一步，它让你可以运行……
呃，用来检验一个每次运行都会给出不同回答的智能体。
所以，你可以运行评估 10 次、20 次，甚至 100 次，看看它有多少次通过了检验。
所以。
再进一步，评估可以预先编写好脚本，也可以让第三个大语言模型按照指令来模拟。
我喜欢这样理解：按脚本运行的大语言模型，就像照着稿子表演单口喜剧的人。
你提前把所有笑话都写好，然后照着念出来。
而评估或模拟更像是即兴表演。
你只给出一点基本设定，比如“你在一艘船上”，或者像这里，“你在奶茶店柜台后面工作”，然后就让它自由发挥。
所以，我们可以……呃，可以结合这三种方式来评估语音智能体。
所以，测试非常适合发现那些每次都会出现的固定问题。
如果有特定场景需要验证，预先编写脚本的评估就很合适。
而当你还不确定具体该检查什么时，模拟就特别有用。
所以，这就是第一个问题的解决办法：当我们没法预知所有边界情况时，该怎么进行检验？
所以我让 Claude 查阅 Pipecab 的文档，写一个 Pipecab 音频模拟，模拟一位说中文的顾客点奶茶时特别犹豫的情景。嗯，这就是它生成的内容。
哦，
有一些……一些。
中文，你可以看到那里有一些汉字。
显然，我不太确定这段中文写的是什么，不过好在我可以设定成功标准，
用英文写出来。
所以我不一定需要知道测试的具体内容，
不过，我可以再核对一下成功标准。
所以我们可以。
可以在文本模式或音频模式下运行这些评估。
所以文本模式快得多，因为不需要生成音频。
呃，这也意味着消耗的 token 很少；如果用本地大语言模型来评判，基本就不需要消耗额外的 token。
而音频模式能发现一些文本模式根本发现不了的问题。
这就是一个很好的例子。
我在运行音频模式时，呃，发现语音转文字模块有一个 bug。
呃，有时候我说“去冰”，意思是不要冰，它却识别成“too ping”，听起来像是英语和中文混在一起的怪词。
我说的是“两瓶”。
呃，
而这个问题，纯文本模式的测试根本发现不了。
这就是第三个问题。
我不用再全程说话了。
我不用再手动测试这个了。
每次做一点小改动，我都可以同时运行 10 次、20 次甚至 100 次模拟，看看我的语音助手有没有变得更好。
下面放一段模拟测试的录音，听听效果怎么样。
嗨，霍莉。
今天想喝什么？
请问你刚刚说什么呢？
请问你有推荐的奶茶吗？
我们刚为你光临，推荐奶茶的话，精品奶茶名为乌龙奶茶或珍珠奶茶。
所以在这件事上，这个语音助手做得比我好多了。
而且它还能生成越来越多不同的场景。
所以，在 Claude 编写这些检查项的同时，
它还会添加新功能、修复漏洞，
这又会生成更多检查项，进而添加新功能、修复漏洞；然后再生成更多检查项，继续添加新功能、修复漏洞。
这就形成了一个循环。
所以，机器负责干活，评判模型负责检查成果，最后由人来核查评判模型。
所以，不管你们在打造什么，我都希望大家开始用循环的思维去思考。
奶茶语音助手这块我已经搞定了，所以你们大概不用再做这个了。
但对于任何你不具备相关业务领域专业知识的智能体，这套思路同样适用。
比如，你可能在开发一个推销保险的外呼销售智能体，但你对保险一窍不通。
呃，你可以让大语言模型扮演一名保险代理人。
你可能在为一家汽车修理店开发来电客服，但你既不懂车，也不了解修车。
同样，你可以给大语言模型设定一个场景，让它扮演汽车维修技师。
你甚至可以开发一个语音智能体来控制机器人，再用它运行模拟场景进行测试。
所以，作为……
说到点珍珠奶茶，我很自豪地说，现在我点单可不只是会说“珍珠奶茶”了。
我现在还能点冬瓜茶，加QQ，去冰。
微糖，外带。
所以我还是……
虽然看不懂整份菜单，但至少我会点这个了。
所以，先构建那些你无法直接检验的东西，然后再检验负责检验它们的工具。
非常感谢大家！我叫詹姆斯·哈什。如果想了解语音智能体，扫一下二维码就行。祝大家今天愉快！
谢谢詹姆斯带来的精彩分享。
希望大家现在都学会用不同语言点珍珠奶茶了。

## English

So now let's welcome James Hosh from Daily Call to share a very interesting story as a builder to trust Eval that he cannot read.
Hello, everyone. My name is James.
and that's pretty much all the Chinese I got, but we're gonna work it through.
Uh,
I'm a little embarrassed.
I got a secret I gotta tell you guys.
Um, I can't read.
Okay, well, that's half true.
I can read English.
I
I really can’t understand Chinese.
So that wouldn't be a big deal if I still lived in the West, but I've lived in Asia now for about six years.
And as you know,
at the end of every street corner, there's a bubble tea shop.
And in each one of these bubble tea shops, there's a menu with a hundred different items.
And, uh, I can only order one thing.
A cup of bubble tea.
Why die?
That's it.
Uh,
my wife, though, she's Taiwanese, so she is a bubble tea expert.
And so whenever I go to the store with her, she always gets me something really fancy.
She's like, she'll get me something like this, uh, something.
Medium size.
And then.
Uh, 外带
So I have no idea what this is, but it tastes great.
So definitely, if you're visiting, you should take a picture of this slide because it's awesome, it's really great.
So before.
AI, the only way I could practice ordering bubble tea was in person. However, I only drink one bubble tea a week, so I haven't made very much progress.
Uh, but now that, like, ever since ChatGPT came out, I figured out the solution.
I gotta create a voice agent to teach me how to order bubble tea in Chinese.
Uh, but the problem is I can't read Chinese.
But why does this matter for everyone here?
Uh, it's because nobody can read.
Nobody in this room can read.
No matter how good your Chinese is, no matter how good your English is, you can't read.
And that's because LLMs have made it so writing is really cheap.
We're flooded with so many pull requests, we're flooded with DMs on WeChat, DMs on Slack, and everyone's just sending AI to each other.
So even if we could all read English and Chinese perfectly, there's just, like, too much information to check.
So what's the solution here?
We have to stop checking the work itself and start checking the checkers.
We need to use LLMs to check other LLMs.
And so I call this eval-driven development.
I write the checks in English, and then Claude or ChatGPT writes the code in Python.
I think in 2027, this is how, like, every application developer is gonna be writing software.
So step back a bit.
Let me explain a little bit how voice agents work.
A good way to think about it is a voice agent is a pipeline.
Audio comes in one end, and it's processed step by step.
So a basic voice agent might have, like, uh, daily to transport the audio, and then it'll use a speech-to-text processor to turn that into text, and then it'll use an LLM to generate some more text,
and then another text-to-speech processor to create the voice, and that goes through another audio transport back to the user.
Now, Pipecab, which is the open source library I work on, is the glue that holds this all together.
So you can use any processor you want.
Uh,
so for example, I'm at Deepgram, so you could use Deepgram for speech-to-text, you could use Deepgram to text to speech.
Or maybe you wanna run this on a Chinese LLM on-device, or maybe you wanna use, like, Minimax for speech-to-text, text-to-speech.
Pipecab doesn't care.
It's completely open source,
completely vendor-agnostic, and completely free to use.
Now, going back to our bubble tea voice agent,
there's three problems we gotta solve.
One, I don't really know what to test.
I've never worked at a bubble tea store before.
I can only imagine the amount of edge cases with a hundred items on the menu,
different sugar levels, different ice levels,
people not being able to decide what they want.
Second issue,
even if I knew what to test,
I couldn't check if the test is correct, because again, I can't read Chinese.
And three, even if I could read Chinese, voice testing is really slow when you do it manually, even slower than clicking through a web page.
That's because you have to do the whole conversation over and over and over again every time you make a small change.
And that's just not a scalable solution.
Luckily, Pipecab has backend and frontend libraries that let you build, test, and evaluate voice agents.
So I was able to use Claude to vibe code an entire version one of this application in about 30 minutes, using a prompt like,
"Hey, read the Pipecab AI docs, make a voice agent that works in English and Chinese to teach me how to do bubble tea." So here's what version one looks like and sounds like.
Okay, I'm testing.
Okay, I'll pause.
So obviously, that's not enough.
That's not enough of a test for production.
And this is the only check I can do.
So what we have to do, I can't build this application on my own anymore. Like, I've hit peak.
So what I can do instead is I can build an agent loop to build the application for me.
An agent loop is when an agent does the work, checks the result, and then keeps going until a condition is met.
So this is kind of similar to test-driven development, uh, where we wrote unit tests by hand first and then wrote the code to check if the unit tests pass.
The tricky part here is, how do we test something without a clear answer, and especially when it's in Chinese?
Well, that's where judges and evals come in.
So a judge is an LLM that reads a finished conversation and answers a yes/no question about it.
So if you think a unit test checks, "Oh, did 1 plus 1 equal 2?"
a judge might be something like, "Was this voice agent polite?"
Uh,
so you would use an LLM to check, to read the response and check that.
Now, an eval goes a little bit, a little bit further. That lets you run.
Uh, checks an agent that says something in a different run every time.
So you could run an eval 10, 20, 100 times and see how what percentage of the time it passed the check.
So.
To go even further, evals can be scripted ahead of time, or we can give instructions to a third LLM to act as a simulation.
So the way I like to think about it is, a scripted LLM is like someone doing stand-up comedy.
You write all the jokes in advance, and then you recite them.
And then an eval or simulation is more like improv.
You give a general bit of information, like, "Oh, you're on a boat," or in this case, "Oh, you're working behind the counter at a bubble tea store," and just let it go wild.
So we can use a, uh, we can use we can we can evaluate voice agents using a combination of all three.
So tests are great for catching deterministic issues.
Scripted evals are great for when there's specific cases we wanna check.
And simulations are great when you actually don't know exactly what to check for.
So that's, uh, solution to number one, like, what how do we check something when we don't know all the edge cases?
So I asked Claude to check the Pipecab docs, and write a Pipecab audio simulation to simulate a Chinese speaker being really undecided when they're ordering their bubble tea. Um, this is what it generated.
Oh,
there's some, some.
Chinese you can see some of the Chinese characters there.
Obviously, I'm not quite sure what this says, but luckily, I can have the success criteria,
criteria written in English.
So I don't need necessarily need to know the test,
but I can check double-check the success side.
So we can.
Run these evaluations either in a text mode or audio mode.
So text mode is way faster because you don't have to generate any of the audio.
Uh, also means you're using very few tokens, and you use basically no tokens if you're using a local LLM as a judge.
And audio mode uncovers issues that text mode just won't surface so.
So a great example is this.
When I was running audio mode, uh, I discovered there was a bug in the speech-to-text processor.
Uh, sometimes when I said "chubing," which means no ice, it heard it as "too ping," which is like a weird mix of English and Chinese.
I was saying "two bottles."
Uh,
and that's an issue where a pure text mode test just would never have caught.
And that's the problem number three.
I don't have to speak the whole call every more.
I don't have to manually test this.
I can run 10, 20, 100 simulations all at the same time every time I make a small change and see if that's improved my voice agent.
So here's a clip of one of the simulations. Uh, to see what it sounds like.
Hi Holly.
What would you like to drink today?
Sorry, what did you just say?
Could you recommend a milk tea?
Welcome! If you’d like a recommendation, try our oolong milk tea or bubble tea.
So this voice agent did a much better job than me, uh, on this.
And it could generate even more and more and more different scenarios.
So as Claude builds the checks,
it adds new features and fixes bugs,
which produces more checks, which adds new features and fixes bugs, which produces more checks and adds new features and fixes bugs.
That's the loop.
So machines are doing the work, judges are checking the work, and then humans check the judges.
So whatever you're building, I really challenge y'all to start thinking in loops.
So I've already got the bubble tea voice agent handled, so you're probably not gonna be building that.
But the same ideas apply for any sort of agent where you don't have business domain expertise.
So for example, you might be building an outbound sales agent selling insurance, but you don't know anything about insurance.
Uh, you could have, uh, you could tell the LLM to act like an insurance agent, agent.
You might be doing inbound support for an auto shop, and you don't know anything about cars or being a mechanic.
Again, you can give it, give the LLM a scenario to act like a mechanic.
Or you could even build a voice agent to control a robot and go through and test simulations with that.
So as.
My bubble tea ordering skills, I am proud to say I no longer order just Jinju Naicha.
I can no longer, I can now order Donghua Cha, Jia Qiu Qiu, Chubing,
Weitang, Waidai.
So I still.
Can't read the whole menu, but I can order this.
So build what you can't check, and then check the checkers.
Thanks so much. My name's James Hush. If you wanna learn about voice agents, just scan the QR code. And have a great day.
Thanks, James, for a very interesting sharing.
I hope everyone knows that how to order bubble tea in different languages now.

## 原文 Original

So now let's welcome James Hosh from Daily Call to share a very interesting story as a builder to trust Eval that he cannot read.
哦，大家好，我叫James，
and that's pretty much all the Chinese I got, but we're gonna work it through.
Uh,
I'm a little embarrassed.
I got a secret I gotta tell you guys.
Um, I can't read.
Okay, well, that's half true.
I can read English.
I
'd answer with 真的看不懂中文。
So that wouldn't be a big deal if I still lived in the West, but I've lived in Asia now for about six years.
And as you know,
at the end of every street corner, there's a bubble tea shop.
And in each one of these bubble tea shops, there's a menu with a hundred different items.
And, uh, I can only order one thing.
一杯珍珠奶茶。
Why die?
That's it.
Uh,
my wife, though, she's Taiwanese, so she is a bubble tea expert.
And so whenever I go to the store with her, she always gets me something really fancy.
She's like, she'll get me something like this, uh, something.
中杯
And then.
Uh, 外带
So I have no idea what this is, but it tastes great.
So definitely, if you're visiting, you should take a picture of this slide because it's awesome, it's really great.
So before.
AI, the only way I could practice ordering bubble tea was in person. However, I only drink one bubble tea a week, so I haven't made very much progress.
Uh, but now that, like, ever since ChatGPT came out, I figured out the solution.
I gotta create a voice agent to teach me how to order bubble tea in Chinese.
Uh, but the problem is I can't read Chinese.
But why does this matter for everyone here?
Uh, it's because nobody can read.
Nobody in this room can read.
No matter how good your Chinese is, no matter how good your English is, you can't read.
And that's because LLMs have made it so writing is really cheap.
We're flooded with so many pull requests, we're flooded with DMs on WeChat, DMs on Slack, and everyone's just sending AI to each other.
So even if we could all read English and Chinese perfectly, there's just, like, too much information to check.
So what's the solution here?
We have to stop checking the work itself and start checking the checkers.
We need to use LLMs to check other LLMs.
And so I call this eval-driven development.
I write the checks in English, and then Claude or ChatGPT writes the code in Python.
I think in 2027, this is how, like, every application developer is gonna be writing software.
So step back a bit.
Let me explain a little bit how voice agents work.
A good way to think about it is a voice agent is a pipeline.
Audio comes in one end, and it's processed step by step.
So a basic voice agent might have, like, uh, daily to transport the audio, and then it'll use a speech-to-text processor to turn that into text, and then it'll use an LLM to generate some more text,
and then another text-to-speech processor to create the voice, and that goes through another audio transport back to the user.
Now, Pipecab, which is the open source library I work on, is the glue that holds this all together.
So you can use any processor you want.
Uh,
so for example, I'm at Deepgram, so you could use Deepgram for speech-to-text, you could use Deepgram to text to speech.
Or maybe you wanna run this on a Chinese LLM on-device, or maybe you wanna use, like, Minimax for speech-to-text, text-to-speech.
Pipecab doesn't care.
It's completely open source,
completely vendor-agnostic, and completely free to use.
Now, going back to our bubble tea voice agent,
there's three problems we gotta solve.
One, I don't really know what to test.
I've never worked at a bubble tea store before.
I can only imagine the amount of edge cases with a hundred items on the menu,
different sugar levels, different ice levels,
people not being able to decide what they want.
Second issue,
even if I knew what to test,
I couldn't check if the test is correct, because again, I can't read Chinese.
And three, even if I could read Chinese, voice testing is really slow when you do it manually, even slower than clicking through a web page.
That's because you have to do the whole conversation over and over and over again every time you make a small change.
And that's just not a scalable solution.
Luckily, Pipecab has backend and frontend libraries that let you build, test, and evaluate voice agents.
So I was able to use Claude to vibe code an entire version one of this application in about 30 minutes, using a prompt like,
"Hey, read the Pipecab AI docs, make a voice agent that works in English and Chinese to teach me how to do bubble tea." So here's what version one looks like and sounds like.
Okay, I'm testing.
Okay, I'll pause.
So obviously, that's not enough.
That's not enough of a test for production.
And this is the only check I can do.
So what we have to do, I can't build this application on my own anymore. Like, I've hit peak.
So what I can do instead is I can build an agent loop to build the application for me.
An agent loop is when an agent does the work, checks the result, and then keeps going until a condition is met.
So this is kind of similar to test-driven development, uh, where we wrote unit tests by hand first and then wrote the code to check if the unit tests pass.
The tricky part here is, how do we test something without a clear answer, and especially when it's in Chinese?
Well, that's where judges and evals come in.
So a judge is an LLM that reads a finished conversation and answers a yes/no question about it.
So if you think a unit test checks, "Oh, did 1 plus 1 equal 2?"
a judge might be something like, "Was this voice agent polite?"
Uh,
so you would use an LLM to check, to read the response and check that.
Now, an eval goes a little bit, a little bit further. That lets you run.
Uh, checks an agent that says something in a different run every time.
So you could run an eval 10, 20, 100 times and see how what percentage of the time it passed the check.
So.
To go even further, evals can be scripted ahead of time, or we can give instructions to a third LLM to act as a simulation.
So the way I like to think about it is, a scripted LLM is like someone doing stand-up comedy.
You write all the jokes in advance, and then you recite them.
And then an eval or simulation is more like improv.
You give a general bit of information, like, "Oh, you're on a boat," or in this case, "Oh, you're working behind the counter at a bubble tea store," and just let it go wild.
So we can use a, uh, we can use we can we can evaluate voice agents using a combination of all three.
So tests are great for catching deterministic issues.
Scripted evals are great for when there's specific cases we wanna check.
And simulations are great when you actually don't know exactly what to check for.
So that's, uh, solution to number one, like, what how do we check something when we don't know all the edge cases?
So I asked Claude to check the Pipecab docs, and write a Pipecab audio simulation to simulate a Chinese speaker being really undecided when they're ordering their bubble tea. Um, this is what it generated.
Oh,
there's some, some.
Chinese you can see some of the Chinese characters there.
Obviously, I'm not quite sure what this says, but luckily, I can have the success criteria,
criteria written in English.
So I don't need necessarily need to know the test,
but I can check double-check the success side.
So we can.
Run these evaluations either in a text mode or audio mode.
So text mode is way faster because you don't have to generate any of the audio.
Uh, also means you're using very few tokens, and you use basically no tokens if you're using a local LLM as a judge.
And audio mode uncovers issues that text mode just won't surface so.
So a great example is this.
When I was running audio mode, uh, I discovered there was a bug in the speech-to-text processor.
Uh, sometimes when I said "chubing," which means no ice, it heard it as "too ping," which is like a weird mix of English and Chinese.
I was saying "two bottles."
Uh,
and that's an issue where a pure text mode test just would never have caught.
And that's the problem number three.
I don't have to speak the whole call every more.
I don't have to manually test this.
I can run 10, 20, 100 simulations all at the same time every time I make a small change and see if that's improved my voice agent.
So here's a clip of one of the simulations. Uh, to see what it sounds like.
Hi Holly.
今天想喝什么？
请问你刚刚说什么呢？
请问你有推荐的奶茶吗？
我们刚为你光临，推荐奶茶的话，精品奶茶名为乌龙奶茶或珍珠奶茶。
So this voice agent did a much better job than me, uh, on this.
And it could generate even more and more and more different scenarios.
So as Claude builds the checks,
it adds new features and fixes bugs,
which produces more checks, which adds new features and fixes bugs, which produces more checks and adds new features and fixes bugs.
That's the loop.
So machines are doing the work, judges are checking the work, and then humans check the judges.
So whatever you're building, I really challenge y'all to start thinking in loops.
So I've already got the bubble tea voice agent handled, so you're probably not gonna be building that.
But the same ideas apply for any sort of agent where you don't have business domain expertise.
So for example, you might be building an outbound sales agent selling insurance, but you don't know anything about insurance.
Uh, you could have, uh, you could tell the LLM to act like an insurance agent, agent.
You might be doing inbound support for an auto shop, and you don't know anything about cars or being a mechanic.
Again, you can give it, give the LLM a scenario to act like a mechanic.
Or you could even build a voice agent to control a robot and go through and test simulations with that.
So as.
My bubble tea ordering skills, I am proud to say I no longer order just Jinju Naicha.
I can no longer, I can now order Donghua Cha, Jia Qiu Qiu, Chubing,
Weitang, Waidai.
So I still.
Can't read the whole menu, but I can order this.
So build what you can't check, and then check the checkers.
Thanks so much. My name's James Hush. If you wanna learn about voice agents, just scan the QR code. And have a great day.
Thanks, James, for a very interesting sharing.
I hope everyone knows that how to order bubble tea in different languages now.
