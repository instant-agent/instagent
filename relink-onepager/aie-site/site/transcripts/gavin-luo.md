# 从3D生成到持续可交互的世界模型
# From 3D Generation to World Models: Building Persistent Interactive Worlds for Physical AI

讲者 Speaker：Gavin Luo
时间 Time：2026-11-06 14:31–14:45（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

嗯，下面我们请有请 VAST 的战略负责人 保持。
邀请呃，VAST 的战略负责人 Gavin 呃，Gavin 罗老师来给我们分享一下 3D 深从 3D 生成到持续可交互的世界模型。
呃，
哎，大家好，我是 Gavin，对啊。
所以，
大家好，我是来自 VAST 的 Gavin，我们是 Triple 背后的团队。
呃，非常荣幸来到这里。
昨天和今天上午的演讲让我收获颇丰，非常感谢各位演讲者。
感谢大家分享这么多有趣的想法和见解。
在 Triple，我们开发能把文字和图片转化为 3D 模型的 AI。今天，我想和大家探讨一个问题。
这是我们一直在思考的问题。
那么，当 AI 智能体开始自己搭建 3D 场景时，一家 3D 公司会发生什么变化？今年我们不得不直面这个问题，而它也改变了我们对……的看法。
下一步该做什么。
接下来，让我带大家看看，我们是如何一步步探索这个问题的。
那么，嗯……
嗯……
在 VAST，我们……
我们开发了 Triple 背后的 AI：只要输入一段文字描述或一张图片，它就能为你的游戏生成 3D 模型或角色。
比如说，或者，你知道……
也可以生成一个能用 3D 打印出来的物件。
如今，我们为近 200 个国家和地区的数千万创作者提供服务。
这背后有一支研究团队。我们在顶级学术会议上发表了 60 多篇论文。
还有 50 多个开源项目。
不过，生成单个物件只是我们宏大目标的一部分。
所以，我们还希望帮助人们构建真正可以与之互动的世界。
我先给大家快速展示一下我们接下来的方向，然后再回到故事的起点。
这是 Eden Life，属于我们的 Eden Work 项目。
这里同时发生着两件事。
请看这个小窗口。
你可以看到，小窗口里显示的是游戏引擎实际渲染的画面。
再看主屏幕，Eden Life 会把那个简单的场景实时生成你现在看到的、更丰富的画面，而且是在你游玩的同时完成的。
所以，游戏引擎负责规则、角色移动和计分。
Eden Life 负责呈现世界的样貌，两者协同运作。
游戏会根据你的操作作出反应，而你看到的画面则由 AI 生成。
好，我们开始吧。
其实，这背后的故事要从大约三年前说起。
所以。
在 2023 年的 SIGGRAPH 大会上，我们的首席执行官西蒙展示了这个。
嗯，三段楼梯。
嗯，首先生成单个物体素材，然后搭建能让各种事情发生的场景，最终构建能持续运转、供人类和机器人使用的世界。
这为我们指明了方向。
过去三年，我们取得了一些进展，也在过程中发现了一些意想不到的惊喜。
那就先从物体说起。
左边这个是我们在 2024 年初发布的开源模型，名叫 TripoSR。
输入一张图片，它就能生成一个大致的三维形状。
右边是 Tripo P2。
如果看一下线框图，就能看出结构丰富了多少。
呃，这个模型……
学到了。
所以，对艺术家来说，
这些细节很重要。
因为这些细节会影响他们需要花多少工夫……
来处理生成后的模型。
此外，
这是一张照片，经过处理后变成了网格模型，也就是一个细节丰富的数字雕塑。
而且纹理细节放大后也能看得很清楚。
看看这张脸。试想一下，要用代码精确描述每一个细节、还原人物的神韵有多难，而这些正是模型能够……
从数据中学习。
然后，嗯，发生了一件事。
后来，编程智能体确实变得厉害多了。
嗯，这就带来了一个新问题……
所以，两天后，
呃，GPT-6 发布后，Astra 也推出了。
嗯，我们团队还专门建了一个群聊。
呃，
群聊叫“Astra 解决了吗”。
呃，叫“3D Today”吗？
所以你可以想象，这对我们这样的 3D 公司来说有多难办。
呃，我们定了一条规矩。
只能发自己亲自试过的东西。
所以，推特、YouTube、小红书之类平台上的内容都不算。
所以你得自己亲自试，对吧？
于是大家开始让智能体搭建场景，然后分享成果。
呃，其中有些效果出奇地好。
嗯，比如这些室内场景，完全是用代码搭建的。
也就是说，这些场景是智能体在几十秒内生成的，而且没有用到 Tripo 这样的原生 AI 3D 模型。
所以有位研究人员说：“我还没发现哪个室内场景非得用 Tripo 不可。”
另一位同事回复说：“说实话，我当时有点慌。”
所以，这话也在理。
所以，很多……
房间的尺寸、布局、家具都可以明确指定，而智能体本来就很擅长把这些要求转化成代码。
所以我们不得不问：如今的 3D 模型到底该做什么？
如果智能体要调用它，那它究竟需要我们提供什么？
所以，我们发现了一个很实用的分工方式。
呃，其实很多要求智能体都能直接写成代码，比如在这里加一扇门、让门能打开，或者记录分数。
而模型可以学会那些很难明确描述的细节。
比如角色的面容、某种生物的形态。这样一来，智能体就有了一个强大的工具。
而且人们已经在结合使用这两种方式了。
所以总的来说，正如我在这里写的：如果你能把它描述清楚，智能体就能把它写成代码；但有些东西，你只能在看到时认出来。
模型就得自己学会。
这正是我们发挥作用的地方。
所以，
嗯，如果你听了昨天关于 SaaS 的演讲，
你就已经见过这个项目的创建者了。
这就是《小王子：穿越星辰》。
他只用了16天，就用 Claude、Blender 和 Tripo 做出了这个项目。
这个例子最让我喜欢的，是这些工具如何协同发挥作用。
嗯，智能体帮助开发游戏，Tripo 则帮助制作 3D 素材，让游戏栩栩如生。
所以，能请到案例的创作者来担任演讲嘉宾，总是一件好事。
嗯，右边有……
一位名叫 Nano 的日本创作者。
它能把一幅画变成会动的角色。
这些例子让我们更清楚地看到，随着智能体承担更大型的项目，会带来哪些机会。
这些项目需要素材来充实内容，而有了这些素材之后……
接下来问题来了：如何让整个世界运转起来？
所以，接下来进入第二部分。
所以，3D 素材是一个……
一个世界需要动词，
比如开门、搬椅子、灭火。
现在，如果我们离开后再回来，那些变化应该还在。
这就是我们迈向目标的下一步。
也就是说，这个世界要能记住发生过的事。
嗯，
这就是“伊甸计划”背后的理念。
所以，要保存世界的状态。
嗯，要明确地记录下来。
程序知道发生了什么，比如门在哪里、是开着还是关着，以及你穿过门后会发生什么。
然后让训练好的模型呈现你所看到的画面。
这样你就可以切换镜头视角或改变画面风格。
但世界的状态始终保留着，持续记录着同一个世界。
这就是它让我们在研究预览版中能够做到的事。
比如，你把火扑灭了，它就不会再燃起来。
嗯，在墙上留下一个记号，之后来的人也能看到。
而且，两名玩家可以从不同的镜头视角观看同一场比赛，
因为两个视角都基于同一个世界状态。
那么，要真正进入这样的世界游玩，
它得跟上你的节奏，所以我们开发了 Eden Life。
所以，嗯，
来看这个，呃，潜艇。
嗯，
小窗口显示的是游戏程序的画面，
呃，灰盒模型的输出画面。
主画面是 Eden Life 渲染的效果。
所以，程序会决定潜艇是否需要前往宝藏所在的位置，以及到哪里把它捞起来。
呃，Eden Life 接收不断展开的场景，并将它渲染出来。
所以，这个游戏有明确的目标，而画面会根据程序中实际发生的情况来呈现。
嗯，这就是整个循环。
呃，如果你想用它来开发，可以让编程智能体做一个简单的游戏，然后按下一个键，
呃，游戏会更新状态并渲染一个粗略画面，然后将这个画面、目标首帧和文字提示一起输入，生成下一帧。
所以，重要事件也可以通过简短的文字传达。
描述。
呃，你看到结果后采取行动，整个循环就这样持续下去。
你知道，真正有用的是这个界面，还有参考视频。
嗯，它可以来自游戏引擎，也可以来自动画工具。
嗯，或者其他程序。
呃，每款游戏都不需要单独的状态管理或模型接口。
所以，
比如，Eden Life 会根据目前收到的参考帧，以及长度可灵活调整的历史信息，分段生成内容，并持续生成下去。
用那个 50 亿参数的模型，加上我们的演示配置，可以达到 720p、每秒 24 帧。
所以，它也有离线模式，可以渲染现有的视频素材。
具体方法和基准测试结果都在我们刚发表的论文里。对。
所以，嗯……
这里还有一些例子。
嗯，
比如，保留画面布局和动作，只改变视觉风格，这就能用于游戏预览，也能尝试不同的动画风格……
还有，把实拍素材重新渲染成不同风格。
所以，在游戏示例中，程序仍然负责记录比分；改变画面风格，不会改变谁被击中了。
同样的思路也把我们引向了另一个方向。
那就是机器人领域，比如物理层面的准确性。
所以，在画中画里，嗯，一个……
一个人正在摆弄这个物体。
在缩略视图中，Eden Life 把人手替换成了机械臂。
在保留动作和场景布局的同时，我们就能探索真实演示画面的不同视觉呈现方式。
我们还需要测试它在物理层面的准确性，以及对机器人学习是否有用。但从长远来看，我想我们希望构建出机器人能够在其中行动的环境。
这样，机器人就能观察行动的结果，再尝试一次。
这差不多就是我们正在迈向的第三个阶段。
所以，
嗯，Eden Life 是开源的。
它采用 Apache 2.0 许可证。
模型权重和流式接口代码都是开放的，你可以在此基础上继续开发。
如果你实际试用了，我们很想听听它在哪些地方出了问题，又有哪些地方取得了成效。
有哪些失败之处。
嗯，挺好的。
嗯，介绍了这么多之后，我觉得还有很多问题有待解决。
嗯，说到世界模型，我们正在探索的方向是……
比如，一个角色重新出现在画面里时，身上的某些细节可能已经变了。
所以我们需要更好的记忆机制。
嗯，用户需要更好地控制每个灰色方框最终会变成什么。
所以，从长远来看，我们需要更强的控制能力；状态转换也非常重要。
在右侧，
呃，这个是我最喜欢的例子之一。
还有，嗯，
还必须对它们进行评估。
所以，
我们有一个智能体通过了可用性检查，它实际上是通过……
你只要放一个类似椅子的东西，或者一个箱子一样的东西。
比如，你把它放在那里，它就会告诉你可以走上楼梯，但这显然是不对的。
所以，我们确实需要一些测试，来检验一个世界是否真的像人们所期望的那样运作。
所以，回到我们一开始的问题。
所以，智能体正在改变3D公司应该开发什么。
呃，它们可以自己完成更多工作，也能让更好的模型发挥作用。
对我们来说，这意味着要帮助它们构建细节更丰富、规则更清晰，而且变化能够持续保留的世界。
所以，还有很多东西要做。
正因如此，我们才会觉得这段旅程格外令人兴奋。
我一开始提出的问题是：智能体对一家3D公司意味着什么？最后，我想留给大家一个问题：智能体对你们意味着什么？
那么，有什么是你一直想做，却因为没有团队或工具而从未尝试过的？
也许是你构思了多年的一款游戏。
也许是一个只有你自己才懂的奇妙小世界。
再试一次。
Eden Life 是开源的，Triple 也可以供你和你的智能体使用。
所以，
我们还有很多难题需要一起解决。
如果你感兴趣，想和我们一起解决这些问题，欢迎来找我们。
你一直在想象的那个世界，去把它创造出来吧。我叫 Gavin，来自 Vast。让我们一起做点有趣的东西。谢谢！

## English

Next, please welcome VAST’s head of strategy, Mr. Bao.
Please welcome Gavin Luo, VAST’s head of strategy, to share his insights on 3D—from 3D generation to continuously interactive world models.
Uh...
Hi, everyone. I’m Gavin.
So,
hello everyone, I'm Gavin from VAST, uh, the team behind Triple.
Uh, it's my absolute pleasure to be here.
Uh, I've learned so much from the talks yesterday and this morning, so big thank you to all the speakers.
Um, sharing such interesting, uh, ideas and perspectives.
Um, um, at Triple, we build, uh, AI that turns text and images, uh, into 3D models. So today I'd like to share a question.
Uh, we've been working through ourselves,
so what happened to a 3D company when an AI agent starts to build 3D, uh, scenes, uh, itself, and we had to ask that question this year, and it changed how we think about, um,
what to build next.
So let me show you, uh, where that question, uh, took us.
So, um,
um,
at VAST, so, um,
we built the AI behind Triple, so give you a text description or an image, and it creates a 3D model or character for your game,
uh, for example, or an, you know,
an object you can like 3D print.
And so today we serve tens of millions of creators across nearly 200, uh, countries and regions.
Um, behind it is like, uh, we have a research team, uh, we publish over 60 papers, uh, leading conferences,
um, and more than 50 open source projects.
Um, but creating individual objects, you're just only part of our ambition.
So we also want to help people build worlds they can actually interact with.
So let me show you a quick preview of that direction, then we'll go back to where the story started.
So, uh, this is Eden Life, part of our project Eden Work.
Uh, there are two things happening here.
Uh, look at the small window.
Uh, you can actually, uh, see that's what the game engine is rendering,
and also, uh, if you look at the main screen, uh, Eden Life takes that simple scene and generates the richer visuals you are seeing in the real time as you play.
So the game engine handles the rules, the movement, and the score.
Eden Life handles how the world looks. Uh, they work together.
Uh, the game responds to what you do, and AI generates what you see.
So here we go.
And this story behind it actually started like, uh, three years ago.
So.
At Seagraph 2023, uh, our CEO Simon showed this,
um, three staircase.
Um, first, uh, generate and asset an object, then build a a scene where things can happen, and eventually, uh, build worlds that keeps running for people and also for robots.
So that gives us a direction.
So three years we have made, um, progress and found some new surprises along the way.
So let me start with the objects.
So on the left, you can see, uh, is our open source model, uh, called Triple SR in early 2024.
Uh, you put one image in and you give you a like rough, uh, 3D shape.
On the right is Triple P2.
Uh, if you can look at the wire frame, you can see how much structure.
Uh, the model, um,
has learned.
So for an artist,
uh, those details matter.
So they affect how much work, uh,
comes after that generation.
So also,
um, here's one photo that turns into a mesh, a detailed sculpt.
And the texture you can zoom right into.
So look at the face, uh, imagine trying to really, you know, specify, um, every detail in code that likeness is something the model, you know,
learn from the data.
Then, um, then something happened.
So the coding agents actually got much better.
Um, and we'll have this new question, um,
so two days after,
uh, after GPT-6, Astra came out.
Um, our team actually started a group chat.
Uh,
it's called Did Astra Solve,
uh, 3D Today?
So you can imagine how, um, that failed, uh, to do a, you know, 3D company like us.
Uh, we had this one rule.
You can only post, uh, what you actually tried.
So, so, so nothing from Twitter, nothing from, uh, YouTube, nothing from Xiaohongshu, whatever.
So you have to try yourself, right?
So people started to asking, uh, agents to build scenes, uh, and sharing the results.
Uh, some of them are surprisingly good.
Um, so for example, this indoor scenes, they were built entirely in code.
So by agents, you know, tens of seconds and no AI-native, uh, 3D models like Triple was used.
So one of the researchers said, uh, I haven't found an indoor scene that has to use Triple.
Another college replied, honestly, it was a bit of a panic.
So fair enough.
So a lot of the, um,
room can be specified, the dimensions, the layout, the furniture, the agent was already good at turning things into code.
So we have to ask like, what should a 3D model do now?
And if the agents, um, either one calling it, what does that agent actually need from us?
So here is a useful division of labor we fund.
Uh, an agent can actually write a lot of, uh, what we can specify, put a door here, you know, make it open, keep the track of the score.
A model can actually, uh, learn details that are much harder to specify.
Uh, the face of the character, the shape of a creature, that gives the agent a powerful tool to work with.
And people are already using that combination.
So all in all is like, um, as I put it here, if you can describe it, an agent can write it, but you can only recognize it.
A model has to learn.
So that's where we come in.
So,
um, if you call SaaS, uh, talk yesterday,
uh, you have already met the creator behind this project.
So this is the little prince, uh, across the stars.
He built it in just 16 days using Cloud, Blender, and Triple.
What I love about this example is, um, how those tools came together.
Um, the agent helped build the game, and Triple helped build the 3D assets that brought into the, uh, the life.
So it's always nice, uh, to have your case study also on the speaker lineup.
Um, on the right-hand side, there's,
uh, one of our, um, uh, Japanese, uh, creators called Nano.
Um, it takes a drawing and turns into a character that can move.
These examples, you know, help us to see the opportunities more clearly as agents, uh, take on larger projects.
Uh, they need to, the assets to fill them, and once you have those assets, um,
here's come the next question. How do you make the whole world work?
So here comes the second part.
So a 3D asset is a none.
A world needs verbs,
opening a door, you know, move a chair, uh, put out a fire.
Now what could we and come back, uh, those changes should still be there.
That's the next step, um, on our staircase.
So a world that keeps track of what happened.
Um,
this, that's the idea behind Project Eden.
So keep the world state,
um, uh, explicit.
The program knows, um, what happens, you know, where the door is, where it is open or closed, and what happens when you walk through it.
Then let a, a learned model render what you see.
So you can change the camera or the visual style.
The state is still there, keeping track of the same world.
So here is what that lets us to do in the research preview.
So you put out a fire, it stays out.
Um, leave a mark on the wall, and someone who arrives later see it too.
And, uh, two players can look at the same race from different cameras,
and, uh, um, because both views come from the same state.
So now to actually play in a world like this,
uh, to keep, it has to keep up with you, that brought us to Eden Life.
So um,
so watch this, uh, submarine.
Um,
the small views shows the game program's,
uh, grey box output.
The min view is the Eden Life's rendering.
So the program decides whether the submarine has to reach, uh, the, the, uh, the treasure and where to, you know, pick it up.
Uh, Eden Life receives that unfolding scene and renders it.
So the game has a clear objective, and the visuals follow what actually happens in the program.
Um, here is the loop.
Uh, if you want to build with it, uh, a coding agent built a simple game and, um, you press a key,
uh, the game updates its state and renders a rough view, and it takes back that to that view, uh, a target, you know, first frame, and, uh, text prompt, uh, and generates the next frame.
So, uh, important, uh, events can also arrive as short text, uh,
descriptions.
Uh, you see the results, uh, act, and the loop continues.
You know, the useful part is the interface, you know, reference footage.
Um, it can come with a, uh, from a game engine, you know, an animation tool.
Um, or another program.
Uh, each game doesn't need its own consume state, or the interface to the model.
So,
uh, you know, like, uh, Eden Life generating chunks using the reference frames and, you know, received so far and, you know, flexible amount of history, and it keeps generating, um,
with that, uh, 5 billion model and our demo set up to reach, uh, 720p, uh, 24 frames.
So there's also offline mode for rendering existing footage,
and the detail method is, and the benches are in the, um, paper we, we just published. Right.
So um,
here is also some examples.
Um,
like, keep the layout and the motion, you know, change the look that opens up the game, um, previews, uh, different treatments of animation and, uh,
um, you know, rerendering the, uh, real footage.
So, so in the game examples, the program still owns the score, changing the style doesn't change the, uh, you know, who got hit.
So the, the same ideas, uh, take us into another direction.
And that is, um, robotics, like physical accuracy.
So in the inset, um, a,
a person is handling the object.
In the min view, Eden Life replaces the hand with the robotic arms.
While keeping the motion and scene layout that gives us a way to explore, um, visual variations of a real demonstration.
Uh, we still need to test, uh, the physical accuracy and the usefulness for our robotic learning, but longer terms, I think, um, we want the environments and, you know, the robots can act.
So observe the consequences and try again,
and that's kind of like the third step, uh, or the third staircase we're working towards.
So,
uh, so Eden Life is open source.
It's under Apache 2.0.
So the model weights and the streaming interface coding and, uh, uh, you can take this part and build on it.
And, uh, you know, if you actually try it, uh, we'd love to hear, uh, where it breaks, you know, uh, what are the success, uh,
what the failures are.
Um, you know, cool.
Um, so after all that, uh, introduction, I think there's, uh, also plenty left to solve.
Um, if you think about world models, um, the things that we are trying to explore.
So, um, for example, um, like a character can come back into a view with a detail that has drifted.
So we need better memory.
Um, users, uh, need more control, uh, over what each grey box becomes.
So, so at longer terms, um, we need more control, you know, also the state transitions also involve, uh, very important.
And on the right-hand side,
uh, this one is one of my favorites,
and there's, um,
they have to be evaluation.
So,
so one of, uh, the, uh, our agent actually passed, uh, workability check, uh, by actually,
you just put, um, kind of like a chair or like a box-like kind of like state, uh, uh, uh, a box.
Like, you put it there, and then actually it tells you that you can walk up to the stairs, which is definitely not correct.
So we really need tests that capture, uh, what people actually mean by a world that works.
So back to the question, uh, we start with.
So agents are changing what 3D company should build.
Uh, they can do more of the work themselves, and they can put better models, um, to work too.
For us, that means helping them build worlds with richer detail, um, clear rules, and changes that last.
So there's a lot left to build.
So that's what makes us and makes this journey very exciting.
So, um, I started a question about, uh, what agents mean for, for a 3D company, and let me leave you with a question about what they mean for you.
So, um, what do you have to want it to build, but never had the team or the tools to attempt?
So maybe it's a game you have been thinking about for years.
Uh, maybe it's a strange little world that only makes sense to you.
Try it again.
So, uh, Eden Life is open source, and Triple is there for your agent to use and for you to use.
So,
and there are still plenty of hard problems for us to solve together.
Um, if you're interested, if you want to work on those problems, with us, you can come and find us.
Um, the world you have been imagining, uh, you should build it. So, uh, my name's Gavin. I'm from Vast. Uh, let's build something fun. Thank you.

## 原文 Original

嗯，下面我们请有请 VAST 的战略负责人 保持。
邀请呃，VAST 的战略负责人 Gavin 呃，Gavin 罗老师来给我们分享一下 3D 深从 3D 生成到持续可交互的世界模型。
呃，
哎，大家好，我是 Gavin，对啊。
So,
hello everyone, I'm Gavin from VAST, uh, the team behind Triple.
Uh, it's my absolute pleasure to be here.
Uh, I've learned so much from the talks yesterday and this morning, so big thank you to all the speakers.
Um, sharing such interesting, uh, ideas and perspectives.
Um, um, at Triple, we build, uh, AI that turns text and images, uh, into 3D models. So today I'd like to share a question.
Uh, we've been working through ourselves,
so what happened to a 3D company when an AI agent starts to build 3D, uh, scenes, uh, itself, and we had to ask that question this year, and it changed how we think about, um,
what to build next.
So let me show you, uh, where that question, uh, took us.
So, um,
um,
at VAST, so, um,
we built the AI behind Triple, so give you a text description or an image, and it creates a 3D model or character for your game,
uh, for example, or an, you know,
an object you can like 3D print.
And so today we serve tens of millions of creators across nearly 200, uh, countries and regions.
Um, behind it is like, uh, we have a research team, uh, we publish over 60 papers, uh, leading conferences,
um, and more than 50 open source projects.
Um, but creating individual objects, you're just only part of our ambition.
So we also want to help people build worlds they can actually interact with.
So let me show you a quick preview of that direction, then we'll go back to where the story started.
So, uh, this is Eden Life, part of our project Eden Work.
Uh, there are two things happening here.
Uh, look at the small window.
Uh, you can actually, uh, see that's what the game engine is rendering,
and also, uh, if you look at the main screen, uh, Eden Life takes that simple scene and generates the richer visuals you are seeing in the real time as you play.
So the game engine handles the rules, the movement, and the score.
Eden Life handles how the world looks. Uh, they work together.
Uh, the game responds to what you do, and AI generates what you see.
So here we go.
And this story behind it actually started like, uh, three years ago.
So.
At Seagraph 2023, uh, our CEO Simon showed this,
um, three staircase.
Um, first, uh, generate and asset an object, then build a a scene where things can happen, and eventually, uh, build worlds that keeps running for people and also for robots.
So that gives us a direction.
So three years we have made, um, progress and found some new surprises along the way.
So let me start with the objects.
So on the left, you can see, uh, is our open source model, uh, called Triple SR in early 2024.
Uh, you put one image in and you give you a like rough, uh, 3D shape.
On the right is Triple P2.
Uh, if you can look at the wire frame, you can see how much structure.
Uh, the model, um,
has learned.
So for an artist,
uh, those details matter.
So they affect how much work, uh,
comes after that generation.
So also,
um, here's one photo that turns into a mesh, a detailed sculpt.
And the texture you can zoom right into.
So look at the face, uh, imagine trying to really, you know, specify, um, every detail in code that likeness is something the model, you know,
learn from the data.
Then, um, then something happened.
So the coding agents actually got much better.
Um, and we'll have this new question, um,
so two days after,
uh, after GPT-6, Astra came out.
Um, our team actually started a group chat.
Uh,
it's called Did Astra Solve,
uh, 3D Today?
So you can imagine how, um, that failed, uh, to do a, you know, 3D company like us.
Uh, we had this one rule.
You can only post, uh, what you actually tried.
So, so, so nothing from Twitter, nothing from, uh, YouTube, nothing from Xiaohongshu, whatever.
So you have to try yourself, right?
So people started to asking, uh, agents to build scenes, uh, and sharing the results.
Uh, some of them are surprisingly good.
Um, so for example, this indoor scenes, they were built entirely in code.
So by agents, you know, tens of seconds and no AI-native, uh, 3D models like Triple was used.
So one of the researchers said, uh, I haven't found an indoor scene that has to use Triple.
Another college replied, honestly, it was a bit of a panic.
So fair enough.
So a lot of the, um,
room can be specified, the dimensions, the layout, the furniture, the agent was already good at turning things into code.
So we have to ask like, what should a 3D model do now?
And if the agents, um, either one calling it, what does that agent actually need from us?
So here is a useful division of labor we fund.
Uh, an agent can actually write a lot of, uh, what we can specify, put a door here, you know, make it open, keep the track of the score.
A model can actually, uh, learn details that are much harder to specify.
Uh, the face of the character, the shape of a creature, that gives the agent a powerful tool to work with.
And people are already using that combination.
So all in all is like, um, as I put it here, if you can describe it, an agent can write it, but you can only recognize it.
A model has to learn.
So that's where we come in.
So,
um, if you call SaaS, uh, talk yesterday,
uh, you have already met the creator behind this project.
So this is the little prince, uh, across the stars.
He built it in just 16 days using Cloud, Blender, and Triple.
What I love about this example is, um, how those tools came together.
Um, the agent helped build the game, and Triple helped build the 3D assets that brought into the, uh, the life.
So it's always nice, uh, to have your case study also on the speaker lineup.
Um, on the right-hand side, there's,
uh, one of our, um, uh, Japanese, uh, creators called Nano.
Um, it takes a drawing and turns into a character that can move.
These examples, you know, help us to see the opportunities more clearly as agents, uh, take on larger projects.
Uh, they need to, the assets to fill them, and once you have those assets, um,
here's come the next question. How do you make the whole world work?
So here comes the second part.
So a 3D asset is a none.
A world needs verbs,
opening a door, you know, move a chair, uh, put out a fire.
Now what could we and come back, uh, those changes should still be there.
That's the next step, um, on our staircase.
So a world that keeps track of what happened.
Um,
this, that's the idea behind Project Eden.
So keep the world state,
um, uh, explicit.
The program knows, um, what happens, you know, where the door is, where it is open or closed, and what happens when you walk through it.
Then let a, a learned model render what you see.
So you can change the camera or the visual style.
The state is still there, keeping track of the same world.
So here is what that lets us to do in the research preview.
So you put out a fire, it stays out.
Um, leave a mark on the wall, and someone who arrives later see it too.
And, uh, two players can look at the same race from different cameras,
and, uh, um, because both views come from the same state.
So now to actually play in a world like this,
uh, to keep, it has to keep up with you, that brought us to Eden Life.
So um,
so watch this, uh, submarine.
Um,
the small views shows the game program's,
uh, grey box output.
The min view is the Eden Life's rendering.
So the program decides whether the submarine has to reach, uh, the, the, uh, the treasure and where to, you know, pick it up.
Uh, Eden Life receives that unfolding scene and renders it.
So the game has a clear objective, and the visuals follow what actually happens in the program.
Um, here is the loop.
Uh, if you want to build with it, uh, a coding agent built a simple game and, um, you press a key,
uh, the game updates its state and renders a rough view, and it takes back that to that view, uh, a target, you know, first frame, and, uh, text prompt, uh, and generates the next frame.
So, uh, important, uh, events can also arrive as short text, uh,
descriptions.
Uh, you see the results, uh, act, and the loop continues.
You know, the useful part is the interface, you know, reference footage.
Um, it can come with a, uh, from a game engine, you know, an animation tool.
Um, or another program.
Uh, each game doesn't need its own consume state, or the interface to the model.
So,
uh, you know, like, uh, Eden Life generating chunks using the reference frames and, you know, received so far and, you know, flexible amount of history, and it keeps generating, um,
with that, uh, 5 billion model and our demo set up to reach, uh, 720p, uh, 24 frames.
So there's also offline mode for rendering existing footage,
and the detail method is, and the benches are in the, um, paper we, we just published. Right.
So um,
here is also some examples.
Um,
like, keep the layout and the motion, you know, change the look that opens up the game, um, previews, uh, different treatments of animation and, uh,
um, you know, rerendering the, uh, real footage.
So, so in the game examples, the program still owns the score, changing the style doesn't change the, uh, you know, who got hit.
So the, the same ideas, uh, take us into another direction.
And that is, um, robotics, like physical accuracy.
So in the inset, um, a,
a person is handling the object.
In the min view, Eden Life replaces the hand with the robotic arms.
While keeping the motion and scene layout that gives us a way to explore, um, visual variations of a real demonstration.
Uh, we still need to test, uh, the physical accuracy and the usefulness for our robotic learning, but longer terms, I think, um, we want the environments and, you know, the robots can act.
So observe the consequences and try again,
and that's kind of like the third step, uh, or the third staircase we're working towards.
So,
uh, so Eden Life is open source.
It's under Apache 2.0.
So the model weights and the streaming interface coding and, uh, uh, you can take this part and build on it.
And, uh, you know, if you actually try it, uh, we'd love to hear, uh, where it breaks, you know, uh, what are the success, uh,
what the failures are.
Um, you know, cool.
Um, so after all that, uh, introduction, I think there's, uh, also plenty left to solve.
Um, if you think about world models, um, the things that we are trying to explore.
So, um, for example, um, like a character can come back into a view with a detail that has drifted.
So we need better memory.
Um, users, uh, need more control, uh, over what each grey box becomes.
So, so at longer terms, um, we need more control, you know, also the state transitions also involve, uh, very important.
And on the right-hand side,
uh, this one is one of my favorites,
and there's, um,
they have to be evaluation.
So,
so one of, uh, the, uh, our agent actually passed, uh, workability check, uh, by actually,
you just put, um, kind of like a chair or like a box-like kind of like state, uh, uh, uh, a box.
Like, you put it there, and then actually it tells you that you can walk up to the stairs, which is definitely not correct.
So we really need tests that capture, uh, what people actually mean by a world that works.
So back to the question, uh, we start with.
So agents are changing what 3D company should build.
Uh, they can do more of the work themselves, and they can put better models, um, to work too.
For us, that means helping them build worlds with richer detail, um, clear rules, and changes that last.
So there's a lot left to build.
So that's what makes us and makes this journey very exciting.
So, um, I started a question about, uh, what agents mean for, for a 3D company, and let me leave you with a question about what they mean for you.
So, um, what do you have to want it to build, but never had the team or the tools to attempt?
So maybe it's a game you have been thinking about for years.
Uh, maybe it's a strange little world that only makes sense to you.
Try it again.
So, uh, Eden Life is open source, and Triple is there for your agent to use and for you to use.
So,
and there are still plenty of hard problems for us to solve together.
Um, if you're interested, if you want to work on those problems, with us, you can come and find us.
Um, the world you have been imagining, uh, you should build it. So, uh, my name's Gavin. I'm from Vast. Uh, let's build something fun. Thank you.
