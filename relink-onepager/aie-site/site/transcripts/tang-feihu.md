# AI时代，游戏开发者的工作如何改变
# Life of a Game Developer in AI era

讲者 Speaker：Tang Feihu (Xiaodao Laoshi)
时间 Time：2026-11-05 17:24–17:36（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

呃next let's welcome唐飞虎 from Kimi。啊下一位是来自Kimi的唐飞虎，然后大家欢迎。
呃大家啊大家好，我是来自那个moonshot的moonshot AI的这个呃研发工程师，今天开发者关系负责人唐飞虎，
然后今天我给大家带来的分享主题是这个呃在这个新的AI时代这个作为一个游戏开发者，他的这个呃生产环节的变化。
对，那首先呢就是看一下我们呃我们。
我们前几天的这个小伙伴用我们的Kimi K3 point one pro模型做的一些demo。
对，那这个呢是一个完全用模型自己来渲染的一段动画，
那它的难点主要是模型需要理解这个场景里面的结构，在爆炸的时候去跟周围的这个呃场景去进行交互，
然后所有的这些呢其实都是这个模型它自己去独立完成的，然后作为这个开发者的话，你只需要给它去打下达一个目标，啊它就可以去独立的完成这些渲染的工作。
然后再一个例子是另一段我们做的一个演示动画，呃也是说我们的这个没有游戏开发背景的这个同学，然后自己在纸上画了一些分镜，
然后AI就可以渲染成呃相应的这个动画。
那有这么多显著的变化的一个核心原因就是这段时间以来，AI它在独立去做长程任务的能力上，
呃有了一个突飞猛进的进展，对吧，因为我们观察到周围很多的这个之前的软件开发工程师，他已经不在动手手写代码，
呃已经不仅是不手写代码，甚至都不去review这个AI他们去写的代码，因为实在是太多review不过来了。
呃从侧面我们也可以看到有很多现在的long horizon的一些benchmark，比如说这个呃那个software marathon，
比如这个agent last exam，啊如果你去看这个benchmark的话，
benchmark的话你会发现它里面很多的具体的task是提供了一个沙箱环境，
然后要求这个AI agent直接交付一个具体的结果，而不是像以前一样给你一个chat对话框去交付一段代码片段。
那举几个例子来说，比如说这个是它里面的一个测试的场景，啊这个是一个RPG maker的这样一个界面，
这是一个比较小众的一个古早的软件，然后它要求AI去理解和使用这个软件，
并且去复刻这个一个flash游戏叫做魔塔它的这个游戏体验和玩法。
然后再有的例其他例子，比如说这个是去操作具体的游戏引擎，然后呃除此之外还有操作很多其他的具体的软件，比如说像是blender。
那我们可以看到有当AI可以去独立的完成这些软件界面的操作之后，那呃对于一个工程师来说，
他去独立的去构建一个prototype的时间，呃就从之前的呃降低了很多，那有了更呃更快的可以去构建原型的这个能力之后呢，
呃其实这个开发的整个周期就发生了很多变化。
那现在呢人类可以就是更多的把它的注意力放在这个呃verify和做make decision的这样的一些阶段，
而把具体的开发和执行委托给这个呃我们的模型去去做。
比如说像呃在unreal fast上，我们的展台就demo了三个呃我们用自己我们自己的工程师，
然后用我们的最新的模型做的几个游戏作品。
那么他们平均呢每个是花了四天时间，然后花了3000块钱的这个呃人民币的这个token的成本，就可以完成呃以前呃大家想都不不敢想的由一个人就能完成的这个工作。
那呃现在呢就是做这样的一个呃可可玩的这个原型的时间就会就就发生了大量的这个减少。
那也使得这个游戏的开发过程也发生了很多变化，比如说这个是之前很火的一段，在社交媒体上这个大家等这个GTA6都非常急，对吧，
于是大家又自己老老补了一个这个老老在抖音上的这个一段视频的老太太GTA的这样的一个玩法。
但是我们大家都知道它其实是一段假的视频，对不对，它并不是一个呃完整的游戏。
但是呢呃很快随后就出现了一些像是呃video to game的这样的一些skills，
呃让这个大模型它可以去通过理解这个视频呃然后去设计这个玩法，从而可以让你生成的一段视频变成一个实际可以去交互的一个游戏。
我们来看一下这个结果啊，啊这个呢就是这段视频被放出来之后，
大约一个星期的时间就有社区的这个小伙伴，然后就做了一个呃就是可以玩的这样的一个老太太GTA的一个版本。
然后它并且在GitHub上开源了这个作品，你可以看到它的玩法还是相当的完整的，
并且你随时可以在它的基础上去增加呃你想要的一些玩法。
呃同时呢你可以看这个是呃之前也是用视频生生成视频模型就做的一些预告片，
啊它之所以叫预告片，因为它并不是真正的游戏，但有了这个呃video to呃game这个skill之后呢，
很快呃它就可以把这样的一个预告片转化成一个真实的可以去呃play的这样的一个游戏。
那你可以发现这个呃制作这样的一个游戏原型的步骤就变得非常的简单，
那我们现在就可以只需要去呃给agent去支呃制定这样的一个agent到mark down，
然后只要让它去跟随这样的一个逻辑，呃如果你有video的话也可以去参考它的video，
或者如果你有相关的代码的话也可以去参考，这样子的话你去做一个呃类似自己去动手做这样一个类似产品的时间就变得非常少。
那这个是我们刚才在分会场上我们另外一位呃Timmy的社区大使，他之前在小红书上分享的他所做的这个呃小王子的这个游戏，
呃然后这个呢是今年5月份呃在一场vibe game jam上的拿到冠军的一款作品，然后这个呢是我的一个朋友熊托尼老师，
他用呃type time maker做的一个游戏。
那他这个呢是呃我呃这个在最近很火的用AI做这个呃移植，它可以把switch上的游戏移植到这个呃iPhone上，
并且去适配它的交互界面，啊比如说这个是switch上的这个暗黑破坏神2，对吧，就被移植到了iPhone上，
并且呃根据这个触屏做了它这个相关的这个玩法的设计。
然后同时呢又有这个呃很快有很多社区小伙伴就把他们的有对游戏呃做游戏原型的想法，
然后把它make呃make做到了真实的环境里。
然后你可以看到所有的这些都像表明就是现在去验证一个想法的呃这个成本和周期，在有了大模型之后，都呃降低到的非常低，
然后大家可以去尽情的发挥自己的想象力。
那以前可能你自己不敢想不敢去做的呃的很多事情现在都变成了真实，呃比如说这个呢是我们自己呃的呃同事，
然后去做的一款呃模仿国产的这个3A大作去做的一个这个动作游戏，
那这个呃它本身是一个完全没有这个游戏开发背景的这样的一个呃都不是这个工程师，
但是他通过借助这个大模型也可以呃把自己脑海中的想法变成现实，
呃你可以并且呢AI它去独自的去做debug的能力现在也非常的强。
那我举一个例子，
比如说这个是我自己呃拿之前的一个模型去跑的一个呃对对一个古早游戏去做了逆向去把它的呃这个世界地图进行解包，
然后去做了一个可以航行的一个玩法，然后并且这个城市也是可以探索的。
然后在做这个游戏的时候呢，你就会发现这个AI它实际上有一个这个生成了一个screenshots的这样一个目录，
那这个目录呢实际上是AI在通过它的这个多模态的功能再去观察这个游戏，这样会有什么结果呢，
比如说它中间一个步骤它发现这个游戏实际上是产生了这样的bug，但是它通过自己去呃截图，然后理解了这个bug，
然后自己就把这个bug给修复了，并且生成了这个完整的report告诉我它是怎么发现和去修复这个bug的。
那这样子的话就可以让这个呃一次迭代去跑得正常。
并且呢呃现在AI它自己生成这样的一些3D模型的能力也变得非常强，比如说这个是我参考那个过山车大亨做的一个呃游戏，
那这里面所有的这个景物这个游乐设施全部都是模型自己生成的，对，那有了这些东西之后呢，呃我们就可以更快的去呃进行游戏开发，
并且把你想象的一些东西变成现实，呃你可以看到这个呃很多的这个游戏资产都可以现在让这种模型自己去呃去生成，
从而得到得到一个更快的交付。
对，然后这个呃呃。
这个呃整个开发的周期也会变得更短，然后很多这个主流的一些呃游戏工作室实际上已经在用大模型再去加入到他们的这个生产工作流当中了。
这样在日这样的话呢，人人所扮演的角色更多的就是呃处在一个验收和设计的阶段，对，然后呃以上是我今天分享的内容。
如果有什么问题可以加我，然后问我。
好的，
谢谢小岛老师，
呃thank you呃唐飞虎 from from Kimi and so this is all for you today呃今天我们所有的分享到这里结束了，
然后谢谢大家的到来，然后明天我们是早上10点钟开始，也是在这个会场呃同一时间同一地点哦，对，晚了一个小时呃10点钟我们在这里见，
so we're gonna see you at tomorrow ten o'clock at this DM for today and thank you again and we will see you tomorrow。

## English

Next, let’s welcome Tang Feihu from Kimi. Please give him a warm welcome.
Hello, everyone. I’m Feihu Tang, an R&D engineer and head of developer relations at Moonshot AI.
Today, I’ll talk about how the game development workflow is changing in this new era of AI.
Right, so first, let’s take a look at…
…some demos our teammates made a few days ago using our Kimi K3.1 Pro model.
Right, this is an animation rendered entirely by the model itself.
The main challenge is that the model needs to understand the structure of the scene and make the explosion interact with its surroundings.
The model does all of this on its own. As a developer, you just give it a goal, and it handles the rendering independently.
Another example is this animated demo. A colleague of ours with no game development background drew some storyboards on paper.
Then the AI can turn them into the corresponding animation.
The key reason for these dramatic changes is that AI has recently become much better at completing long, complex tasks on its own.
It’s made a huge leap forward. We’ve noticed that many software engineers around us no longer write code by hand.
They’re not just skipping the coding themselves—they’re not even reviewing the code AI writes, because there’s simply too much of it to review.
We can also see this in today’s long-horizon benchmarks, such as Software Marathon.
Take Agent Last Exam, for example. If you look at that benchmark,
You’ll find that many of its tasks provide a sandbox environment.
The AI agent is then expected to deliver a finished result, rather than just give you a snippet of code in a chat window like before.
To give you an example, this is one of the test scenarios: an interface for RPG Maker.
It’s a fairly niche, old-school program, and the task requires the AI to understand how to use it.
And to recreate the gameplay and feel of a Flash game called Magic Tower.
Other examples include working directly in a game engine, or using various other software tools, such as Blender.
So once AI can navigate and use these software interfaces independently, what does that mean for an engineer?
The time it takes an engineer to build a prototype on their own drops significantly. And once they can prototype much faster,
The entire development cycle changes quite a bit.
Now people can spend more of their time verifying the results and making decisions.
And delegate the actual development and execution to our models.
For example, at Unreal Fest, our booth demoed three projects that our own engineers…
…built using our latest model.
On average, each project took just four days and about 3,000 RMB in token costs. That let one person accomplish work that people previously wouldn’t have imagined a single person could do.
So the time it takes to build a playable prototype has dropped dramatically.
That’s also changing the game development process in many ways. For example, this was a popular post on social media: everyone’s getting impatient waiting for GTA 6, right?
So people went ahead and made their own GTA-style game based on a viral Douyin video of an elderly woman.
But we all know it was just a fake video, right? It wasn’t a complete game.
But soon afterward, tools like video-to-game skills started to appear.
These let the model understand a video, design gameplay around it, and turn the video into a game you can actually play.
Let’s take a look at the result. After that video was released…
Within about a week, someone in the community had made a playable version of “Grandma GTA.”
They also open-sourced it on GitHub. As you can see, the gameplay is pretty fully developed.
And you can add whatever gameplay features you want to it at any time.
And here you can see some trailers that were previously made with a video-generation model.
It was called a trailer because it wasn’t an actual game. But with this video-to-game skill…
Soon, it could turn a trailer like this into a real, playable game.
So you can see how easy it’s become to make a game prototype like this.
Now all we need to do is give the agent instructions in an AGENTS.md file.
Then just have it follow that process. If you have a video, it can use that as a reference too.
Or, if you have relevant code, it can use that as a reference. That way, you can build a similar product yourself in much less time.
This is a Little Prince game made by Timmy, another of our community ambassadors. He shared it on Xiaohongshu and showed it earlier in the breakout session.
And this game won first place at a vibe game jam in May this year. It was made by my friend, Tony Xiong.
It’s a game he made with Type Time Maker.
He’s been using AI for something that’s been getting a lot of attention lately: porting games from the Switch to the iPhone.
And he adapts the controls for the iPhone. For example, this is Diablo II on the Switch, ported to an iPhone.
He also redesigned the gameplay to work with the touchscreen.
And before long, lots of people in the community started bringing their own ideas for game prototypes…
…and used Make to turn them into real, working games.
All of this shows that, with large language models, the time and cost of testing an idea have dropped dramatically.
So everyone can let their imaginations run wild.
Things you might never have dared to imagine or try before can now become reality. For example, this was made by one of our colleagues…
…who made an action game inspired by a Chinese AAA title.
And this colleague had no game development experience at all—they weren’t even an engineer.
But with the help of a large language model, they were able to bring the idea in their head to life.
And AI is now also very good at debugging on its own.
Let me give you an example.
For example, I used an earlier model to reverse-engineer an old game and unpack its world map.
Then I added a sailing mechanic, and made the cities explorable too.
While making the game, you’ll notice that the AI has created a folder for screenshots.
The AI uses that folder to look at the game through its multimodal capabilities. What does that let it do?
For example, at one point it found a bug in the game. It took a screenshot and used it to understand what was going wrong.
Then it fixed the bug on its own and generated a full report explaining how it found and fixed it.
That way, it could fix the bug and get the next iteration running properly.
And AI has also become very good at generating 3D models on its own. For example, here’s a game I made inspired by RollerCoaster Tycoon.
All the scenery and rides you see here were generated by the model itself. With tools like these, we can develop games much faster.
And bring your ideas to life. As you can see, models like this can now generate many of the assets a game needs on their own.
And deliver them faster.
Right, and, um…
The entire development cycle will get shorter, and many major game studios are already incorporating large AI models into their production workflows.
That way, people’s role shifts more toward design and reviewing the results. And that’s everything I wanted to share today.
If you have any questions, feel free to add me and ask.
Okay.
Thank you, Professor Xiaodao.
Thank you, Tang Feihu from Kimi. That’s all for today’s presentations.
Thank you all for coming. Tomorrow we’ll start at 10 a.m. here in the same room—an hour later than today. See you here at 10!
That’s all for today. Thank you again, and we’ll see you here tomorrow at 10 o’clock.

## 原文 Original

呃next let's welcome唐飞虎 from Kimi。啊下一位是来自Kimi的唐飞虎，然后大家欢迎。
呃大家啊大家好，我是来自那个moonshot的moonshot AI的这个呃研发工程师，今天开发者关系负责人唐飞虎，
然后今天我给大家带来的分享主题是这个呃在这个新的AI时代这个作为一个游戏开发者，他的这个呃生产环节的变化。
对，那首先呢就是看一下我们呃我们。
我们前几天的这个小伙伴用我们的Kimi K3 point one pro模型做的一些demo。
对，那这个呢是一个完全用模型自己来渲染的一段动画，
那它的难点主要是模型需要理解这个场景里面的结构，在爆炸的时候去跟周围的这个呃场景去进行交互，
然后所有的这些呢其实都是这个模型它自己去独立完成的，然后作为这个开发者的话，你只需要给它去打下达一个目标，啊它就可以去独立的完成这些渲染的工作。
然后再一个例子是另一段我们做的一个演示动画，呃也是说我们的这个没有游戏开发背景的这个同学，然后自己在纸上画了一些分镜，
然后AI就可以渲染成呃相应的这个动画。
那有这么多显著的变化的一个核心原因就是这段时间以来，AI它在独立去做长程任务的能力上，
呃有了一个突飞猛进的进展，对吧，因为我们观察到周围很多的这个之前的软件开发工程师，他已经不在动手手写代码，
呃已经不仅是不手写代码，甚至都不去review这个AI他们去写的代码，因为实在是太多review不过来了。
呃从侧面我们也可以看到有很多现在的long horizon的一些benchmark，比如说这个呃那个software marathon，
比如这个agent last exam，啊如果你去看这个benchmark的话，
benchmark的话你会发现它里面很多的具体的task是提供了一个沙箱环境，
然后要求这个AI agent直接交付一个具体的结果，而不是像以前一样给你一个chat对话框去交付一段代码片段。
那举几个例子来说，比如说这个是它里面的一个测试的场景，啊这个是一个RPG maker的这样一个界面，
这是一个比较小众的一个古早的软件，然后它要求AI去理解和使用这个软件，
并且去复刻这个一个flash游戏叫做魔塔它的这个游戏体验和玩法。
然后再有的例其他例子，比如说这个是去操作具体的游戏引擎，然后呃除此之外还有操作很多其他的具体的软件，比如说像是blender。
那我们可以看到有当AI可以去独立的完成这些软件界面的操作之后，那呃对于一个工程师来说，
他去独立的去构建一个prototype的时间，呃就从之前的呃降低了很多，那有了更呃更快的可以去构建原型的这个能力之后呢，
呃其实这个开发的整个周期就发生了很多变化。
那现在呢人类可以就是更多的把它的注意力放在这个呃verify和做make decision的这样的一些阶段，
而把具体的开发和执行委托给这个呃我们的模型去去做。
比如说像呃在unreal fast上，我们的展台就demo了三个呃我们用自己我们自己的工程师，
然后用我们的最新的模型做的几个游戏作品。
那么他们平均呢每个是花了四天时间，然后花了3000块钱的这个呃人民币的这个token的成本，就可以完成呃以前呃大家想都不不敢想的由一个人就能完成的这个工作。
那呃现在呢就是做这样的一个呃可可玩的这个原型的时间就会就就发生了大量的这个减少。
那也使得这个游戏的开发过程也发生了很多变化，比如说这个是之前很火的一段，在社交媒体上这个大家等这个GTA6都非常急，对吧，
于是大家又自己老老补了一个这个老老在抖音上的这个一段视频的老太太GTA的这样的一个玩法。
但是我们大家都知道它其实是一段假的视频，对不对，它并不是一个呃完整的游戏。
但是呢呃很快随后就出现了一些像是呃video to game的这样的一些skills，
呃让这个大模型它可以去通过理解这个视频呃然后去设计这个玩法，从而可以让你生成的一段视频变成一个实际可以去交互的一个游戏。
我们来看一下这个结果啊，啊这个呢就是这段视频被放出来之后，
大约一个星期的时间就有社区的这个小伙伴，然后就做了一个呃就是可以玩的这样的一个老太太GTA的一个版本。
然后它并且在GitHub上开源了这个作品，你可以看到它的玩法还是相当的完整的，
并且你随时可以在它的基础上去增加呃你想要的一些玩法。
呃同时呢你可以看这个是呃之前也是用视频生生成视频模型就做的一些预告片，
啊它之所以叫预告片，因为它并不是真正的游戏，但有了这个呃video to呃game这个skill之后呢，
很快呃它就可以把这样的一个预告片转化成一个真实的可以去呃play的这样的一个游戏。
那你可以发现这个呃制作这样的一个游戏原型的步骤就变得非常的简单，
那我们现在就可以只需要去呃给agent去支呃制定这样的一个agent到mark down，
然后只要让它去跟随这样的一个逻辑，呃如果你有video的话也可以去参考它的video，
或者如果你有相关的代码的话也可以去参考，这样子的话你去做一个呃类似自己去动手做这样一个类似产品的时间就变得非常少。
那这个是我们刚才在分会场上我们另外一位呃Timmy的社区大使，他之前在小红书上分享的他所做的这个呃小王子的这个游戏，
呃然后这个呢是今年5月份呃在一场vibe game jam上的拿到冠军的一款作品，然后这个呢是我的一个朋友熊托尼老师，
他用呃type time maker做的一个游戏。
那他这个呢是呃我呃这个在最近很火的用AI做这个呃移植，它可以把switch上的游戏移植到这个呃iPhone上，
并且去适配它的交互界面，啊比如说这个是switch上的这个暗黑破坏神2，对吧，就被移植到了iPhone上，
并且呃根据这个触屏做了它这个相关的这个玩法的设计。
然后同时呢又有这个呃很快有很多社区小伙伴就把他们的有对游戏呃做游戏原型的想法，
然后把它make呃make做到了真实的环境里。
然后你可以看到所有的这些都像表明就是现在去验证一个想法的呃这个成本和周期，在有了大模型之后，都呃降低到的非常低，
然后大家可以去尽情的发挥自己的想象力。
那以前可能你自己不敢想不敢去做的呃的很多事情现在都变成了真实，呃比如说这个呢是我们自己呃的呃同事，
然后去做的一款呃模仿国产的这个3A大作去做的一个这个动作游戏，
那这个呃它本身是一个完全没有这个游戏开发背景的这样的一个呃都不是这个工程师，
但是他通过借助这个大模型也可以呃把自己脑海中的想法变成现实，
呃你可以并且呢AI它去独自的去做debug的能力现在也非常的强。
那我举一个例子，
比如说这个是我自己呃拿之前的一个模型去跑的一个呃对对一个古早游戏去做了逆向去把它的呃这个世界地图进行解包，
然后去做了一个可以航行的一个玩法，然后并且这个城市也是可以探索的。
然后在做这个游戏的时候呢，你就会发现这个AI它实际上有一个这个生成了一个screenshots的这样一个目录，
那这个目录呢实际上是AI在通过它的这个多模态的功能再去观察这个游戏，这样会有什么结果呢，
比如说它中间一个步骤它发现这个游戏实际上是产生了这样的bug，但是它通过自己去呃截图，然后理解了这个bug，
然后自己就把这个bug给修复了，并且生成了这个完整的report告诉我它是怎么发现和去修复这个bug的。
那这样子的话就可以让这个呃一次迭代去跑得正常。
并且呢呃现在AI它自己生成这样的一些3D模型的能力也变得非常强，比如说这个是我参考那个过山车大亨做的一个呃游戏，
那这里面所有的这个景物这个游乐设施全部都是模型自己生成的，对，那有了这些东西之后呢，呃我们就可以更快的去呃进行游戏开发，
并且把你想象的一些东西变成现实，呃你可以看到这个呃很多的这个游戏资产都可以现在让这种模型自己去呃去生成，
从而得到得到一个更快的交付。
对，然后这个呃呃。
这个呃整个开发的周期也会变得更短，然后很多这个主流的一些呃游戏工作室实际上已经在用大模型再去加入到他们的这个生产工作流当中了。
这样在日这样的话呢，人人所扮演的角色更多的就是呃处在一个验收和设计的阶段，对，然后呃以上是我今天分享的内容。
如果有什么问题可以加我，然后问我。
好的，
谢谢小岛老师，
呃thank you呃唐飞虎 from from Kimi and so this is all for you today呃今天我们所有的分享到这里结束了，
然后谢谢大家的到来，然后明天我们是早上10点钟开始，也是在这个会场呃同一时间同一地点哦，对，晚了一个小时呃10点钟我们在这里见，
so we're gonna see you at tomorrow ten o'clock at this DM for today and thank you again and we will see you tomorrow。
