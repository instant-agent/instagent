# 为快速演进的模型设计机器人硬件
# Building Robot Hardware for Rapidly Evolving Models

讲者 Speaker：Zhong Shen
时间 Time：2026-11-06 16:06–16:21（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

好，谢谢，谢谢吕俊的分享啊。
呃，吕俊介绍了很多怎么样让模型快速迭代的，呃，新方式，那下面我们就邀请，
呃，硬件负责人钟声来给我们介绍，呃，DYNA 的硬件负责人钟声来给我们介绍怎么样让硬件机器人能够接住这些模型的迭代。
请大家欢迎。
对，呃，好的，谢谢。
呃，所以……
我叫钟声，来自 Dyna Robotics。
呃，很高兴来到这里，和大家分享我们内部关于硬件开发的一些想法。
那么今天，我……
我今天的主题是：如何为快速迭代的模型打造机器人硬件。
嗯，
对，我认为总体来说，
呃，我想先谈谈如今我们在硬件开发中面临的一些挑战。
我认为其中一个挑战是硬件开发的侧重点各不相同。
我认为机器人也是一种产品，而产品都应兼具美观与实用性。
所以我认为，传统上有两个我们比较熟悉的目标。
一个是工业机器人。
工业机器人的设计目标是精确、可重复、耐用，并胜任生产线等场景中明确规定的任务。
嗯，所以在机械设计方面，呃……
会非常侧重刚性，而这会导致，比如说，形成一种非常……
较低的负载与机械臂自重之比。
所以，如果我们考虑一下，比如说……
一个非常……怎么说呢……
比如在……广泛使用的库卡机械臂。
在研究领域广泛使用的库卡机械臂，其负载与机械臂自重之比通常在……范围内。
比如说，0.3到0.5。与……相比，这个比值相对来说不算高。
如今我们使用的人形机器人手臂。
所以我认为，另一个方面，也就是另一个目的，是……
这些机器人硬件是供研究使用的平台。
嗯，我觉得这……
作为研究平台，主要目的是推动技术突破。
就是为了实现一些过去非常、非常……的能力。
突破过去非常困难、甚至根本不可能实现的技术难题。
嗯，我想到的一个例子是NASA在2016年制造的那款人形机器人。
据报道，它的造价约为200万美元，确实相当高。
我觉得，我觉得，嗯……
不过，如今机器人的成本已经大幅下降。
嗯……
你知道，得益于相关技术的迅猛发展，
这个领域……
但我认为，这个判断仍然成立：科研平台……
呃，优先追求科研突破，而不是……
可靠性和成本。
所以我认为，对我们研发的通用机器人来说，需要兼顾这两方面。
一方面，我们确实需要让机器人具备新能力，从而开拓新的应用场景，并推动实际部署。
而另一方面，
我们也必须高度重视机器人的耐用性和成本，才能让它们真正走进现实场景。
嗯，
我认为，另一个挑战是模型和硬件的迭代速度不匹配。
我认为，这和我们在软硬件协同上遇到的挑战类似。
所以，嗯，
但我觉得，对于传统产品来说，即使软硬件的开发节奏不同，
我们其实可以……
通常我们会有非常明确的产品需求。
比如，如果硬件团队和软件团队……
即使双方的迭代速度无法同步，也可以在项目启动前就产品需求达成一致。
但对于通用机器人来说，这就更难了，因为它确实……
很难界定……
很难制定长期稳定不变的需求，因为我们面向的应用场景太多了。
嗯，
比如，假设我们每周都有一次……
连续 24 周，每周更新一次模型，嗯……
这意味着我们会有 24 个……
至少有 24 次机会调整模型配置、尝试新想法。
但与此同时，我觉得我们最多只能进行一两次重大的硬件迭代。
所以，假设模型团队有了一个绝妙的想法，并在第 12 周完成了验证，想要调整某项硬件功能，
那基本上是不可能的。
所以我觉得，针对这种情况，
嗯，对 Dyna 来说，解决办法是，我们希望硬件在设计上……
把硬件需求定义得足够清晰，同时让它在模型经过多年迭代后仍然适用。
我认为，对 Dyna 来说，解决这个问题的办法是……
可预测的硬件设计。
我说的“可预测性”，其实包含两个方面，
两个方面。
一方面，我们希望硬件平台的运动和行为具有可预测性，让模型能够提前预测；同时还要兼顾可靠性和成本。
另一方面，我们希望硬件平台提供一个稳定的接口，让快速迭代的模型在不断演进的过程中，仍能复用同一个实体平台。
所以，在硬件方面，我觉得我们可以……
把它分成两类问题。
一类是运动和……
也就是说，我们希望机器人在物理层面作出响应，
呃……
抱歉，我们希望……
硬件的物理运动及其响应，都要能让模型预测。另一类是感知。
所以，我们希望硬件平台能提供可靠的反馈，准确反映现实世界中的物理状态，以及……
让模型能够从中学习。
嗯，为了做到这一点，我觉得，比如说……
比如，关节执行器的传动方案会对运动和感知产生显著影响。
所以我会以此为例，说明我们如何运用这些设计原则来……
硬件开发。
比如，在运动方面，
嗯，我们刚刚发布了 Dyna 2.1。如果你看过演示，可能已经注意到，我们采用了行星……
执行器，而不是谐波传动执行器。
这样选择背后的原因，其实有两个方面。
一是我们希望尽量减小内部阻力，
也就是传动损耗；另一个原因是，我们希望执行器模型更简单、更直观，便于模型适配。
嗯，
所以，如果看图的左侧，这是其他研究人员此前发表的结果。他们使用了相同的电机和相近的减速比，嗯……
谐波传动的损耗大约会高出一倍，嗯……
其内部阻力大约是行星齿轮箱的两倍。
对，第二个方面是执行器模型。
我认为，谐波传动的建模要求其实更复杂。
我们需要更精细、更复杂的模型，才能准确反映谐波传动的性能。
而且，呃，
这里有两个例子。
其中一个是滞后现象。
我们知道，谐波传动内部有柔性齿轮，其变形不仅取决于当前输入的扭矩，还与之前的受载情况有关。
这会使谐波传动的建模变得相当复杂。
第二个是内部阻力，它实际上会随动态载荷条件和温度变化而变化。
所以，总的来说，谐波传动关节执行器并非无法建模，但相比结构较简单的行星齿轮传动，建模要复杂得多。
因此，基于这些考虑，我们的思路是降低内部阻力，简化执行器模型。
采用行星齿轮传动的情况。
这里展示一项我们的内部测试结果。基本上，我们……
我们让机器人执行一个非常简单的……
圆周运动。
并且采用相同的输入输出策略。
嗯，左边这个是在仿真环境中做的，而……
下面两张图显示的是位置跟踪误差。
中间的是我们的机器人 Taku，
也在做同样的动作，而且……
采用相同的输入输出策略。
右边这张图展示的主要是左边和中间两种情况下的轨迹差异。
双手。
这里我想强调的一点是，跟踪……有所提升。
从仿真迁移到实体机器人时，均方根跟踪误差会增大。
所以，这个是来自我们的……
呃，根据我们的测试结果，这个误差只有 0.3 毫米。
所以我认为，这在一定程度上证明，采用这种行星齿轮传动装置，我们确实可以实现相当好的……
这是从仿真迁移到真实机器人上的结果。
呃。
对，第二部分是感知。
所以，呃……
我认为，呃……
最……最大的，呃……
对传动方案选择影响最大的是……
电流到扭矩的映射关系是否清晰。
所以我认为，总的来说，大多数机器人应用都涉及大量接触操作。要完成这类操作，机械臂和……
呃，末端执行器将是机器人与物理世界交互的关键。
而且，呃……
呃，我们还需要……
通过力反馈来引导运动……
机器人的行为。
我想，当然也有其他方法，比如给机器人加装关节扭矩传感器。但我们之所以选择另一种方式，是因为……
就是，这将会，我的意思是……
这超出了本次报告的讨论范围。
所以我就重点讲一下……
电流到扭矩的转换透明性。
那么，从底部开始……
从下面的示意图可以清楚地看到，如果我们想估算外力，
我们首先需要一个非常精确的执行器模型，才能估算出关节扭矩。
因此，如果采用结构简单、更容易建模的执行器传动方式，我们就能建立足够精确的执行器模型，从而获得非常准确的关节……
非常精确的关节扭矩估计，进而让我们能够很好地……
外力估计。
嗯，对。
所以，为了验证这一点，我们在内部做了一些仿真。
呃，首先，……
我们做的一项测试，是在机器人的手腕和肘部同时施加外力。
施加的力大约是15牛顿。
沿Y轴方向施加。
从图中可以看到，……的平均绝对误差……
手腕处的平均绝对误差约为1.39牛顿，肘部约为0.8牛顿。
嗯，对，所以……
补充说明一下，这些只是仿真结果。不过，最新文献中的基线结果大约是1.05……
牛顿，这一结果来自一款六自由度机械臂。
那项研究也采用了……
行星传动方案。
对，所以……
最后，我想总结一下，我们是如何解决硬件难以跟上快速发展步伐的问题的……
模型不断发展，我们的解决办法是让硬件的运动表现可预测，以适应持续进化的智能。也就是说，我们希望硬件的运动能够让模型……
准确预测；同时，我们也希望硬件平台能提供模型可以信赖的可靠反馈。
简而言之，我们希望通过硬件设计缩小仿真与现实之间的差距，让硬件能够真正用得足够久，以便……
快速迭代的模型。
最后一页主要是说，我们正在量产这一代机器人，同时也在探索下一代产品。
所以，我们在中国和美国都有很多职位空缺。
欢迎了解一下。如果感兴趣，随时给我们发邮件。我的分享就到这里，谢谢大家。
好的。

## English

Thank you. And thank you, Lyu Jun, for your presentation.
Lyu Jun has introduced many new ways to iterate on models quickly. Next, let’s welcome…
…Zhong Sheng, DYNA’s head of hardware, to explain how robot hardware can keep up with these rapid model iterations.
Please join me in welcoming him.
对，呃， Okay, thank you.
呃， So, uh,
my name is Zhong Sheng, I'm from Dyna Robotics.
Uh, it's great, great pleasure to be here and present and share some ideas we, uh, we, we have internally about hardware development.
So today my, uh,
my topic will be building robot hardware for rapid evolving models.
Um,
yeah, so I think in general,
uh, uh, we, we, I want to start with some, some, some, uh, challenges we face for hardware devel, uh, development these days.
Uh, and I think one is the, uh, uh, different hardware priorities.
So I think robots are also considered as products, and products have, are beautiful purposes.
So I think traditionally there are two familiar purposes.
One is industrial robots.
Um, so I think they are built, uh, for precision, for repeatability, for durability, uh, and for also for well-defined tasks such as, uh, you know, for, um, uh, production lines.
Um, so, uh, there are mechanical design, well, uh,
highly biased on the, uh, I think the, the, the stiffness and also, and, and that will result in, uh, I think for, for example, a very, uh, kind of, uh,
lower, uh, payload to arm mass.
So if you consider, say,
a, a very, uh, like,
uh, uh, the KUKA arm that is, uh, widely used in,
in, in the, uh, research, in, in, uh, community, the payload ratio, uh, payload to arm mass ratio is normally in the range of, uh,
say, 0.3 to 0.5, which is, uh, relatively, not very high compared to the, uh,
uh, humanoid, uh, arms we use these days.
So I think the other thing, the other purpose for, uh,
robots is robot hardware is for, uh, research platforms.
Um, and I think the, that, uh,
for research platform, the purpose is mainly for, uh, breakthroughs,
like to, to enable capabilities that was not, uh, was very, very,
very difficult or was actually impossible before.
Um, I think one example would be the, uh, you know, this, this humanoid robots built by, uh, NASA back in 2016.
So it, it is reported the cost will be around, uh, 2 million US dollars, which is, uh, quite, quite high.
I, I think, I think, uh,
this not, uh, the robot cost these days has dropped significantly.
Um,
you know, due to the fast booming,
uh, field.
But I think the assumption still holds that, uh, you know, research platforms,
uh, uh, prioritize the, uh, you know, uh, break, uh, research breakthroughs instead of, uh,
robustness and cost.
So I think for, for, for our case, for general purpose robots, it's, it's a bit of both worlds.
So one, one side we, we, we do need to en-enable, uh, new capabilities so that we could unlock new, uh, uh, uh, applications and also deployments.
And on the other, the other side,
we do need to care a lot about the, uh, durability and also the cost of the robot so that we can deploy robots, uh, in the real world.
Um,
so another, uh, challenge I think is the mismatch on, uh, kind of, uh, model iteration speed and also, uh, hardware iteration speed.
I think this is a similar challenge we have for, for example, hardware and software.
So, uh,
but I think for traditional products, um, like we, uh, even if they have different pace on, uh, developing,
like, uh, we could actually, uh,
normally we have a very, very well-defined, uh, product requirements.
So for example, if a research, uh, if a hardware team and software team,
they, they cannot be aligned on the, uh, iteration speed, they actually can align on the product requirements, uh, even before the project starts.
But, but this is more challenging for general purpose robots because it's really, uh,
hard to define, uh, uh,
long-lasting, not changing, uh, requirements because we are aiming for so many different applications.
Um,
so here just for, for example, if we assume, uh, we have a weekly, uh,
uh, updated model, uh, for 24 weeks, um,
and that means we have 24, uh, kind of, uh,
at least 24, uh, opportunities to, to change set model setup to, to try new ideas.
Uh, but at the same time, uh, I think we can only afford one or two major hardware iterations.
So assuming, like for the, for the model team has a brilliant idea and, and validated, uh, in, in 12, in week 12 and want to do some hardware feature change,
that's kind of impossible.
So I think for this,
uh, the, uh, the solution for that for, for, for Dyna is we, we, we want to have a hardware defini-, uh, hardware, uh, kind of, uh,
requirement definition that is clear enough and also can be re-, uh, still, still relevant across, uh, years of model iteration.
And I think, uh, in Dyna, the answer for that is to have, uh,
predictable hardware design.
So by predictability, I mean, uh, actually two,
two aspects.
One is, um, we want the hardware platform to, to move, to behave so that models can pre-predict, uh, and also alongside, uh, robustness and cost.
And the other side is we want the hardware platform to be a stable interface so that, uh, fast-evolving models actually can, can, can reuse this, uh, physical platform, uh, as it evolves.
So, um, and, and for hardware, I think we can, uh,
like split that into two, two kind of problems, problems.
One is the, uh, motion and,
uh, which means we want the robot to physically respond,
uh, uh,
sorry, we want the, uh, uh,
the, the hardware to, uh, to physically move and, uh, uh, the also the response that the models actually can, can predict. And the other one is the sensing.
So we, we, we want the hardware platform to actually have reliable feedbacks, uh, that can reflect the actual physical state, uh, in the real world and, and the, the,
the model can learn.
Um, so to, to do this, I think, for example, uh,
uh, like the transmission, uh, joint actuator transmission choice will be, uh, have significant effects on both, uh, motion and sensing.
So I will use that as an example, uh, to, to explain how we use this design principles, uh, for, uh,
hardware development.
So for example, for the motion side,
um, actually if, uh, we, we actually just released our Dyna 2.1, um, and if you have seen our demo, I think you probably already noticed that we actually use, uh, planetary, uh,
actuators over, uh, harmonic.
And, uh, the, the rationale behind that actually, uh, uh, have two, uh, two parts.
One is, uh, we want to actually minimize internal resistance of the, uh,
transmission loss, and the other one is we want to have a simpler and eas-, uh, uh, uh, straightforward, uh, actuator model so that the models can, can be adapted to.
Um,
so, uh, if you look at the, uh, left side of the plot, this is a published, uh, result from previous, uh, researchers that actually we're giving the same motor and similar gear ratios, um,
harmonica drives will have approximately two times, uh,
uh, internal resistance compared to, uh, uh, planetary gearbox.
So yeah, so and the second part is the, uh, the actuator model.
I think, uh, for harmonic drives, the modeling demands is actually more complex.
Uh, we will require more, uh, detailed and complex model to actually, uh, reflect the, the performance of, of harmonica drives.
And, uh,
uh, here are some, uh, two examples.
One is the hysteresis.
So, uh, as we know, there are soft gears inside the harmonic drive and, uh, the deformation will actually depend not only on the current torque, uh, input, but also the previous loadings,
and which will make the, uh, model, which will make modeling the, uh, harmonic drive quite complex.
And the second one is the, uh, in-internal resistance actually changes with the, uh, dynamic loading conditions and temperature conditions.
So all, uh, altogether, this will make, uh, uh, modeling a harmonica joint, uh, joint actuator not impossible, but much more complex compared to a simpler planetary, uh, transmission.
So, uh, based on that, our, our rationale is to reduce the resistance and simplify the actuator model, uh,
with planetary transmissions.
Um, just to show one of our internal testing results, basically we,
uh, we just use, uh, we let the robot, uh, to follow a very simple, uh, uh,
circular, circular motion,
uh, and with the same I/O policy.
Um, so the left one is we actually do that in the module environment and, uh,
uh, the, the, uh, the two plots down, uh, at the below are, are the, uh, position tracking arrows.
The middle one is the our robot Taku,
uh, doing the same motions and also, uh,
with the same I/O policy.
And the right one is basically the trajectory difference on the left and right, uh,
hands.
So one thing I want to emphasize here is actually the, uh, increase in tracking, uh,
rooming square arrow for simulation to hardware.
So this is, uh, from our,
uh, testing results, this is only 0.3 mm.
So I think this is a kind of proof that with this, uh, planetary gearbox trans- transmission, we can actually achieve quite good, uh,
results from, uh, simulation to, uh, real robot.
Uh.
Yeah, the second part is sensing.
So, uh,
I think, uh,
the, the biggest, uh,
influence on, on, uh, trans-, uh, transmission selection is the,
uh, current to torque transparency.
So, uh, I think in general, uh, most ro-, uh, robot applications are contact-rich, uh, manipulations and also we will need, uh, like for, for contact-rich, uh, manipulations, the arms and,
uh, end effectors, uh, will be central to the interaction with the physical world.
And, uh,
uh, we also need,
uh, kind of force feed-feedback to, uh, guide the, uh, uh, mo-, uh,
robot behaviors.
So, uh, I think, uh, well, there are, there are ways, for example, to, uh, like adding, uh, joint torque sensors to, to the robot, but, uh, uh, the reason why we, we choose a different, uh, way, uh,
is will, will be, I mean,
beyond the scope of this talk.
So I will just focus on the, uh, uh,
current to torque transparency.
So from the bottom, uh,
uh, diagram, it's, it's quite clear that if we, if we want to get the external force estimation,
we need a, uh, we need both a, a, a very ac-ac-accurate actuator model to get the joint torque estimation first.
So if we, uh, by having a very simple and easier to model, uh, uh, actuator, uh, transmission method, we can actually have a, a ac-, uh, accurate enough actuator model to give us a very joint,
a very accurate joint torque estimation and thus to give us a very good, uh,
external force estimation.
Uh, yeah,
so, so to, to prove that, I think we did some, uh, simulations, uh, in-house.
Uh, so one, one, uh,
one of the tests we did is actually to apply, uh, external force on both the, uh, the wrist and also the, the elbow, uh, for, uh, for our robot.
And, uh, uh, like it's a 15 N, uh, force,
uh, applied on the y-axis.
Uh, so at from, from plot, you could see that for the, uh, mean absolute arrow for the, uh,
uh, for the wrist is around 1.39 N and for the elbow is about 0.8 N.
Um, yeah, so,
uh, this is only the sim-, uh, just for context, this is only the simulation results, but, uh, we have some, uh, very la-latest literature baseline, which is about 1.05, uh,
N from, uh, arc's arm, which is, uh, 6th of arc, uh, robotic arm.
That also use, uh,
uh, planetary solutions.
So yeah,
uh, and I think to conclude, uh, uh, the, the, the way we solve, uh, uh, hardware for fast evolving, uh, uh,
models is to have predictable hardware for evolving, uh, intelligence and, uh, by that we mean for, uh, we want the, uh, the hardware have the, to have motion that the model can,
can predict and also we want, uh, uh, hardware platform to provide reliable feedbacks that the models can trust.
So in short, we want to design the hardware to narrow the symmetrical gap so that the hardware can actually last long enough for, uh,
fast evolving, uh, models.
Um, so last page is basically we, we are actually, uh, mass produce our current generation of robots and, uh, also exploring the next generation.
So, uh, we have a lot of jobs, uh, positions open, both in, in China and in the US.
So feel free to take a look and, uh, get us a, uh, email if you're interested. Yeah, that's all. Thank you.
All right.

## 原文 Original

好，谢谢，谢谢吕俊的分享啊。
呃，吕俊介绍了很多怎么样让模型快速迭代的，呃，新方式，那下面我们就邀请，
呃，硬件负责人钟声来给我们介绍，呃，DYNA 的硬件负责人钟声来给我们介绍怎么样让硬件机器人能够接住这些模型的迭代。
请大家欢迎。
对，呃， Okay, thank you.
呃， So, uh,
my name is Zhong Sheng, I'm from Dyna Robotics.
Uh, it's great, great pleasure to be here and present and share some ideas we, uh, we, we have internally about hardware development.
So today my, uh,
my topic will be building robot hardware for rapid evolving models.
Um,
yeah, so I think in general,
uh, uh, we, we, I want to start with some, some, some, uh, challenges we face for hardware devel, uh, development these days.
Uh, and I think one is the, uh, uh, different hardware priorities.
So I think robots are also considered as products, and products have, are beautiful purposes.
So I think traditionally there are two familiar purposes.
One is industrial robots.
Um, so I think they are built, uh, for precision, for repeatability, for durability, uh, and for also for well-defined tasks such as, uh, you know, for, um, uh, production lines.
Um, so, uh, there are mechanical design, well, uh,
highly biased on the, uh, I think the, the, the stiffness and also, and, and that will result in, uh, I think for, for example, a very, uh, kind of, uh,
lower, uh, payload to arm mass.
So if you consider, say,
a, a very, uh, like,
uh, uh, the KUKA arm that is, uh, widely used in,
in, in the, uh, research, in, in, uh, community, the payload ratio, uh, payload to arm mass ratio is normally in the range of, uh,
say, 0.3 to 0.5, which is, uh, relatively, not very high compared to the, uh,
uh, humanoid, uh, arms we use these days.
So I think the other thing, the other purpose for, uh,
robots is robot hardware is for, uh, research platforms.
Um, and I think the, that, uh,
for research platform, the purpose is mainly for, uh, breakthroughs,
like to, to enable capabilities that was not, uh, was very, very,
very difficult or was actually impossible before.
Um, I think one example would be the, uh, you know, this, this humanoid robots built by, uh, NASA back in 2016.
So it, it is reported the cost will be around, uh, 2 million US dollars, which is, uh, quite, quite high.
I, I think, I think, uh,
this not, uh, the robot cost these days has dropped significantly.
Um,
you know, due to the fast booming,
uh, field.
But I think the assumption still holds that, uh, you know, research platforms,
uh, uh, prioritize the, uh, you know, uh, break, uh, research breakthroughs instead of, uh,
robustness and cost.
So I think for, for, for our case, for general purpose robots, it's, it's a bit of both worlds.
So one, one side we, we, we do need to en-enable, uh, new capabilities so that we could unlock new, uh, uh, uh, applications and also deployments.
And on the other, the other side,
we do need to care a lot about the, uh, durability and also the cost of the robot so that we can deploy robots, uh, in the real world.
Um,
so another, uh, challenge I think is the mismatch on, uh, kind of, uh, model iteration speed and also, uh, hardware iteration speed.
I think this is a similar challenge we have for, for example, hardware and software.
So, uh,
but I think for traditional products, um, like we, uh, even if they have different pace on, uh, developing,
like, uh, we could actually, uh,
normally we have a very, very well-defined, uh, product requirements.
So for example, if a research, uh, if a hardware team and software team,
they, they cannot be aligned on the, uh, iteration speed, they actually can align on the product requirements, uh, even before the project starts.
But, but this is more challenging for general purpose robots because it's really, uh,
hard to define, uh, uh,
long-lasting, not changing, uh, requirements because we are aiming for so many different applications.
Um,
so here just for, for example, if we assume, uh, we have a weekly, uh,
uh, updated model, uh, for 24 weeks, um,
and that means we have 24, uh, kind of, uh,
at least 24, uh, opportunities to, to change set model setup to, to try new ideas.
Uh, but at the same time, uh, I think we can only afford one or two major hardware iterations.
So assuming, like for the, for the model team has a brilliant idea and, and validated, uh, in, in 12, in week 12 and want to do some hardware feature change,
that's kind of impossible.
So I think for this,
uh, the, uh, the solution for that for, for, for Dyna is we, we, we want to have a hardware defini-, uh, hardware, uh, kind of, uh,
requirement definition that is clear enough and also can be re-, uh, still, still relevant across, uh, years of model iteration.
And I think, uh, in Dyna, the answer for that is to have, uh,
predictable hardware design.
So by predictability, I mean, uh, actually two,
two aspects.
One is, um, we want the hardware platform to, to move, to behave so that models can pre-predict, uh, and also alongside, uh, robustness and cost.
And the other side is we want the hardware platform to be a stable interface so that, uh, fast-evolving models actually can, can, can reuse this, uh, physical platform, uh, as it evolves.
So, um, and, and for hardware, I think we can, uh,
like split that into two, two kind of problems, problems.
One is the, uh, motion and,
uh, which means we want the robot to physically respond,
uh, uh,
sorry, we want the, uh, uh,
the, the hardware to, uh, to physically move and, uh, uh, the also the response that the models actually can, can predict. And the other one is the sensing.
So we, we, we want the hardware platform to actually have reliable feedbacks, uh, that can reflect the actual physical state, uh, in the real world and, and the, the,
the model can learn.
Um, so to, to do this, I think, for example, uh,
uh, like the transmission, uh, joint actuator transmission choice will be, uh, have significant effects on both, uh, motion and sensing.
So I will use that as an example, uh, to, to explain how we use this design principles, uh, for, uh,
hardware development.
So for example, for the motion side,
um, actually if, uh, we, we actually just released our Dyna 2.1, um, and if you have seen our demo, I think you probably already noticed that we actually use, uh, planetary, uh,
actuators over, uh, harmonic.
And, uh, the, the rationale behind that actually, uh, uh, have two, uh, two parts.
One is, uh, we want to actually minimize internal resistance of the, uh,
transmission loss, and the other one is we want to have a simpler and eas-, uh, uh, uh, straightforward, uh, actuator model so that the models can, can be adapted to.
Um,
so, uh, if you look at the, uh, left side of the plot, this is a published, uh, result from previous, uh, researchers that actually we're giving the same motor and similar gear ratios, um,
harmonica drives will have approximately two times, uh,
uh, internal resistance compared to, uh, uh, planetary gearbox.
So yeah, so and the second part is the, uh, the actuator model.
I think, uh, for harmonic drives, the modeling demands is actually more complex.
Uh, we will require more, uh, detailed and complex model to actually, uh, reflect the, the performance of, of harmonica drives.
And, uh,
uh, here are some, uh, two examples.
One is the hysteresis.
So, uh, as we know, there are soft gears inside the harmonic drive and, uh, the deformation will actually depend not only on the current torque, uh, input, but also the previous loadings,
and which will make the, uh, model, which will make modeling the, uh, harmonic drive quite complex.
And the second one is the, uh, in-internal resistance actually changes with the, uh, dynamic loading conditions and temperature conditions.
So all, uh, altogether, this will make, uh, uh, modeling a harmonica joint, uh, joint actuator not impossible, but much more complex compared to a simpler planetary, uh, transmission.
So, uh, based on that, our, our rationale is to reduce the resistance and simplify the actuator model, uh,
with planetary transmissions.
Um, just to show one of our internal testing results, basically we,
uh, we just use, uh, we let the robot, uh, to follow a very simple, uh, uh,
circular, circular motion,
uh, and with the same I/O policy.
Um, so the left one is we actually do that in the module environment and, uh,
uh, the, the, uh, the two plots down, uh, at the below are, are the, uh, position tracking arrows.
The middle one is the our robot Taku,
uh, doing the same motions and also, uh,
with the same I/O policy.
And the right one is basically the trajectory difference on the left and right, uh,
hands.
So one thing I want to emphasize here is actually the, uh, increase in tracking, uh,
rooming square arrow for simulation to hardware.
So this is, uh, from our,
uh, testing results, this is only 0.3 mm.
So I think this is a kind of proof that with this, uh, planetary gearbox trans- transmission, we can actually achieve quite good, uh,
results from, uh, simulation to, uh, real robot.
Uh.
Yeah, the second part is sensing.
So, uh,
I think, uh,
the, the biggest, uh,
influence on, on, uh, trans-, uh, transmission selection is the,
uh, current to torque transparency.
So, uh, I think in general, uh, most ro-, uh, robot applications are contact-rich, uh, manipulations and also we will need, uh, like for, for contact-rich, uh, manipulations, the arms and,
uh, end effectors, uh, will be central to the interaction with the physical world.
And, uh,
uh, we also need,
uh, kind of force feed-feedback to, uh, guide the, uh, uh, mo-, uh,
robot behaviors.
So, uh, I think, uh, well, there are, there are ways, for example, to, uh, like adding, uh, joint torque sensors to, to the robot, but, uh, uh, the reason why we, we choose a different, uh, way, uh,
is will, will be, I mean,
beyond the scope of this talk.
So I will just focus on the, uh, uh,
current to torque transparency.
So from the bottom, uh,
uh, diagram, it's, it's quite clear that if we, if we want to get the external force estimation,
we need a, uh, we need both a, a, a very ac-ac-accurate actuator model to get the joint torque estimation first.
So if we, uh, by having a very simple and easier to model, uh, uh, actuator, uh, transmission method, we can actually have a, a ac-, uh, accurate enough actuator model to give us a very joint,
a very accurate joint torque estimation and thus to give us a very good, uh,
external force estimation.
Uh, yeah,
so, so to, to prove that, I think we did some, uh, simulations, uh, in-house.
Uh, so one, one, uh,
one of the tests we did is actually to apply, uh, external force on both the, uh, the wrist and also the, the elbow, uh, for, uh, for our robot.
And, uh, uh, like it's a 15 N, uh, force,
uh, applied on the y-axis.
Uh, so at from, from plot, you could see that for the, uh, mean absolute arrow for the, uh,
uh, for the wrist is around 1.39 N and for the elbow is about 0.8 N.
Um, yeah, so,
uh, this is only the sim-, uh, just for context, this is only the simulation results, but, uh, we have some, uh, very la-latest literature baseline, which is about 1.05, uh,
N from, uh, arc's arm, which is, uh, 6th of arc, uh, robotic arm.
That also use, uh,
uh, planetary solutions.
So yeah,
uh, and I think to conclude, uh, uh, the, the, the way we solve, uh, uh, hardware for fast evolving, uh, uh,
models is to have predictable hardware for evolving, uh, intelligence and, uh, by that we mean for, uh, we want the, uh, the hardware have the, to have motion that the model can,
can predict and also we want, uh, uh, hardware platform to provide reliable feedbacks that the models can trust.
So in short, we want to design the hardware to narrow the symmetrical gap so that the hardware can actually last long enough for, uh,
fast evolving, uh, models.
Um, so last page is basically we, we are actually, uh, mass produce our current generation of robots and, uh, also exploring the next generation.
So, uh, we have a lot of jobs, uh, positions open, both in, in China and in the US.
So feel free to take a look and, uh, get us a, uh, email if you're interested. Yeah, that's all. Thank you.
All right.
