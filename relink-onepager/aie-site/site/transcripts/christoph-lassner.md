# 世界模型的分类
# Taxonomy of World Models

讲者 Speaker：Christoph Lassner
时间 Time：2026-11-06 10:02–10:23（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

嗯，下面呢，就让我，呃，下面呢，我将有、有请，呃，今天第二天我们大会的开场嘉宾 Chris，
他也是我一个非常好的朋友。
他是 World、World Labs 的联、联合创始人，来为我们今天开、开场。
接下来，让我们热烈欢迎 World Labs 的联合创始人、也是我的好朋友 Chris，为我们带来开场主题演讲。
大家好。
我是克里斯。
很高兴来到这里，现场气氛真棒。
过去几天过得特别开心。
能和大家交流，真是太开心了。
今天，我想把“世界模型”这个概念讲清楚，让大家更容易理解和使用。
大家现在看到的，是 Atlas 模型生成的一个世界模型。
它来自 World Labs。
不过，如今“世界模型”这个词不仅出现在图形学、机器人和视频生成领域，也出现在生物学、化学、企业软件等许多领域。
这些系统彼此差别很大。
我会提出一套术语和框架，帮助大家比较这些系统能表征什么、我们能要求并期待它们做什么，以及它们未来如何服务于智能体工作流程，乃至更广泛的应用。
先做个简短的介绍。
嗯，我的研究背景主要在机器学习、
计算机视觉和计算机图形学的交叉领域。
我的研究还涉及其他领域，不过与今天的话题特别相关的是，
我做过三维重建和渲染方面的研究，这里展示的是我此前的一些学术成果。
其中包括重建物体的物理属性，让它们能够用于仿真。比如右上角那个人的头发，
以及下方中间那些毛绒玩具的材质。
所以，这些工作的共同点是理解事物，从而根据观测重建它、渲染它，并与它交互。
这些正是如今需要借助世界模型来解答的一些关键问题。
这样的研究背景促使我在2024年初与李飞飞共同创立了 World Labs。
以及贾斯汀·约翰逊和本·米尔登霍尔，旨在推动空间智能的发展。
大家现在看到的这些世界，是由我们首个公开发布的模型及产品 Marble 生成的。
只需输入文字、图像、深度信息或视频，它就能生成可供探索、自由漫游、编辑和渲染的三维世界。
一个世界模型。
今年早些时候，
嗯，我骑电动滑板车时出了事故。
骑这种车一定要小心。
嗯，我的脖子，呃，
我的手臂、几根肋骨和面部都发生了骨折，还患有脑震荡。嗯，所以我暂时放下了在 World Labs 的日常工作，过去几个月一直专心休养。
所以从那以后，我就不再参与公司的日常工作了。
哇！我们开始吧。
嗯，
今天我仅以个人身份发言。
希望以后演讲时，我再也不用展示这么触目惊心的照片了。
嗯，
不过，这是我康复后第一次公开演讲。能重新站在这里，和大家探讨宏大的构想，我特别兴奋。
好了。
最近我逐渐恢复活动，拜访了许多创业者，反复听到“世界模型”这个词，但每个人对它的用法都很不一样。
感觉有点像这样。
嗯，Billa Wal 又恰逢其时地发了这条推文。呃，就是今年八月份的事。嗯，我找找看。
我想翻页器是……呃，我看看。不是，先回到上一页。
好。
找到了。现在再按一下。好。这是今年八月的事。
嗯，我在 World Labs 的朋友们今年夏天发了一篇博客文章，介绍什么是世界模型。
杨立昆最近也谈到了这个话题。
所以，当孟颖邀请我来这里演讲时，
我觉得现在正是时候，来看看这些想法和分类有哪些共通之处，以及不同模型之间的哪些差异真正重要。
所以，听完这场报告，大家不仅能更清楚地理解这些方法，也能了解世界模型未来可能的发展方向。那么，什么是世界模型呢？
在强化学习中，
世界模型就是描述世界如何运作的模型。
所以，对智能体来说，一个很重要的问题是：如果我采取某个行动，接下来会发生什么？
如果我推一下这个杯子，它可能会往哪里移动？
如果我在这里转弯，可能会看到什么？
这是强化学习中一个非常重要的问题，而“世界模型”这个术语在现代人工智能中的用法正是源于强化学习。
它完全不要求这种表征必须是视觉形式的。
核心思想是：我们有一种内部表征，可以用它来推理当前观察之外的情况。接下来我们会讲得更具体一些。
这是。
一个经典且相当通用的强化学习智能体在部分可观测环境中采取行动的流程。
环境有一个状态，呃，但智能体只能接收到观测信息，而这些信息只揭示了状态的一部分。
状态估计器将这些观测与先前的信念状态以及刚刚执行的动作结合起来。
它会更新对当前可能发生的情况的判断。
然后，策略会根据这一判断来选择动作。
现在，别太纠结于智能体或系统的这种具体实现方式。
我只是用它举个例子，来说明世界模型有哪些用途。
那么，这里的世界模型在哪里呢？
它以隐含的方式参与了这一过程。
了解世界如何变化、观测信息如何产生，有助于状态估计器发挥作用。
无论具体如何实现，同样的知识也能在制定策略时支持规划。
由此可见，世界模型不仅能支持智能体的多种实现方式，还能用于强化学习之外的场景。
事实证明，理解和推理世界非常有用，尤其是能够预测那些当前观测不到的事物。
但这仍然给世界模型在这里究竟能发挥什么作用，留下了很大的空间。
这就启发我们按功能对世界模型进行分类，而这正是我在 World Labs 的朋友们今年夏天撰文探讨的内容。
我们用这种功能分类法来分析具体的世界模型能做什么。
例如，
渲染会生成观测结果。
从这里我会看到什么？
模拟会生成一种可能的世界状态的表征。
如果我推一下这个杯子，会发生什么？
嗯，规划会生成行动方案。
我该怎么做才能把它拿起来？
一个世界模型可以实现所有这些功能，也可以只实现其中一部分，甚至一个都不实现。
反过来却不成立：一个模型支持其中某项功能，并不意味着它就是世界模型。
这只是帮助我们根据模型的功能，更清楚地对它们进行分类。
而且，这并不是一份详尽的能力分类。
这三种操作与智能体和世界的交互循环直接相关，但我们能提出的问题远不止这些。
或者说，我们利用世界模型能够进行的计算也远不止这些。
我认为。
这些操作都围绕着智能体对其所处并采取行动的世界的表征展开。
渲染告诉我们可能会观察到什么。
模拟让我们能够探索各种可能的后果。
规划根据目标来选择行动。
它们可以共用同一个底层模型，
也可以由多个模型分别承担。
我们用来实现这一智能体循环的世界模型，可以是一个，也可以是多个。
现在，结合这些补充知识和分类，我们再来看看最初的问题：什么才算世界模型？看看能得出什么结论。
我只是在整场演讲中用这个有趣的梗做个引子，并拿这些模型来举例。
当然，这套方法也适用于其他情况，但我们可以先给这些例子分分类。
首先，从强化学习的角度来看，什么是世界模型？
哎呀。
好了。
我们采取宽松一点的标准：只要在某一种具体实现中符合条件，就算它是世界模型。
先问大家一个小问题。
大家觉得，大语言模型是不是，或者能不能成为描述世界如何运作的模型？
我就想看看有多少人举手。
觉得这有可能是真的，请举手？
哦，看来大家要么还是很悲观，要么还没睡醒。让我看看。
这、这是怎么回事？
好吧，我只看到几个人举手。
我会坚定地认为，大语言模型绝对可以算作一种描述世界如何运作的模型，对吧？
它可以描述世界如何运作。它不一定要把世界呈现出来，但可以描述它，你也可以借助它来推理。所以这一项可以打个勾。
嗯，
那么，SLAM 指的是空间定位与建图，对吧？
比如说，
这算是一个描述世界如何运作的模型吗？
对吧？
我想再请大家快速举个手，确认一下大家都还醒着。
是的。
好。
好。对，对，对。
好，我看到更多人举手了。
我也同意。
嗯，那我们可以继续探讨这个问题，把所有模型都过一遍：哪些模型符合这一点呢？
在右下角这里，我们有……
这是大卫·哈恩和施密德胡伯提出的“世界的心智模型”，所以这一点也成立。
我们还有三维高斯泼溅技术。
这一点我们可以再多谈谈。
嗯，这一点也成立。我们还有视频生成、谷歌地图和 Jetbal。好，我看一下。
嗯。
我的翻页器不太灵。
也许我们可以……好，我们马上换一下。抱歉。
谢谢。
太好了。
好的。
好了，可以了。
这个用起来非常顺手。
嗯，我们发现，所有这些模型实际上都符合要求。
我觉得有个特别有意思的例子是谷歌地图。我们可以稍微展开聊聊：为什么说它是一个世界模型？
它是在模拟世界如何运作吗？
仔细想想就会发现，答案是肯定的。
你可以打开地图。
它是一个很出色的信息聚合工具。
它有多个组件负责接收数据，再将这些数据整合成对现实情况的判断。这样一来，你显然就能规划行程，对吧？你可以……
你还可以进行更复杂的……
预测。好。
好，这一点我们现在也说清楚了。
那么下一个问题是……哦。
好的。
哦。
我怎么往回翻了？为什么会往回翻？
好的。
这样，所有模型的这一项就都完成了。
那么下一个问题是：这在我们的分类体系中属于哪一类，对吧？
嗯，我们来快速看一下这些。
再说一次，对于大语言模型来说，它能正确渲染吗？
它能模拟吗？
还是说它能制定计划？
同样，我这里采取比较乐观的看法：只要有任何一个大语言模型能完成这些操作，我们就能在对应的项目上打勾吗？
我们认为，大语言模型不是视觉模型，所以无法渲染，但它完全可以模拟世界，并推演它对世界的理解。
而且它绝对可以帮你制定计划。
嗯，我们还可以接着逐一来看。
分析所有这些模型，看看它们目前发展到了什么程度。
而且它……
结果发现，这些模型都实现了其中的某些操作，而我们也建立了一套分类框架，来分析它们可能在做什么。
好。
所以这个方法奏效了。
不过，不知为何，
但总觉得我们还是把截然不同的东西混在一起了，对吧？
比如，我们把谷歌地图和作为算法的 SLAM 混为一谈了。
所以，嗯，
我们来看看，过去几周社区还把哪些东西称为“世界模型”。
我们可以看到。
就是这个。
有很多。
而且，这显然已经超出了我们目前对“世界模型”的理解范畴。
那么，我们该如何理解这一切呢？
这里有 CRM，还有世界模型工程这一领域，
还有各种接口，以及人类细胞的世界模型。接下来我们逐一拆解。
显然，我们需要区分世界模型所描述的领域。
空间世界、CRM 或界面等数字领域，与人类细胞模型这类专门的推理领域之间，存在巨大的差异。
我们还能想到其他维度，比如规模，
以及分辨率，
还有覆盖范围。
这些方面我也准备了一些例子。
比如，就规模和分辨率而言，我们考察的空间或时间范围有多大？
单个房间和整个星球带来的问题截然不同。
这是 livex.earth 上周二的实时模型，正中央就是上海。
嗯，它模拟了地球上从卫星到天气的各种情况。
它的尺度与城市或房间的局部模型截然不同。
除此之外，它符合我们对世界模型的定义，也能为在这一空间内采取行动提供很有价值的预测信息。
覆盖范围：模型涵盖哪些相关部分和变量？
包括目前尚未观测到的事物。
这就是这个路口示例背后要探讨的问题。
这是我用 Kling 4.0 制作的视频。镜头在一个生成的路口四处移动，却发现每个方向都是红灯。
这里的关键是：换到初始视角以外的其他视角后，模型还能正确判断交通信号灯的状态吗？
也就是说，它能持续模拟这些信号灯，并正确更新它们的状态吗？
对某些应用来说，单帧画面在局部看起来自洽，可能只是需求的一部分；但对另一些应用来说，这可能已经完全足够。这就是这一维度所考察的内容。
这样一来，我们就有了一套分类框架，能更好地理解和梳理我们所讨论的世界模型，尤其是人工智能和强化学习语境下的世界模型。
所以，世界模型是一种预测世界如何运作的模型，
以及定义域内的一组函数。
X，其尺度为 A、分辨率为 B、覆盖范围为 C。
那么现在。
我们可以再来看一看这张图里的所有模型。
现在我们发现，如果把这些额外的问题也考虑进去，就能很好地区分这些模型，也能更清楚地理解它们各自的发展方向。
现在我们就可以这么做。我也会把之前的推文调出来。
如果看这些推文，你会发现其中大多数说的都是强化学习意义上的世界模型，
无论是用于用户界面，还是用于人类细胞。
不过，也有一些仍然采用不同的用法。
那这些又该怎么处理呢？
如果还想区分这些模型，我们可以把它们分为预测型模型和描述型模型。
纯粹的描述型模型涵盖的范围很广，比如数据库，甚至可能远远超出人工智能和强化学习的应用场景。
所以，在这次演讲中，我就不再深入探讨这个方向了。
不过，这样我们就得到了一套分类体系，能够涵盖相当广泛的领域。
它是一个很有用的工具，能帮你快速判断眼前的模型属于哪一类，以及它是否适合你的目标和任务。
好。
接下来，我会继续讨论人工智能和强化学习中的预测型世界模型。
展望未来，我想在现有基础上做一点推演。
借用伊利亚的话，让我们一起稍微感受一下通用人工智能吧。
那么，我的……
我的核心观点是：世界模型将决定智能如何与我们的世界交互。
世界模型决定了智能体如何探索、理解并与特定领域互动。
世界模型还能让智能体提出有价值的问题，并思考行动可能带来的后果。
操作。
世界模型是抽象推理与行动、感知空间之间的接口。
智能体可以查询世界模型，获得预测结果。
反过来，世界模型也能帮助智能体理解观测结果、规划行动。让我们回到刚才用来说明问题的智能体循环。
这就是我们熟悉的典型循环。
现在，随着智能水平的提升，我们需要更大的空间。
随着通用智能体推理和多模态模型的发展，它们可以充当连贯的长期系统的组成部分。
如果你不熟悉系统一和系统二的区别：这是借鉴认知心理学提出的类比，用来描述更高层次的……
系统二负责较慢的推理，系统一负责实时感知与控制；有时还会进一步延伸出负责控制的系统零。
因此，智能体的长期身份认知、目标设定和推理都由系统二负责。
下层循环现在可以成为系统一模块，甚至可以针对特定领域进行专门设计。
它利用世界模型持续估计当前情境，并指导该领域中的行动。
两者之间的衔接同样重要。
系统二的推理需要考虑系统一循环当前对情境的判断，包括相关的不确定性或行动失败的信息，然后据此制定或调整能够实时执行的策略。
我们还可以将其扩展到多个领域，让智能体同时通过多个界面开展工作。
所以，这些是双领域模块。
嗯，
其中一个模块可以利用视觉、触觉和运动能力来处理物理交互。
嗯，另一个模块则可以借助语言和工具处理数字化工作流程。
大型多模态模型能够跨多个不同领域进行推理。
所以，每个模块可能都有自己的世界模型。重申一下，这只是示意。
它当前的认知表征了该领域的状态；估计过程会更新这一认知，策略则负责选择行动。
领域模块承担这些职责。
它不只是世界模型本身。
所以，这只是一个可以进一步扩展的例子。
嗯，你可以设想其他领域也有相应的模块，每个模块都有适合该领域的表征方式和操作。
因此，当任务需要跨领域推理或解决冲突时，自然就该由系统二运用更高层次的推理来处理。
这里我暂不限定具体的协调机制。
另外，也请把这个具体实现视为一个示例。
这些框主要说明各部分的职责。
所以，在一个通过学习构建的系统中，
其中一些模块可能共享参数，或者存在于同一个网络中。
所以，这只是一种可能的组织方式，而不是智能系统必须采用的架构。
嗯，不过，这个例子说明了世界模型能够极大地提升智能体工作流程的能力。
世界模型将决定智能如何与世界交互。
在某些领域，我们已经相当了解其中的表征方式和运作机制。
但在许多其他领域，最令人期待的探索仍在前方。
举个例子：一个关于心智的世界模型会是什么样的？
一个人相信什么，又需要什么？
有了这样的理解，我们怎样才能更好地沟通、相互支持？
这能实现深层次的对齐吗？
如何让人与人工智能在未来更好地协作、共处，是一件让我深受鼓舞的事。如果你也想研究这些问题，欢迎来聊聊。
非常感谢。

## English

And now, please welcome Chris, our opening speaker for day two of the conference.
He’s also a very good friend of mine.
He’s the co-founder of World Labs, and he’ll kick things off for us today.
Uh, next, le-let's give a warm welcome to, to, to Chris, who is the co-founder of World Labs, who is also a dear friend of mine, to kick us off with his key keynote speech.
Hi, everyone.
Um, I'm Chris.
Uh, it's fantastic to be here. Such great energy.
It's been incredibly fun the last days, um,
to, to, uh, interact with everyone.
Today, I want to make the term "world model" clearer to use.
What you see here is a world model generation from the Atlas model,
from World Labs.
But the term "world model" now appears not only in graphics, robotics, and video generation, but also biology, chemistry, business software, and many other places.
Those systems are very different.
I will give us a vocabulary and system for comparing what they represent, what we can ask and expect them to do, and where they might evolve for agentic workflows and beyond.
A very brief intro.
Um, my background is in the intersection of machine learning,
computer vision, and computer graphics.
Among other things, but particularly relevant, uh, for today,
I worked on 3D reconstruction rendering and those are some examples of my prior academic work.
This includes reconstructing the physical properties of things so that they are ready for simulation, um, for example, for the hairs on the person in the upper right,
and materials of the plushies in the bottom center.
So the common thread here is understanding something so that we can recover it from observations, render it, and interact with it.
Those are some of the questions that are now key to answer with world models.
This background led me to co-fund World Labs in early 2024 with Fei-Fei Li,
Justin Johnson, and Ben Mildenhal to expand spatial intelligence.
What you see here are worlds generated by our first public relea-released model and product, Marble.
Given text, image, depth, or video, it produces navigable, editable, and renderable 3D worlds you can explore.
A world model.
Earlier this year,
um, I had an e-scooter accident.
Please be careful with these things.
Um, with a neck, uh,
arm, several rib, and facial fractures and concussion, um, I took a step back from my active role at World Labs and spent the last months focusing on recovery.
So since then, I do not hold an active role, uh, I don't do not hold an active role with a company anymore.
Whoop. And here we go.
Um,
and I'm speaking in a personal capacity today.
Hopefully, I will never show such an intense picture in a talk again.
Um,
but this is my first public talk since my recovery, and I'm super excited to be back and to be talking about ambitious ideas again.
All right.
So as I became more active again recently, I visited many founders and kept hearing the term "world model," but used very differently.
It felt a little bit like this.
Um, Billa Wal tweeted this tweet right in time again. Uh, this was just in August. Um, let's see here.
I think the clicker is, is, uh, let me see here. Not let's go back.
Okay.
There it is. And now once again. Great. So this was just in August.
Um, my friends at World Labs had released a blog post about what world models are in the summer,
and Yann LeCun also recently talked about it.
So when Meng Ying invited me to speak here,
it felt really timely to have a look at what all these ideas and taxonomies have in common and where the differences between models really matter.
So by the end of the talk, we will not only have a good idea of how to think about these methods, but also where world models may be headed and evolve. So what is a world model?
In reinforcement learning,
a world model is a model of how a world behaves.
So for an agent, a very useful question is, what happens next if I act?
If I push this cup, where might it move?
If I take this turn, what might I see?
That is a really important question in RL, where the modern use of the term in AI originated.
It does not require the representation to be visual at all.
The common idea is that we have an internal representation we can use to reason about something beyond the current observation. And we'll get more concrete.
This is.
A classical and fairly general RL agent process for acting in a partially observable environment.
The world has a state, um, but the agent receives ob-observations only that reveal only a part of it.
The state estimator combines those observations with its previous belief and the action it just took.
It produces an updated belief about what might be happening.
The policy then uses that belief to choose an action.
Now, don't get hung up on this specific implementation of an agent or a system.
I use it only as an example to illustrate the use cases for a world model.
So where is the world model here?
It contributes implicitly to this process.
Knowledge of how the world changes and how observations arise can support the state estimator.
However, that is implemented, and the same knowledge can support planning when we compute a policy.
You can see how a world model supports many possible implementations of the agent as well as use cases beyond RL.
Turns out it's really, really helpful to reason about the world and, in particular, being able to make predictions about things that are not currently observed.
But that le- still leaves so much flexibility in what a world model could actually do here.
That suggests a functional taxonomy, and that's what my friends at World Labs wrote about this summer.
We use that functional taxonomy to see what a specific world model does.
For example,
rendering produces observations.
What would I see from here?
Simulation produces a representation of a possible world state.
What would happen if I pushed the cup?
Um, planning produces actions.
What should I do to pick it up?
A world model can implement all of these functions or any subset, including none.
The inverse is not true only because a model supports one of these functions does not mean that it is a world model.
It just helps us to categorize models better by what they do.
And this is inexpensible taxonomy of capabilities.
These three operations connect directly to the agent world loop, but they do not exhaust the questions we can ask.
Or the computations we can perform using a world model.
I think.
These operations around the agent's representation of the world it acts in.
Rendering tells us what we might observe.
Simulation lets us explore consequences.
Planning uses an objective to choose behavior.
They can share the same underlying model,
or be spread across multiple models.
The world model, or world models, we use to implement this agentic loop.
So let's revisit our initial question on what constitutes a world model, armed with this additional knowledge and taxonomy, and see where it gets us.
I'm just using the, the fun meme as, um, a little hook throughout the talk, and the models as examples here.
So obviously, this works for things beyond this, but we can categorize these.
So first, what is a world model in the RL sense?
We oop.
Here we go.
We'll use an optimistic stance and let anything qualify that qualifies in one particular implementation.
So quick question to you all.
Who thinks that an LLM is or can be a model of how a world behaves?
I just want to see a quick show of hands.
Who thinks that that could be true?
Oh, people are still either very pessimistic or still sleepy. Let's see.
What's, what's going on here?
Okay, I only see a couple hands.
I, I would, I would very much argue that an LLM absolutely can, um, qualify as a model of how a world behaves, right?
Like, you can, you can it can describe that. It doesn't have to, like, render it, but it can describe that, and you can reason with it about it. So we get a check mark here.
Um,
now, SLAM is spatial localization and mapping, right?
Like,
is that a model of how a world behaves,
right?
I want one more quick show of hands, just making sure everybody is, uh, is, is alive here.
Yes.
Okay.
Okay. Yeah, yeah, yeah.
Okay, I see, I see more hands,
and I, I would, I would agree.
Um, so now we can continue asking this question, right, and, like, going, going around for all models. Like, which, for which one is that true, right?
We have here in the bottom right, um,
this is the mental model of the world, uh, of the world, um, proposed by David Hahn and Schmidt Huber, um, and so that is true.
We have Fidi Gaussian splatting.
We can, we can talk about that a little bit more.
Um, that will also be true. Um, we have video generation, Google Maps, and Jetbal. Okay. Let me see here.
Hmm.
My clicker is not working great.
Maybe we can all right. We'll, we'll swap that real quick. Sorry.
Thank you.
Perfect.
Okay.
All right. Here we are.
And this works wonderful.
Um, and we find that, um, all of these actually mo- uh, all of these models actually qualify.
It's, I think, you know, one, one of the interesting ones, for example, is Google Maps to discuss a little bit more, like, why would that be a world model?
Is it a model of how the world behaves?
And it turns out if you think about it, yes, absolutely.
You can, you can go on maps.
It's a, it's a great aggregator.
It has multiple components that ingest data, uh, that, again, get reconciled to a belief, and that you can obviously plan your trip, right, and you can go, you can go,
and you can, you can make advanced, um,
estimates. Okay.
So now we got that checked off.
So the next question oop.
Okay.
Oh.
I'm, I'm going backwards here. Why am I going backwards?
Okay.
So we got this checked off for all models.
So now the next question is, how does this fit in our taxonomy, right?
Um, so let's have a look at these real quick.
Again, for an LLM, does it render?
Does it simulate?
Or does it plan?
Again, I'm using an optimistic stance here and say, if any LLM can do these operations, does it check off these check marks?
And we figure out for an LLM, we can um, it can not render because it's not a visual model, but it can absolutely simulate, and advance what it thinks about the world,
and it can absolutely help you plan.
Um, and we can go around, again,
all these models, and we can analyze where they're at.
And it.
Turns out, um, again, all of these models, like, implement some of these operations, um, and we have a taxonomy of what they might be doing.
All right.
So this worked.
Somehow, though,
it still feels like we're mixing together very different things in one pot, right?
So we have Google Maps in the same pot as SLAM as an algorithm.
So um,
let's have a look at what else the community called a world model over the last few weeks.
And we see.
That's.
A lot.
And it clearly goes beyond what we can even currently understand as a world model.
So how do we make sense of it?
We have here CRMs, a subject of world model, engineering,
interfaces, and a world model of the human cell. So let's break that down further.
Clearly, we need to separate the domain of what the world model is talking about.
Between the spatial world's digital domains, such as CRM or interfaces, and dedicated reasoning domains, like models of the human cell, there are huge differences.
We have additional axes that come to mind, like scale,
and resolution,
and coverage.
And I brought examples for these as well.
So for example, if we look at scale and resolution, what spatial or temporal extent are we considering?
A single room and a whole planet pose very different problems.
This is a live model from livex.earth from this last Tuesday, and you can see Shanghai right in the center of it.
Um, it models satellites all the way down to weather for our planet.
This has a very different scale than a local model for a city or room.
It does fit our world model definition otherwise, and it can provide excellent predictive information for actions in that space.
Coverage: which relevant parts and variables does the model maintain?
Including things that are not currently observed.
That is the question behind this intersection example.
So this is a video that I made with Kling 4.0, and we move around a generated intersection and keep encountering red traffic lights for all, uh, for all directions.
What matters here is, would the model correctly reason about traffic lights from views other than the initial view?
So does it keep simulating and updating them correctly?
A locally consistent render for one frame may only be a part of what an application needs, or another application may be completely sufficient. And that's what this dimension covers.
So this leaves us well-armed with a taxonomy to navigate world models in our context, in particular in an AI and RL sense.
So a world model is a predictive model for how a world behaves,
with a set of functions in domain.
X, with scale resolution A, B, and coverage C.
So now.
We can look again at all the models in, in this picture.
And now we find that if we take these additional questions into account, we can actually separate them really well and understand better where they're going.
So this we can do now. I'll also bring back our tweets.
And if you look at those, most of them are referring to a world model in the RL sense,
whether that's for user interfaces or human cells.
Some are still being used in a different way.
And what do we do with those?
If we want to distinguish those as well, we can separate predictive and descriptive models.
So a purely descriptive model opens a very wide range, for example, like databases, and may go far outside of AI and reinforcement learning use cases.
So I won't explore this direction further in this talk.
Um, but this leaves us with a taxonomy that can cover really a lot of ground.
It's a powerful tool to quickly narrow down what you're dealing with and whether that fits your purpose and task.
All right.
So again, I'll con- continue discussing AI and reinforcement learning predictive world models.
So looking forward, I want to extrapolate a little.
To quote Ilya, let's feel the AGI together a little bit.
So my.
Thesis is that world models will define how intelligence interfaces with our world.
World models define how an agent can explore a specific domain, navigate it, and interact with it.
And the world model let it ask useful questions and consider the consequences.
Operations.
A world model is an interface between the abstract reasoning and the action and perception space.
An agent can query a world model and obtain predictions.
The world, in turn, helps uh, the world model, in turn, helps with observations and planning actions. Let's res- return to our illustrative agentic loop.
This is the exemplary loop we know.
Now, with more intelligence, we need more space.
And with the progress towards generalized agentic reasoning and multimodal models, they can take the role of a coherent long-term system two component.
In case you're not familiar with the distinction between system one and two, it's a co- cognitive psychology-inspired analo- analogy for higher-level,
slower reasoning in system two: real-time perception control in system one, and sometimes extended to a controller in system zero.
So the agent's long-term identity goals and reasoning happen in system two.
The lower loop now can become a system one module and even domain-specific.
It uses a world model to maintain an estimate of the situation and guide the actions in that domain.
The connection between the two matters just as much.
Reasoning needs to incorporate what the system one loop currently believes, including relevant uncertainty or a failed action, and it can then create or modify policies that work in real time.
We can extend that to multiple domains and let the agent work across multiple interfaces at the same time.
So these are two-domain modules.
Um,
one might handle physical interaction using vis- vision, touch, and motion.
Um, another might handle digital workflows using language and tools.
A large multimodal model can reason across many different domains.
So each module uses its own world models, possibly. Again, this is just illustrative.
And its current belief represents the domain state, estimation updates that belief, and a policy selects actions.
The domain module contains those responsibilities.
It is more than just the world model itself.
So this is an example that can be extended.
Um, you can, uh, imagine modules for other domains with representations of and operations suited to each one.
So when a task requires reasoning across domains or resolving a conflict, that is a natural responsibility for system two using higher-level reasoning.
I'm leaving the detailed coordination mechanism open here.
Also, consider the concrete implementation as an example.
These boxes mainly describe responsibilities.
So in a learned system,
some of them may share parameters or live in the same network.
So this is one proposed organization, um, rather than a required architecture for intelligence.
Um, but it illustrates how much world models can enhance agentic workflows in powerful ways.
World models are going to define how intelligence interfaces with the world.
For some domains, we already understand the representations and operations quite well.
There are many others where the most interesting work is still ahead.
An example: what would a world model of a mind look like?
What does someone believe or need?
How can we communicate better and support each other with that understanding?
Can that create deep alignment?
Improving how people and AI will work and live together long-term is something I find deeply inspiring. So if you're interested in working on those questions too, let's talk.
Thank you so much.

## 原文 Original

嗯，下面呢，就让我，呃，下面呢，我将有、有请，呃，今天第二天我们大会的开场嘉宾 Chris，
他也是我一个非常好的朋友。
他是 World、World Labs 的联、联合创始人，来为我们今天开、开场。
Uh, next, le-let's give a warm welcome to, to, to Chris, who is the co-founder of World Labs, who is also a dear friend of mine, to kick us off with his key keynote speech.
Hi, everyone.
Um, I'm Chris.
Uh, it's fantastic to be here. Such great energy.
It's been incredibly fun the last days, um,
to, to, uh, interact with everyone.
Today, I want to make the term "world model" clearer to use.
What you see here is a world model generation from the Atlas model,
from World Labs.
But the term "world model" now appears not only in graphics, robotics, and video generation, but also biology, chemistry, business software, and many other places.
Those systems are very different.
I will give us a vocabulary and system for comparing what they represent, what we can ask and expect them to do, and where they might evolve for agentic workflows and beyond.
A very brief intro.
Um, my background is in the intersection of machine learning,
computer vision, and computer graphics.
Among other things, but particularly relevant, uh, for today,
I worked on 3D reconstruction rendering and those are some examples of my prior academic work.
This includes reconstructing the physical properties of things so that they are ready for simulation, um, for example, for the hairs on the person in the upper right,
and materials of the plushies in the bottom center.
So the common thread here is understanding something so that we can recover it from observations, render it, and interact with it.
Those are some of the questions that are now key to answer with world models.
This background led me to co-fund World Labs in early 2024 with Fei-Fei Li,
Justin Johnson, and Ben Mildenhal to expand spatial intelligence.
What you see here are worlds generated by our first public relea-released model and product, Marble.
Given text, image, depth, or video, it produces navigable, editable, and renderable 3D worlds you can explore.
A world model.
Earlier this year,
um, I had an e-scooter accident.
Please be careful with these things.
Um, with a neck, uh,
arm, several rib, and facial fractures and concussion, um, I took a step back from my active role at World Labs and spent the last months focusing on recovery.
So since then, I do not hold an active role, uh, I don't do not hold an active role with a company anymore.
Whoop. And here we go.
Um,
and I'm speaking in a personal capacity today.
Hopefully, I will never show such an intense picture in a talk again.
Um,
but this is my first public talk since my recovery, and I'm super excited to be back and to be talking about ambitious ideas again.
All right.
So as I became more active again recently, I visited many founders and kept hearing the term "world model," but used very differently.
It felt a little bit like this.
Um, Billa Wal tweeted this tweet right in time again. Uh, this was just in August. Um, let's see here.
I think the clicker is, is, uh, let me see here. Not let's go back.
Okay.
There it is. And now once again. Great. So this was just in August.
Um, my friends at World Labs had released a blog post about what world models are in the summer,
and Yann LeCun also recently talked about it.
So when Meng Ying invited me to speak here,
it felt really timely to have a look at what all these ideas and taxonomies have in common and where the differences between models really matter.
So by the end of the talk, we will not only have a good idea of how to think about these methods, but also where world models may be headed and evolve. So what is a world model?
In reinforcement learning,
a world model is a model of how a world behaves.
So for an agent, a very useful question is, what happens next if I act?
If I push this cup, where might it move?
If I take this turn, what might I see?
That is a really important question in RL, where the modern use of the term in AI originated.
It does not require the representation to be visual at all.
The common idea is that we have an internal representation we can use to reason about something beyond the current observation. And we'll get more concrete.
This is.
A classical and fairly general RL agent process for acting in a partially observable environment.
The world has a state, um, but the agent receives ob-observations only that reveal only a part of it.
The state estimator combines those observations with its previous belief and the action it just took.
It produces an updated belief about what might be happening.
The policy then uses that belief to choose an action.
Now, don't get hung up on this specific implementation of an agent or a system.
I use it only as an example to illustrate the use cases for a world model.
So where is the world model here?
It contributes implicitly to this process.
Knowledge of how the world changes and how observations arise can support the state estimator.
However, that is implemented, and the same knowledge can support planning when we compute a policy.
You can see how a world model supports many possible implementations of the agent as well as use cases beyond RL.
Turns out it's really, really helpful to reason about the world and, in particular, being able to make predictions about things that are not currently observed.
But that le- still leaves so much flexibility in what a world model could actually do here.
That suggests a functional taxonomy, and that's what my friends at World Labs wrote about this summer.
We use that functional taxonomy to see what a specific world model does.
For example,
rendering produces observations.
What would I see from here?
Simulation produces a representation of a possible world state.
What would happen if I pushed the cup?
Um, planning produces actions.
What should I do to pick it up?
A world model can implement all of these functions or any subset, including none.
The inverse is not true only because a model supports one of these functions does not mean that it is a world model.
It just helps us to categorize models better by what they do.
And this is inexpensible taxonomy of capabilities.
These three operations connect directly to the agent world loop, but they do not exhaust the questions we can ask.
Or the computations we can perform using a world model.
I think.
These operations around the agent's representation of the world it acts in.
Rendering tells us what we might observe.
Simulation lets us explore consequences.
Planning uses an objective to choose behavior.
They can share the same underlying model,
or be spread across multiple models.
The world model, or world models, we use to implement this agentic loop.
So let's revisit our initial question on what constitutes a world model, armed with this additional knowledge and taxonomy, and see where it gets us.
I'm just using the, the fun meme as, um, a little hook throughout the talk, and the models as examples here.
So obviously, this works for things beyond this, but we can categorize these.
So first, what is a world model in the RL sense?
We oop.
Here we go.
We'll use an optimistic stance and let anything qualify that qualifies in one particular implementation.
So quick question to you all.
Who thinks that an LLM is or can be a model of how a world behaves?
I just want to see a quick show of hands.
Who thinks that that could be true?
Oh, people are still either very pessimistic or still sleepy. Let's see.
What's, what's going on here?
Okay, I only see a couple hands.
I, I would, I would very much argue that an LLM absolutely can, um, qualify as a model of how a world behaves, right?
Like, you can, you can it can describe that. It doesn't have to, like, render it, but it can describe that, and you can reason with it about it. So we get a check mark here.
Um,
now, SLAM is spatial localization and mapping, right?
Like,
is that a model of how a world behaves,
right?
I want one more quick show of hands, just making sure everybody is, uh, is, is alive here.
Yes.
Okay.
Okay. Yeah, yeah, yeah.
Okay, I see, I see more hands,
and I, I would, I would agree.
Um, so now we can continue asking this question, right, and, like, going, going around for all models. Like, which, for which one is that true, right?
We have here in the bottom right, um,
this is the mental model of the world, uh, of the world, um, proposed by David Hahn and Schmidt Huber, um, and so that is true.
We have Fidi Gaussian splatting.
We can, we can talk about that a little bit more.
Um, that will also be true. Um, we have video generation, Google Maps, and Jetbal. Okay. Let me see here.
Hmm.
My clicker is not working great.
Maybe we can all right. We'll, we'll swap that real quick. Sorry.
Thank you.
Perfect.
Okay.
All right. Here we are.
And this works wonderful.
Um, and we find that, um, all of these actually mo- uh, all of these models actually qualify.
It's, I think, you know, one, one of the interesting ones, for example, is Google Maps to discuss a little bit more, like, why would that be a world model?
Is it a model of how the world behaves?
And it turns out if you think about it, yes, absolutely.
You can, you can go on maps.
It's a, it's a great aggregator.
It has multiple components that ingest data, uh, that, again, get reconciled to a belief, and that you can obviously plan your trip, right, and you can go, you can go,
and you can, you can make advanced, um,
estimates. Okay.
So now we got that checked off.
So the next question oop.
Okay.
Oh.
I'm, I'm going backwards here. Why am I going backwards?
Okay.
So we got this checked off for all models.
So now the next question is, how does this fit in our taxonomy, right?
Um, so let's have a look at these real quick.
Again, for an LLM, does it render?
Does it simulate?
Or does it plan?
Again, I'm using an optimistic stance here and say, if any LLM can do these operations, does it check off these check marks?
And we figure out for an LLM, we can um, it can not render because it's not a visual model, but it can absolutely simulate, and advance what it thinks about the world,
and it can absolutely help you plan.
Um, and we can go around, again,
all these models, and we can analyze where they're at.
And it.
Turns out, um, again, all of these models, like, implement some of these operations, um, and we have a taxonomy of what they might be doing.
All right.
So this worked.
Somehow, though,
it still feels like we're mixing together very different things in one pot, right?
So we have Google Maps in the same pot as SLAM as an algorithm.
So um,
let's have a look at what else the community called a world model over the last few weeks.
And we see.
That's.
A lot.
And it clearly goes beyond what we can even currently understand as a world model.
So how do we make sense of it?
We have here CRMs, a subject of world model, engineering,
interfaces, and a world model of the human cell. So let's break that down further.
Clearly, we need to separate the domain of what the world model is talking about.
Between the spatial world's digital domains, such as CRM or interfaces, and dedicated reasoning domains, like models of the human cell, there are huge differences.
We have additional axes that come to mind, like scale,
and resolution,
and coverage.
And I brought examples for these as well.
So for example, if we look at scale and resolution, what spatial or temporal extent are we considering?
A single room and a whole planet pose very different problems.
This is a live model from livex.earth from this last Tuesday, and you can see Shanghai right in the center of it.
Um, it models satellites all the way down to weather for our planet.
This has a very different scale than a local model for a city or room.
It does fit our world model definition otherwise, and it can provide excellent predictive information for actions in that space.
Coverage: which relevant parts and variables does the model maintain?
Including things that are not currently observed.
That is the question behind this intersection example.
So this is a video that I made with Kling 4.0, and we move around a generated intersection and keep encountering red traffic lights for all, uh, for all directions.
What matters here is, would the model correctly reason about traffic lights from views other than the initial view?
So does it keep simulating and updating them correctly?
A locally consistent render for one frame may only be a part of what an application needs, or another application may be completely sufficient. And that's what this dimension covers.
So this leaves us well-armed with a taxonomy to navigate world models in our context, in particular in an AI and RL sense.
So a world model is a predictive model for how a world behaves,
with a set of functions in domain.
X, with scale resolution A, B, and coverage C.
So now.
We can look again at all the models in, in this picture.
And now we find that if we take these additional questions into account, we can actually separate them really well and understand better where they're going.
So this we can do now. I'll also bring back our tweets.
And if you look at those, most of them are referring to a world model in the RL sense,
whether that's for user interfaces or human cells.
Some are still being used in a different way.
And what do we do with those?
If we want to distinguish those as well, we can separate predictive and descriptive models.
So a purely descriptive model opens a very wide range, for example, like databases, and may go far outside of AI and reinforcement learning use cases.
So I won't explore this direction further in this talk.
Um, but this leaves us with a taxonomy that can cover really a lot of ground.
It's a powerful tool to quickly narrow down what you're dealing with and whether that fits your purpose and task.
All right.
So again, I'll con- continue discussing AI and reinforcement learning predictive world models.
So looking forward, I want to extrapolate a little.
To quote Ilya, let's feel the AGI together a little bit.
So my.
Thesis is that world models will define how intelligence interfaces with our world.
World models define how an agent can explore a specific domain, navigate it, and interact with it.
And the world model let it ask useful questions and consider the consequences.
Operations.
A world model is an interface between the abstract reasoning and the action and perception space.
An agent can query a world model and obtain predictions.
The world, in turn, helps uh, the world model, in turn, helps with observations and planning actions. Let's res- return to our illustrative agentic loop.
This is the exemplary loop we know.
Now, with more intelligence, we need more space.
And with the progress towards generalized agentic reasoning and multimodal models, they can take the role of a coherent long-term system two component.
In case you're not familiar with the distinction between system one and two, it's a co- cognitive psychology-inspired analo- analogy for higher-level,
slower reasoning in system two: real-time perception control in system one, and sometimes extended to a controller in system zero.
So the agent's long-term identity goals and reasoning happen in system two.
The lower loop now can become a system one module and even domain-specific.
It uses a world model to maintain an estimate of the situation and guide the actions in that domain.
The connection between the two matters just as much.
Reasoning needs to incorporate what the system one loop currently believes, including relevant uncertainty or a failed action, and it can then create or modify policies that work in real time.
We can extend that to multiple domains and let the agent work across multiple interfaces at the same time.
So these are two-domain modules.
Um,
one might handle physical interaction using vis- vision, touch, and motion.
Um, another might handle digital workflows using language and tools.
A large multimodal model can reason across many different domains.
So each module uses its own world models, possibly. Again, this is just illustrative.
And its current belief represents the domain state, estimation updates that belief, and a policy selects actions.
The domain module contains those responsibilities.
It is more than just the world model itself.
So this is an example that can be extended.
Um, you can, uh, imagine modules for other domains with representations of and operations suited to each one.
So when a task requires reasoning across domains or resolving a conflict, that is a natural responsibility for system two using higher-level reasoning.
I'm leaving the detailed coordination mechanism open here.
Also, consider the concrete implementation as an example.
These boxes mainly describe responsibilities.
So in a learned system,
some of them may share parameters or live in the same network.
So this is one proposed organization, um, rather than a required architecture for intelligence.
Um, but it illustrates how much world models can enhance agentic workflows in powerful ways.
World models are going to define how intelligence interfaces with the world.
For some domains, we already understand the representations and operations quite well.
There are many others where the most interesting work is still ahead.
An example: what would a world model of a mind look like?
What does someone believe or need?
How can we communicate better and support each other with that understanding?
Can that create deep alignment?
Improving how people and AI will work and live together long-term is something I find deeply inspiring. So if you're interested in working on those questions too, let's talk.
Thank you so much.
