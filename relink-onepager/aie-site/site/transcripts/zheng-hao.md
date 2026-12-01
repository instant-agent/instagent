# 从硬件到大脑：家庭服务机器人的全栈进化与真实落地
# From Hardware to Intelligence: Full-Stack Evolution and Real-World Deployment of Home Service Robots

讲者 Speaker：Hao Zheng
时间 Time：2026-11-06 16:34–16:48（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

谢谢你，格蕾丝。
这确实是一个非常、非常重要的话题。
嗯，下……
面我们请有请丁浩，丁浩在吗？
哦，好，
好。
你好，有请丁浩来给我们讲，嗯，未来不远，呃，来自未来不远机器人的，呃，CTO丁浩给我们讲解从硬件到大脑。
哦，sorry，正好，拜拜。
没关系，没关系。
这个，感谢主办方，然后，
OK，然后我就开始我今天的一个分享。
呃，我是来自上海未来不远机器人的正浩，然后因为我们是做家庭服务机器人的，所以今天在这里呢，就想跟大家聊一聊，啊，
我们做家庭服务机器人怎么从硬件到大脑，然后把机器人一步一步的，啊，推广到一个可以，啊，真实的在这个用户的家里面去干活的一个状态。对。
啊，那首先我们来看一下机器人正常的一个机器人应该拥有什么样的一个，啊，硬件的配置呢？
这个是我们，啊，最新一代的机器人产品F2，就是，呃，它目前呢，是拥有1,500多个零部件，21个自由度和22个传感器。
啊，当然大家看起来可能就像是将这个比较通用的一些机械手臂啊，然后还有我们机器人的这个升降啊，还有底盘啊等等去做一个组合。
啊，但实际呢，
远比这些硬件的单一系统要更加的复杂。
举个例子，比如说我们的手臂动起来的时候，那么它在我们视觉，啊，在我们相机，在我们雷达等等的这个传感器的视角下，
它的位姿呢，是会发生这个比较严重的变化的。
那么这种呢，其实就对我们比如说障碍物的识别呀，我们的避障啊等等，就会有更高的一些要求。
所以呢，啊，这个机器人的整个硬件系统，其实它的耦合度是非常高的。
啊，另一方面，比如说再举一个例子，像我们手臂，啊，应该设计的有多长，啊，有多重，啊，
那它在运动的过程中会不会涉及到我们整个机身和底盘的一个稳定性，啊，
影不影响我们的重心的一个前移等等。
这就反过来约束了我们的机器人的底盘，啊，应该去怎么设计。
啊，另一方面呢，像我们机器人的模型和我们的关节模组，它们的这个动作和输出的频率是不同的。
啊，我们模型呢，一般是工作在30 Hz的频，呃，频率下，
啊，我们的电机呢，一般是在这个500 Hz的一个工作频率，然后它们之间要如何去做一个疏通，保证我们所有的这个输出的动作呢，有一个相对比较平滑的一个，呃，输出。对。
然后再看一下我们一个通用的人形机器人啊，应该具有什么样的一个软件的框架和内容。
啊，
那这边看起来内容还是非常丰富，但是核心呢，其实是包括这么四大部分。
啊，第一个是我们的云端平台，啊，另外还有我们的软件平台和硬件平台，以及我们工具链的工具链的一个实现。
啊，实际上其实对机器人来讲啊，它的各个的这个硬件和软件模块的一个系统，非常重要的一点就是它们能够有一个统一的对齐。
比如说，啊，我现在让机器人去拿一个桌子上的一个杯子，那么我相机下看到的这个水杯的一个位置，它是什么时间看到的？
我的手臂真实的动到那个位置的时候，我机器人的身体以及其他的部位，以及这个杯子本体是不是已经发生了变化？
啊，这些都是非常耦合的一个情况。
所以它必须要做到一个硬件和软件之间的一个同步和时间戳的一个对齐。
这个是我们不管是模型驱动也好，还是，啊，其他的这种控制的规律来讲也好，都必须要做到的一个前提。
那么有了这样的一个基础的打通之后呢，我们要做的就是如何让机器人在真实的场景、
真实的工作过程中持续的能够自我的进化、自我进步，然后让它的表现、它的动作输出越来越好，完成的任务的成功率、泛化性也越来越高。
啊，这个呢，就引入了我们今天的一个核
涉及自身的……
M ，就是一个可以持续自我进化的一个世界动作模型。
啊，那么针对这样一个
涉及自身的 WM，它……
的一个核心呢，其实跟我们大家，
啊，目前最近听到的一些，比如说 RSI 的一个概念还是有很多相同之处的。
啊，核心呢，我们可以理解为两点。
WM 要负责的是，啊，两个问题。
第一，啊，我现在遇到一个新的任务的时候，机器人应该怎么去考虑怎么去做，怎么，怎么去输出动作，以及第二，
啊，我们输出的这些动作以后，
我的操作对象和物体，
它会发生什么样的一些变化？
这个是 WM 要解决的一些问题。
那么自进化要解决的问题是什么？
啊，我们如何把已经执行过的一些动作，啊，甚至我们想象过但是没有执行过的一些动作保存下来？
啊，以及我们执行过的动作和真实的物理世界发生了交互的一些过程和动作数据保存下来。
啊，那这个呢，这些数据的保存呢，就可以用作我们下一代模型的这个训练。
所以自进化的机制核心是在讲，啊，不要人为的参与来决策我的模型什么时候去进步，什么时候去更新，
而是我由一个统一的一个闭环的数据来源来解决我新一代的这个模型训练的一个养料问题。
啊，对。
然后这个呢，也跟大家分享一下。
像我们现在的自进化的一个世界动作模型呢，大概采用了是有1万小时的第一人称数据和3万小时的我们一代机和二代机的一个真机的数据。
对。
啊，那么这个共享主干的这个联合生成动作与预期未来呢，其实本质上就在讲，啊，这个 WM 是如何工作的。
啊，我们可以看到它的一个整个这个信息的输入源是来自于它的一个视觉观测，以及机器人本体的一个状态。
比如说我现在的每一个关节，它现在工作在什么位置，
啊，有没有歧义，有没有这个关节约束，以及，啊，
我们要实现的这个任务的一个目标和它接下来要做的这个事情。
然后包括呢，它还有很多的一些约束，比如说我的工、
工作空间的约束啊，我手臂的长短的约束啊，我能输出的这个关节的力的大小的约束啊等等。
啊，当然也包括它的动作历史，因为我现在要做的事情一定是要跟我上一步做的事情有一个非常丝滑的一个，啊，衔接。对，这个是我们一个生成这个动作与预期的一个未来。
那么下一项这个 start K 的一个策略呢，是一个非常关键的，在自进化机制里面发挥作用的一个核心的策略。
啊，本质上呢，我们希望在产出一个任务的同时，我们的这个模型呢，要同步并行的去推理出多种工作的这个结果。
比如说，啊，我们下一个指令让它去夹一个东西，或者去干一个任务，其实对我们人类来讲也是一样的。
它并不是，啊，只能有这个唯一的一个做法。
啊，我可能在我自己的大脑里面，一瞬间我想了好几种做法，但是我最后去执行的呢，可能只有其中的一种做法，是因为我们自己的大脑里面，
其实对我刚刚并行想出来的多种做法有了一个明确的一个评分。
啊，我认为哪种做法是，比如说耗费的能量是最小的，
哪种做法是时间最快的。
啊，所以我会优选出一种做法出来。
啊，那么像这种呢，我们可以把没有被执行，但是被想象过的这些数据，也可以同时的给它保存下来。
啊，这些数据呢，
就可以用于新的一些学习。
比如说这些数据的类型可能有什么呢？
一些是我们成功和有效纠正的数据。
那这些数据呢，可以用作我们下一轮，下一轮模型的，比如说一些 post train 的一些环节，可以有效的去纠正，
啊，可以使我们这个模型往正确的方向去走。
啊，那么还有一些失败的数据，因为我可能上一代这个模型，它输出的结果在执行的过程中，其实最后是失败了。
那失败的数据也可以拿过来训练，
啊，用于我们模型的一个，
啊，避免往失败方向一个反向的一个训练。啊，这个过程其实本质上是一个偏好学习的一个过程。
那么当然还有我们刚刚提到的，哦，我在大脑中可能同时想象了很多种做法，但是我最终只执行了其中一种。那另外的三种呢，其实是一个候选轨迹。这候选轨迹仍然也可以被保存下来做一个训练。
对。
啊，那么我们刚刚这、这一套模型最终的一个效果怎么样呢？
我们可以看一下。
我们一共选了四个任务来观测这个模型的一个效果。
啊，分别是叠衣服、晾衣服、做意面和辣椒炒肉。
对，啊，我们模型的从这个第一轮的一个平均任务的一个成功率的起点是45.4%的一个成功率。
到我们第三十轮的这个迭代，就是因为它在自我的一个进化，第三十轮进化完了之后实现的一个平均任务成功率达到了86.6%。
平均提升了41.2个百分点。
啊，当然这里面四个任务里面，啊，相对成功率低一点的呢，是我们的辣椒炒肉的一个任务。
因为这个任务呢，我们完整的纳入了机器人备菜的环节。
啊，不只是去炒，不只是烹饪，还包括了准备的环节。
因为我们发现了很多用户的声音说，
啊，如果我都把菜准备好了，让机器人去做的话，那我为什么要让它做，而不是我自己做呢？
所以我们在这个辣椒炒肉这个任务中，啊，也加入了一个备菜的环节。
啊，
那像切肉，就是切整个这个肉片的一个过程，我们都是加入进去的。
这个大家可以想象一下，在我们日常的切肉过程中，其实相对这个动作还是比较复杂的。
因为它涉及到刀具和我们肉的一个来回的一个切割。
所以这个任务的成功率相对偏低一点。
对，那么这边呢，可以给大家看一下我们叠衣服和晾衣服的一个任务的，呃，一个示例。
对，大家可以看一下。
像我们这个叠衣服和晾衣服这个过程中呢，衣服的这个形态、状态，啊，是快速在变化的。
如果我们输出的是一个直接从起点到终点的一个做法呢，很明显是没有办法实施它，实现它过程中的一些，啊，纠正和纠偏的。
比如说这种情况下，我叠着过程中，啊，有一个外部的干扰，把这个衣服拿走了，啊，等等的。
那它的下一步应该怎么做，其实就要引入到我们刚刚说的世界动作模型，它要能够看到当前的是这个视觉的观测以后，
结合自己机器人本体的一些状态来判断我接下来应该做什么，以及我这样做了以后，它会产生什么样的后果和变化。
啊，在这种情况下，机器人叠衣服和晾衣服这种行为的，啊，能力表现上就有更多的抗干扰的能力了。
对，像我们晾衣服这一块的应用呢，也是我们目前在，
呃，整个这个机器人领域看到就是成功率目前做的最高的一项应用。
OK，然后这一块呢，是我们机器人的一个厨房的场景，大家可以也看一下。
啊，像我们这个左边的这个呢，就是完整的一个辣椒炒肉的一个场景。
里边包括了我们这个，呃，那切辣椒和这个切肉，啊，这尤其是这个切肉是更对比这个切辣椒要更有这个挑战性的一个动作。
啊，它整个这个操作的一个精细度和长程的，甚至长尾的这种，
啊，要，呃，环节要更多一些。
对，这个是我们在切的一个过程。
啊，它的一个成功率从、从最初始的38.2%，啊，到最后的68.9%，也是有了非常明显的一个进化的一个提升的。
对，这，呃，
OK，然后做意面这个任务，啊，值得一提的是，我们做意面的这个任务呢，在今年8月份的WRC展会上也持续的去做了一些演示。
啊，我们从这个展会的早上的开始，一直到我们，啊，晚上这个展会的结束，我们都是一直不停的去做这个任务的。
其实这个除了对你模型的能力的一个要求以外，其实还有的是对你整个机器人的可靠性和稳定性的一些考验。
比如说你没有一个可靠的，啊，可以持久运行的机器人本体的话，想要支撑这些任务的长时间运行，啊，也是有比较有难度的。对。
啊，那么接下来想跟大家分享的呢，是我们，啊，通用模型进化带来的一个系统架构的演进。
这个核心点是在于，大家可以看一下我们右边这一个简单的一个表单。
我、我不知道是否足够清晰哈。
其实核心想要讲的一个点是在我们的一个机器人的一个评测榜单里面。
啊，目前排在前几项的全都是，啊，以这个agent架构或者agent加这个WAM的这个，啊，
架构的方式来拿到了最高的任务成功率的。
啊，这个给我们的启发是，现有的通用大模型的一个能力的成长，其实对我们现在具身大脑模型的发展，啊，
带来了更多的一些参与的角色和它能发挥的作用。
当然在一些我们左边这一个，
呃，这个表单里面可以看到，在一些比较精细的这个任务里面，其实我们的VLA和一些世界动作模型的这个，啊，执行的能力会更强一点。
所以这个给我们的启发呢，就是通用、通用大模型的一个能力的提升呢，可能会在我们下一代体系的一个设计里面会参与更多的一个角色。
比如说我们当下的会用到System 2和System 1的一个架构。
那System 2呢，会采用到我们一些更加通用的大模型，或者一些agent。
啊，那System 1呢，可能会用到我们自己，啊，训练的一、一些自动化的世界动作模型，或者VLA的模型等等。
那它们之间的结合呢，可能把我们整个，啊，家庭场景中任务能够可执行的一个执行度和它整个的这个泛化率，啊，
能有一些非常明显的一些提升。
对，所以这一块是给，呃，当下的这个通用式、
通用模型的一个发展。
啊，对我们的一个非常重要的一个启发。
当然了，它的最底层仍然受限于我们机器人本体的控制和保护的一些策略。
比如说我，啊，
关节的一些限制啊，我的一个输出动作的频率啊等等的。
啊，那么最后呢，我们想说的是，机器人呢，啊，考验它的所有的这些任务的执行度，
或者是我们自我的进化。
自我进化呢，其实，啊，不只是在它的模型方面有体现，其实在我们整个机器人产品的硬件和设计方面也有非常多的这个反馈。
啊，我们认为只有把机器人长时间的去推入到这个用户家里面去试用、去体验，啊，然后才能持续的去自我的进化。
啊，我目前已经把机器人推广到500多个家庭里面去实际使用了，并且呢，累积的这个工作时长已经超过5万个小时。
啊，这个是我们最终的一个，呃，我们认为机器人真的要去进化，一定要去走的一步。
OK，啊，今天的分享就到这里，也非常感谢大家。啊，可以后续多多关注我们的工作，谢谢。

## English

Thank you, Grace.
Very, very important topic, for sure.
Um, 下
Next, let’s welcome Ding Hao. Is Ding Hao here?
Oh, okay.
Okay.
Hello. Let’s welcome Ding Hao, CTO of Future Not Far Robotics, to talk about “From Hardware to the Brain.”
Oh, sorry. Okay, bye-bye.
No worries, no worries.
Well, thank you to the organizers, and…
Okay, I’ll get started with my presentation today.
I’m Zheng Hao from Shanghai Future Not Far Robotics. We develop home service robots, and today I’d like to talk with you about…
How we’re taking home service robots from hardware to intelligence, step by step, until they can actually do useful work in people’s homes.
First, let’s look at the hardware a typical robot should have.
This is our latest robot, the F2. It has over 1,500 components, 21 degrees of freedom, and 22 sensors.
Of course, it may look like we’ve simply combined some standard robotic arms with a lift mechanism, a mobile base, and other components.
But in reality…
It’s far more complex than any of those individual hardware systems.
For example, when the robot’s arms move, they enter the field of view of its cameras, lidar, and other sensors.
Their position and orientation can change quite dramatically.
That places greater demands on things like obstacle detection and avoidance.
So the robot’s hardware systems are actually very tightly interconnected.
On the other hand, take the arms: how long and how heavy should we make them?
And when the arms move, could that affect the stability of the robot’s body and base?
Could it shift the robot’s center of gravity forward, and so on?
That, in turn, affects how we need to design the robot’s base.
On the other hand, the robot’s control model and its joint modules operate and output commands at different frequencies.
Our model typically runs at a frequency of 30 hertz.
Our motors typically run at 500 hertz, so how do we bridge the gap between the two frequencies to make sure all the robot’s movements are relatively smooth? Right.
Next, let’s look at the software architecture and components a general-purpose humanoid robot should have.
Uh.
There’s a lot here, but it really comes down to four main parts.
The first is our cloud platform. Then there’s the software platform, the hardware platform, and the implementation of our toolchain.
For a robot, it’s crucial that all its hardware and software modules work together in a coordinated way.
For example, if I ask the robot to pick up a cup from a table, when exactly did its camera observe the cup at that position?
By the time the robot’s arm actually reaches that position, have its body, other parts, or the cup itself already moved?
These factors are all closely interconnected.
So the hardware and software must be synchronized, with their timestamps aligned.
This is a prerequisite whether we’re using a model-driven approach or any other control strategy.
Once we have that foundation in place, the next step is to enable the robot to operate in real-world environments...
...and keep learning and improving as it works in the real world, so its actions become more effective and it can complete tasks more reliably across a wider range of situations.
And that brings us to the central topic of today’s discussion.
心， self-involving W
M is a world action model that can continuously evolve on its own.
So, for this kind of...
self-involving WM ，它
At its core, it’s actually closely related to what we all...
It has a lot in common with concepts we’ve been hearing about recently, such as RSI.
At its core, we can think of it in terms of two key points.
The world model is responsible for two things.
First, when a robot encounters a new task, how should it figure out what to do and what actions to take? And second...
After we take those actions...
the objects I’m interacting with...
How will they change?
These are the kinds of questions a world model is meant to address.
So what problem is self-evolution meant to solve?
How do we retain actions we’ve already taken—or even actions we’ve imagined but haven’t taken?
And how do we retain data on the actions we’ve taken and how they interacted with the real physical world?
We can then use the data we’ve saved to train the next generation of models.
So the core of self-evolution is that humans shouldn’t have to decide when a model improves or when it gets updated.
Instead, I use a unified, closed-loop data pipeline to provide the data needed to train the next generation of models.
Uh, right.
And I’d like to share this with everyone as well.
For our current self-evolving world-action model, we use about 10,000 hours of first-person data and 30,000 hours of real-world data from our first- and second-generation robots.
Right.
So this shared backbone that jointly generates actions and predicted futures is essentially how the world model works.
We can see that its inputs come from visual observations and the robot’s own state.
For example, the current position of each of the robot’s joints.
Whether there’s any ambiguity, whether there are joint constraints, and…
The goal of the task we want it to accomplish and what it needs to do next.
And there are also many other constraints, such as my work—
Workspace constraints, the length of the robot’s arms, the amount of force its joints can exert, and so on.
Of course, it also includes the robot’s action history, because what it does now needs to flow smoothly from what it did in the previous step. That’s how we generate both its next action and its predicted future state.
The next strategy, Start K, is a key part of the self-evolution mechanism.
Essentially, as the model carries out a task, we want it to reason through multiple possible outcomes in parallel.
For example, if the next instruction is to pick something up or perform a task, it’s actually the same for us humans.
There isn’t just one way to do it.
In my mind, I might come up with several ways to do it in an instant, but I ultimately carry out only one of them, because in our brains...
I’ve actually evaluated and ranked the different approaches I just came up with in parallel.
I consider which approach would, for example, use the least energy.
Which approach would be the fastest?
So I choose the approach that seems best.
So we can also save the approaches the model considered but didn’t carry out.
And this data...
can then be used for further learning.
For example, what kinds of data might these be?
Some of it is data from successful, effective corrections.
We can use this data in the post-training stage of the next model to make more effective corrections.
That can steer the model in the right direction.
There’s also data from failures—cases where the previous model’s output ultimately failed when it was put into practice.
We can also use the failure data for training.
It can be used to help our model...
...learn to avoid paths that lead to failure. Essentially, this is a form of preference learning.
And of course, there’s what we mentioned earlier: I might imagine several ways to do something, but ultimately carry out only one. The other three are candidate paths, and we can save those for training too.
Right.
So, how well does this model we’ve just discussed perform in the end?
Let’s take a look.
We selected four tasks to evaluate the model’s performance.
They are folding clothes, hanging laundry, making pasta, and stir-frying pork with peppers.
Right. In the first round, our model started with an average task success rate of 45.4%.
By the end of the 30th iteration of self-improvement, its average task success rate had reached 86.6%.
That’s an average improvement of 41.2 percentage points.
Of the four tasks, stir-frying pork with peppers had a slightly lower success rate.
That’s because this task includes the entire ingredient-preparation process, which the robot handles itself.
It’s not just stir-frying or cooking; it also includes the preparation stage.
Because we heard from many users that...
If I’ve already prepped all the ingredients, why have the robot cook instead of doing it myself?
So for the stir-fried pork with peppers task, we also added an ingredient-preparation stage.
Uh...
That includes slicing the meat—the entire process of cutting it into slices.
As you can imagine, slicing meat is actually a fairly complex task.
It involves moving the knife back and forth through the meat.
So the success rate for this task is somewhat lower.
Right, now let me show you an example of the robot folding and hanging clothes.
Right, take a look.
When folding and hanging clothes, the shape and position of the garments change rapidly.
If we simply plan a move from the starting point to the endpoint, there’s no way to make corrections along the way.
For example, while the robot is folding a garment, something could interfere and take it away.
What should it do next? That’s where the world-action model we mentioned earlier comes in. It needs to take in the current visual observation and then...
...combine it with information about the robot’s own state to decide what to do next and predict what will happen as a result.
This makes the robot more resilient to disruptions while folding and hanging clothes.
Right, hanging clothes is also an application we’re currently working on...
This is the application with the highest success rate we’ve seen so far in robotics.
Okay, this next part shows our robot in a kitchen setting. Let’s take a look.
On the left, you can see the complete process of making stir-fried pork with peppers.
It includes cutting the peppers and the meat. Cutting the meat, in particular, is more challenging than cutting the peppers.
The task demands precise movements and the ability to handle long sequences of actions—and even rare edge cases...
There are also more steps involved.
Right, this shows the robot cutting the ingredients.
Its success rate rose from an initial 38.2% to 68.9%, a substantial improvement.
Right, um...
Okay, moving on to making pasta. It’s worth noting that we also gave live demonstrations of this task at the WRC exhibition in August this year.
From the time the exhibition opened in the morning until it closed in the evening, we kept performing this task nonstop.
This tests not only the model’s capabilities, but also the reliability and stability of the robot as a whole.
For example, without a reliable robot that can operate continuously, it’s quite difficult to keep these tasks running for long periods. Right.
Next, I’d like to share how our system architecture has evolved as our general-purpose models have improved.
The key point is illustrated in this simple table on the right.
I’m not sure if it’s clear enough.
The main point I want to make is about our robot evaluation leaderboard.
Right now, the top-ranked entries are all based on an agent architecture, or an agent combined with WAM...
…architectures, and they’ve achieved the highest task success rates.
What this tells us is that the growing capabilities of today’s general-purpose large models are having an impact on how we develop models for embodied intelligence...
…by giving these models more roles to play and more ways to contribute.
Of course, in some of the examples on the left...
As you can see in the table, VLAs and world action models are actually better at executing some of the more fine-grained tasks.
So the takeaway is that, as general-purpose large models improve, they may play a bigger role in the design of our next-generation architecture.
For example, our current architecture uses both System 2 and System 1.
For System 2, we’ll use more general-purpose large models or agents.
And for System 1, we may use world action models or VLA models that we’ve trained ourselves for automated execution.
Combining them could improve both our ability to carry out tasks in the home and how well the system generalizes...
…could lead to substantial improvements in both.
Right, so this points to the role that today’s general-purpose...
…the development of general-purpose models can play.
…has given us a very important insight.
Of course, at the most fundamental level, it’s still constrained by the robot’s control and safety mechanisms.
For example, I...
Things like joint limits and how frequently the robot can issue movement commands.
And finally, we’d say that a robot is ultimately judged by how well it carries out all these tasks...
...or how well it can evolve on its own.
That self-improvement isn’t just reflected in the model; it also gives us a great deal of feedback on the hardware and design of the robot as a whole.
We believe robots need to spend extended periods in users’ homes, where people can try them out and live with them. Only then can the robots continue to improve.
We’ve now deployed robots in more than 500 homes for real-world use, logging over 50,000 hours of operation.
We believe this is an essential step if robots are truly going to evolve.
Okay, that’s all for today. Thank you very much, and please stay tuned for more of our work. Thank you.

## 原文 Original

Thank you, Grace.
Very, very important topic, for sure.
Um, 下
面我们请有请丁浩，丁浩在吗？
哦，好，
好。
你好，有请丁浩来给我们讲，嗯，未来不远，呃，来自未来不远机器人的，呃，CTO丁浩给我们讲解从硬件到大脑。
哦，sorry，正好，拜拜。
没关系，没关系。
这个，感谢主办方，然后，
OK，然后我就开始我今天的一个分享。
呃，我是来自上海未来不远机器人的正浩，然后因为我们是做家庭服务机器人的，所以今天在这里呢，就想跟大家聊一聊，啊，
我们做家庭服务机器人怎么从硬件到大脑，然后把机器人一步一步的，啊，推广到一个可以，啊，真实的在这个用户的家里面去干活的一个状态。对。
啊，那首先我们来看一下机器人正常的一个机器人应该拥有什么样的一个，啊，硬件的配置呢？
这个是我们，啊，最新一代的机器人产品F2，就是，呃，它目前呢，是拥有1,500多个零部件，21个自由度和22个传感器。
啊，当然大家看起来可能就像是将这个比较通用的一些机械手臂啊，然后还有我们机器人的这个升降啊，还有底盘啊等等去做一个组合。
啊，但实际呢，
远比这些硬件的单一系统要更加的复杂。
举个例子，比如说我们的手臂动起来的时候，那么它在我们视觉，啊，在我们相机，在我们雷达等等的这个传感器的视角下，
它的位姿呢，是会发生这个比较严重的变化的。
那么这种呢，其实就对我们比如说障碍物的识别呀，我们的避障啊等等，就会有更高的一些要求。
所以呢，啊，这个机器人的整个硬件系统，其实它的耦合度是非常高的。
啊，另一方面，比如说再举一个例子，像我们手臂，啊，应该设计的有多长，啊，有多重，啊，
那它在运动的过程中会不会涉及到我们整个机身和底盘的一个稳定性，啊，
影不影响我们的重心的一个前移等等。
这就反过来约束了我们的机器人的底盘，啊，应该去怎么设计。
啊，另一方面呢，像我们机器人的模型和我们的关节模组，它们的这个动作和输出的频率是不同的。
啊，我们模型呢，一般是工作在30 Hz的频，呃，频率下，
啊，我们的电机呢，一般是在这个500 Hz的一个工作频率，然后它们之间要如何去做一个疏通，保证我们所有的这个输出的动作呢，有一个相对比较平滑的一个，呃，输出。对。
然后再看一下我们一个通用的人形机器人啊，应该具有什么样的一个软件的框架和内容。
啊，
那这边看起来内容还是非常丰富，但是核心呢，其实是包括这么四大部分。
啊，第一个是我们的云端平台，啊，另外还有我们的软件平台和硬件平台，以及我们工具链的工具链的一个实现。
啊，实际上其实对机器人来讲啊，它的各个的这个硬件和软件模块的一个系统，非常重要的一点就是它们能够有一个统一的对齐。
比如说，啊，我现在让机器人去拿一个桌子上的一个杯子，那么我相机下看到的这个水杯的一个位置，它是什么时间看到的？
我的手臂真实的动到那个位置的时候，我机器人的身体以及其他的部位，以及这个杯子本体是不是已经发生了变化？
啊，这些都是非常耦合的一个情况。
所以它必须要做到一个硬件和软件之间的一个同步和时间戳的一个对齐。
这个是我们不管是模型驱动也好，还是，啊，其他的这种控制的规律来讲也好，都必须要做到的一个前提。
那么有了这样的一个基础的打通之后呢，我们要做的就是如何让机器人在真实的场景、
真实的工作过程中持续的能够自我的进化、自我进步，然后让它的表现、它的动作输出越来越好，完成的任务的成功率、泛化性也越来越高。
啊，这个呢，就引入了我们今天的一个核
心， self-involving W
M ，就是一个可以持续自我进化的一个世界动作模型。
啊，那么针对这样一个
self-involving WM ，它
的一个核心呢，其实跟我们大家，
啊，目前最近听到的一些，比如说 RSI 的一个概念还是有很多相同之处的。
啊，核心呢，我们可以理解为两点。
WM 要负责的是，啊，两个问题。
第一，啊，我现在遇到一个新的任务的时候，机器人应该怎么去考虑怎么去做，怎么，怎么去输出动作，以及第二，
啊，我们输出的这些动作以后，
我的操作对象和物体，
它会发生什么样的一些变化？
这个是 WM 要解决的一些问题。
那么自进化要解决的问题是什么？
啊，我们如何把已经执行过的一些动作，啊，甚至我们想象过但是没有执行过的一些动作保存下来？
啊，以及我们执行过的动作和真实的物理世界发生了交互的一些过程和动作数据保存下来。
啊，那这个呢，这些数据的保存呢，就可以用作我们下一代模型的这个训练。
所以自进化的机制核心是在讲，啊，不要人为的参与来决策我的模型什么时候去进步，什么时候去更新，
而是我由一个统一的一个闭环的数据来源来解决我新一代的这个模型训练的一个养料问题。
啊，对。
然后这个呢，也跟大家分享一下。
像我们现在的自进化的一个世界动作模型呢，大概采用了是有1万小时的第一人称数据和3万小时的我们一代机和二代机的一个真机的数据。
对。
啊，那么这个共享主干的这个联合生成动作与预期未来呢，其实本质上就在讲，啊，这个 WM 是如何工作的。
啊，我们可以看到它的一个整个这个信息的输入源是来自于它的一个视觉观测，以及机器人本体的一个状态。
比如说我现在的每一个关节，它现在工作在什么位置，
啊，有没有歧义，有没有这个关节约束，以及，啊，
我们要实现的这个任务的一个目标和它接下来要做的这个事情。
然后包括呢，它还有很多的一些约束，比如说我的工、
工作空间的约束啊，我手臂的长短的约束啊，我能输出的这个关节的力的大小的约束啊等等。
啊，当然也包括它的动作历史，因为我现在要做的事情一定是要跟我上一步做的事情有一个非常丝滑的一个，啊，衔接。对，这个是我们一个生成这个动作与预期的一个未来。
那么下一项这个 start K 的一个策略呢，是一个非常关键的，在自进化机制里面发挥作用的一个核心的策略。
啊，本质上呢，我们希望在产出一个任务的同时，我们的这个模型呢，要同步并行的去推理出多种工作的这个结果。
比如说，啊，我们下一个指令让它去夹一个东西，或者去干一个任务，其实对我们人类来讲也是一样的。
它并不是，啊，只能有这个唯一的一个做法。
啊，我可能在我自己的大脑里面，一瞬间我想了好几种做法，但是我最后去执行的呢，可能只有其中的一种做法，是因为我们自己的大脑里面，
其实对我刚刚并行想出来的多种做法有了一个明确的一个评分。
啊，我认为哪种做法是，比如说耗费的能量是最小的，
哪种做法是时间最快的。
啊，所以我会优选出一种做法出来。
啊，那么像这种呢，我们可以把没有被执行，但是被想象过的这些数据，也可以同时的给它保存下来。
啊，这些数据呢，
就可以用于新的一些学习。
比如说这些数据的类型可能有什么呢？
一些是我们成功和有效纠正的数据。
那这些数据呢，可以用作我们下一轮，下一轮模型的，比如说一些 post train 的一些环节，可以有效的去纠正，
啊，可以使我们这个模型往正确的方向去走。
啊，那么还有一些失败的数据，因为我可能上一代这个模型，它输出的结果在执行的过程中，其实最后是失败了。
那失败的数据也可以拿过来训练，
啊，用于我们模型的一个，
啊，避免往失败方向一个反向的一个训练。啊，这个过程其实本质上是一个偏好学习的一个过程。
那么当然还有我们刚刚提到的，哦，我在大脑中可能同时想象了很多种做法，但是我最终只执行了其中一种。那另外的三种呢，其实是一个候选轨迹。这候选轨迹仍然也可以被保存下来做一个训练。
对。
啊，那么我们刚刚这、这一套模型最终的一个效果怎么样呢？
我们可以看一下。
我们一共选了四个任务来观测这个模型的一个效果。
啊，分别是叠衣服、晾衣服、做意面和辣椒炒肉。
对，啊，我们模型的从这个第一轮的一个平均任务的一个成功率的起点是45.4%的一个成功率。
到我们第三十轮的这个迭代，就是因为它在自我的一个进化，第三十轮进化完了之后实现的一个平均任务成功率达到了86.6%。
平均提升了41.2个百分点。
啊，当然这里面四个任务里面，啊，相对成功率低一点的呢，是我们的辣椒炒肉的一个任务。
因为这个任务呢，我们完整的纳入了机器人备菜的环节。
啊，不只是去炒，不只是烹饪，还包括了准备的环节。
因为我们发现了很多用户的声音说，
啊，如果我都把菜准备好了，让机器人去做的话，那我为什么要让它做，而不是我自己做呢？
所以我们在这个辣椒炒肉这个任务中，啊，也加入了一个备菜的环节。
啊，
那像切肉，就是切整个这个肉片的一个过程，我们都是加入进去的。
这个大家可以想象一下，在我们日常的切肉过程中，其实相对这个动作还是比较复杂的。
因为它涉及到刀具和我们肉的一个来回的一个切割。
所以这个任务的成功率相对偏低一点。
对，那么这边呢，可以给大家看一下我们叠衣服和晾衣服的一个任务的，呃，一个示例。
对，大家可以看一下。
像我们这个叠衣服和晾衣服这个过程中呢，衣服的这个形态、状态，啊，是快速在变化的。
如果我们输出的是一个直接从起点到终点的一个做法呢，很明显是没有办法实施它，实现它过程中的一些，啊，纠正和纠偏的。
比如说这种情况下，我叠着过程中，啊，有一个外部的干扰，把这个衣服拿走了，啊，等等的。
那它的下一步应该怎么做，其实就要引入到我们刚刚说的世界动作模型，它要能够看到当前的是这个视觉的观测以后，
结合自己机器人本体的一些状态来判断我接下来应该做什么，以及我这样做了以后，它会产生什么样的后果和变化。
啊，在这种情况下，机器人叠衣服和晾衣服这种行为的，啊，能力表现上就有更多的抗干扰的能力了。
对，像我们晾衣服这一块的应用呢，也是我们目前在，
呃，整个这个机器人领域看到就是成功率目前做的最高的一项应用。
OK，然后这一块呢，是我们机器人的一个厨房的场景，大家可以也看一下。
啊，像我们这个左边的这个呢，就是完整的一个辣椒炒肉的一个场景。
里边包括了我们这个，呃，那切辣椒和这个切肉，啊，这尤其是这个切肉是更对比这个切辣椒要更有这个挑战性的一个动作。
啊，它整个这个操作的一个精细度和长程的，甚至长尾的这种，
啊，要，呃，环节要更多一些。
对，这个是我们在切的一个过程。
啊，它的一个成功率从、从最初始的38.2%，啊，到最后的68.9%，也是有了非常明显的一个进化的一个提升的。
对，这，呃，
OK，然后做意面这个任务，啊，值得一提的是，我们做意面的这个任务呢，在今年8月份的WRC展会上也持续的去做了一些演示。
啊，我们从这个展会的早上的开始，一直到我们，啊，晚上这个展会的结束，我们都是一直不停的去做这个任务的。
其实这个除了对你模型的能力的一个要求以外，其实还有的是对你整个机器人的可靠性和稳定性的一些考验。
比如说你没有一个可靠的，啊，可以持久运行的机器人本体的话，想要支撑这些任务的长时间运行，啊，也是有比较有难度的。对。
啊，那么接下来想跟大家分享的呢，是我们，啊，通用模型进化带来的一个系统架构的演进。
这个核心点是在于，大家可以看一下我们右边这一个简单的一个表单。
我、我不知道是否足够清晰哈。
其实核心想要讲的一个点是在我们的一个机器人的一个评测榜单里面。
啊，目前排在前几项的全都是，啊，以这个agent架构或者agent加这个WAM的这个，啊，
架构的方式来拿到了最高的任务成功率的。
啊，这个给我们的启发是，现有的通用大模型的一个能力的成长，其实对我们现在具身大脑模型的发展，啊，
带来了更多的一些参与的角色和它能发挥的作用。
当然在一些我们左边这一个，
呃，这个表单里面可以看到，在一些比较精细的这个任务里面，其实我们的VLA和一些世界动作模型的这个，啊，执行的能力会更强一点。
所以这个给我们的启发呢，就是通用、通用大模型的一个能力的提升呢，可能会在我们下一代体系的一个设计里面会参与更多的一个角色。
比如说我们当下的会用到System 2和System 1的一个架构。
那System 2呢，会采用到我们一些更加通用的大模型，或者一些agent。
啊，那System 1呢，可能会用到我们自己，啊，训练的一、一些自动化的世界动作模型，或者VLA的模型等等。
那它们之间的结合呢，可能把我们整个，啊，家庭场景中任务能够可执行的一个执行度和它整个的这个泛化率，啊，
能有一些非常明显的一些提升。
对，所以这一块是给，呃，当下的这个通用式、
通用模型的一个发展。
啊，对我们的一个非常重要的一个启发。
当然了，它的最底层仍然受限于我们机器人本体的控制和保护的一些策略。
比如说我，啊，
关节的一些限制啊，我的一个输出动作的频率啊等等的。
啊，那么最后呢，我们想说的是，机器人呢，啊，考验它的所有的这些任务的执行度，
或者是我们自我的进化。
自我进化呢，其实，啊，不只是在它的模型方面有体现，其实在我们整个机器人产品的硬件和设计方面也有非常多的这个反馈。
啊，我们认为只有把机器人长时间的去推入到这个用户家里面去试用、去体验，啊，然后才能持续的去自我的进化。
啊，我目前已经把机器人推广到500多个家庭里面去实际使用了，并且呢，累积的这个工作时长已经超过5万个小时。
啊，这个是我们最终的一个，呃，我们认为机器人真的要去进化，一定要去走的一步。
OK，啊，今天的分享就到这里，也非常感谢大家。啊，可以后续多多关注我们的工作，谢谢。
