# Physical AI为什么还需要超越VLA？
# Beyond Vision-Language-Action: First Principles for Building Physical AI

讲者 Speaker：何文智
时间 Time：2026-11-06 14:18–14:31（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

好，非常感谢 Ronnie 的分享啊，这个是真正的研发精神，我希望大家都感受到了。
啊，下面我们请何文治老师来给我们好好的啊，聊一下 physical AI。
啊，他作为一个产品总监，嗯，是 AI Mongo Robotics 的产品总监，他有很多独特的见解，请大家欢迎。
呃，大家下午好，我是来自安徽莫甲集齐人啊，
负责工业啊，
具身智能这一块的啊，产品负责人。
然后我们呃主要产品就是面向工业生产中的一个呃智能化的机器人。
呃，所以说啊，
右边的图片是我们啊，目前已经啊，已经推出的第一款产品，并且在下个月会在我们啊，
合作伙伴的苏州工厂会上线部署。
呃，因为我对我们来说，
安徽莫甲机器人来说，我们是软硬结合啊，
可能是更多的偏硬件。
呃，所以说在我们研发，包括推广跟客户试用的过程中，我们就发现啊，目前不管是我们的传统模型，还是呃微软 VRA 模型，
都存在一个就是部署困难。
这与我们啊，
工业生产的一个特点有关，
可能各位呃，可能都在软件领域，
呃，工业实际现场啊，它的要求精度非常高，节拍非常快，然后稳定性要求也非常高。
所以说啊，用了上了 VRA 模型之后，
它就达不到稳定性和精确度，这是呃，对工业生产来说非常致命的。
呃，但是如果用传统的模型，
用了模型或者其他的视觉模型啊，就会有一个非常也非常严重的问题，就是啊，客户的产品非常多，种类也非常多啊，每一个工厂，
甚至每一条产品线上，都会有非常多的不同类型的产品，形状、颜色。
所以说造成我们呃，在传统模型这一块要啊，训练啊，要部署，包括调试，要花费非常多的人力啊，每个公司啊，每个客户，
我们都要派人长期的去调试和啊，值守。
所以说这个成本对我们呃，做产品的，做机器人产品的公司来说，也是啊，不可持续的，也是没法长久的。
啊，所以说呃，整个行业现在也都面临着这个问题啊，也值得大家软件层面的高手啊，能够啊，都解决。
但是说实话啊，
客户的需求还是非常大的，我们呃，是接，我们是不断的接到各种啊，工业产品的那个这个需求，但是就是应用起来啊，
碰到各种各样的问题。
所以说引出我们今天的话题就是，怎么样构建啊，超越视觉语言动作模型，来构建物理人工智能的第一性原理。
啊，我们的理念也是啊，智能不仅是做选择，机器人不不仅是做选择动作，还要感知动作的结果，并且能修正下一步行动。
下下面是 VRA 带来的能力，当然首先是语语义识别，还有动作的泛化，但它存在着一个问题，就是物理状态不完全可见，
仅凭外部的图像，你是没法完全观察到接触力、滑动，尤其机器人的呃，
双夹爪或者是灵巧手抓有没有抓稳，产产生没产生一些细微的滑动，这个是我们目前摩擦，还有这些误差，这是我们目前啊，
正在攻克的这一这一个内容。
所以说向哪里移动，不代表是接触是否正确，超越 VRA 意味着我们需要构建更丰富的闭环，感知闭环，并非完全放弃 VRA。
啊，下面是以我们的一个解决的思路啊，这个还没有说完全在呃，实践或者说部署中应用。
第一个就是说，我们从感知到估计与预测，再到行动，再到行动之后会检测偏差，
然后或者失败来调整动作，并保留经验，再返回到下一轮循环。
呃，下面介绍一下目前的一些主流的呃，主流的方向，就是都是从单一策略走向系统的解决方法，包括啊，
Google DeepMind，呃，具身推理加动作模型，还有英伟达的双系统通用的 VRA，还有视觉模型等等啊，
这里就不用赘述了。
他们他们的一些特点就是说呃，不仅仅是视觉语言，还加了触觉，加了呃，
就是虚拟的一个仿真，再加上人工的一个合成，综合来预测能啊，对未来的状态进行准确的预测。
这是他们的一个一个呃，技术特点和一个主要的方向。
呃，这页就是介绍一下我们现在的一些感知架构。
呃，说实话，我们机器人现在啊，包括人形机器人呃，工业工业的更加，现在是传感器越堆越多啊，
我们可能看到的有激光雷达啊，有啊，视深度视觉，有力矩传感器，有超声波雷达，包括啊，普通的 RGB 相机，呃，
所以说怎么样能把这些呃，传感器的进行一个非常无缝的融合，也是我们现在所面临的一个难题啊。
我们感知架构啊，从图上看，呃，一个是眼睛的视觉，它可以观察到物体的六维位置，包括它的一个深度啊，
能够知道目标在哪里啊，力矩传感器装在我们关节部分，可以检测到有没有撞击，有没有啊，负载，包括是加了多大的力。
呃，触觉传感器是主要放在我们的灵巧手上面，能够感觉到摩擦力和滑动变形啊，本体的感知，包括关节位置、速度，
还有底盘状态，呃，知道是机器人自身在做什么。
呃，我们的解决思路有五个部分，五个功能，当然跟自动驾驶也是类似，从 L1 到 L5 呃，从最基础的运动控制啊，
到记忆，到任务，
自动的任务规划，再到啊，目标语言控制，对应的三类模型，包括学习模型、局部改进啊，经验证后再沉淀的学习模型啊，
还有评价模型、衡量运动技能、任务和工业价值的啊，最后现在也是大家攻克的记忆模型，跨层存储、注册和检索。
呃，这一栏就是我们的一个架构，任包括任认知和规划、技能和运行啊，还有个物理，到最后的物理的控制，这一这一块呃，
可能我们有有点跟消费者消费级或者商业级不同的是，我们工业方面有一个对安全的一个非常苛刻的要求吧，或者说啊，
就是独立的安全监督，包括运动限制、碰撞保护、停止与故障处理，不能依赖模型来判断或者决策，
这一块必须有一套单独的物理或者是我们的基础来呃，基础的一些啊，包括我们那个呃，当然呃，工业上用 PLC 啊，
或者是 PCB 板呃，比较多的来通过自己人工手动做的安全策略来进行呃，做安全监督，不能依赖大模型。
呃，这个是我们也是我们产品的一个主要应用方向，
一个搬箱子的，所以说呃，围绕工业价值这一块，在工业场景，我们是呃，认为是轮式的平台比较合适，它啊，一个是导呃，
一个是稳定性足够高，比起双足的，再一个就是说我们的续航啊，呃，控制更加的续航更加的呃，长，然后控制能更加的精准和便捷。
当然我们也可以通过呃，工业系统集成跟客户的现场的系统，包括 MICE 系统进行无缝的对接啊，任务的下发或者是任务的反馈。
呃，这个是我们的一个举例啊，任务目标就说为某个工位进行补料，并并安装一个零件，这一个简单的场景，
对应的是任务下发、导航对接、感知抓取，还有转运装载、验证上报。
在转运装载这个过程中，经常发生的接触异常，包括就是装配不对、意外受力或者是滑动或安装偏差，这块就要求我们的系统能停止、撤回和重新估计。
最后把这一类呃，经验能够回回滚到我们的系统模型中啊，
来提升我们模模型的一个能力。
所以说只有物理结果经过验证，任务才算完成。
呃，这一块就是说让每一次部署来改进下一次部署，也跟我们上一篇的也类似啊，从我们的第一个采集真实经历，整理多模态数据，
到仿真与预测、训练与评价、审核与发布啊，到经验形成能力啊，这也是比较理论性的啊。
呃，
这一块就是依据验证结果提升能力，并非只追只追求那个模型的规模。
而以能力的门槛并非而非那个模型的大小来决定我们那个我们工业场景适用的模型，所以说我们也是呃，我们的思路也是通过呃，
VRM 模型，还有加上传统模型，还有小型策略来完成我们某一项的一些工业场景的适配，包括上下料啊，包括搬运。
最后也讲一下，就说物理人工智能是一个闭环系统，以生物。
进化作为一个启发架构，以分层架构组织端到端的智能，最后以物理交互推进持续演进。
所以说我们的思路也是面向未来的规划架构，立足当下的建设能力，以分层端到端学习和技能累积来发展智能，并非用来来验证我们的真实的交互结果和商业价值。
好，谢谢。
好，谢谢。
啊，非常感谢，非常感谢何老师的分享。

## English

Great. Thank you so much for sharing, Ronnie. That’s the true spirit of R&D, and I hope everyone felt it.
Next, let’s welcome Professor He Wenzhi to talk to us about physical AI.
He’s the product director at AI Mongo Robotics and has many unique insights to share. Please give him a warm welcome.
Good afternoon, everyone. I’m from AI Mongo Robotics.
I’m responsible for industrial applications.
I’m the product lead for embodied AI.
Our main product is an intelligent robot designed for industrial production.
So...
The image on the right shows our first product, which we’ve already launched. Next month, it will be at our...
It will be deployed at our partner’s factory in Suzhou.
For us...
At Anhui Mojia Robotics, we combine hardware and software.
We’re probably more focused on the hardware side.
So, during development, promotion, and customer trials, we’ve found that, whether it’s our traditional models or Microsoft’s VRA model...
They all share one challenge: they’re difficult to deploy.
This is related to our...
That has to do with a particular characteristic of industrial production.
Most of you probably work in software.
In real-world industrial settings, the demands for precision, speed, and reliability are all extremely high.
So, once we deployed the VRA model,
It couldn’t deliver the required stability or accuracy, which is a critical problem in industrial production.
But if we use traditional models,
Whether we use conventional models or other vision models, we run into another serious problem: customers have a huge variety of products, and every factory...
Even on a single production line, there can be many different types of products, with different shapes and colors.
So with traditional models, we have to spend a great deal of manpower on training, deployment, and debugging for every company, every customer.
We have to send staff to each customer site for extended periods to fine-tune the system and monitor it.
So for a company like ours that makes robotic products, these costs are unsustainable in the long run.
So the entire industry is facing this problem, and we hope software experts can help solve it.
But to be honest,
Customer demand is still very strong. We keep receiving requests for all kinds of industrial applications, but when it comes to actually putting them into use...
...we run into all kinds of problems.
That brings us to today’s topic: how to move beyond vision-language-action models and establish the first principles for building physical AI.
Our view is that intelligence isn’t just about choosing an action. A robot must also perceive the outcome of that action and adjust what it does next.
Here’s what VRA can do: it recognizes what things mean and can generalize actions. But there’s a problem: the physical state isn’t fully observable.
From images alone, you can’t fully observe contact forces or slippage, especially when it comes to a robot’s...
...whether its two-finger gripper or dexterous hand has a secure grasp, whether there’s any slight slippage, and how friction and other errors affect it. These are things we currently...
...are working to overcome.
So knowing where to move doesn’t tell us whether the contact is correct. Moving beyond VRA means building a richer perception-and-action feedback loop, not abandoning VRA altogether.
Next, I’ll outline our approach to solving this. It hasn’t yet been fully put into practice or deployed.
First, we go from perception to estimation and prediction, then to action. After acting, we check for deviations.
Then, based on any errors or failures, we adjust the action, retain what we’ve learned, and begin the next cycle.
Next, I’ll introduce some of the main approaches being explored today. They all move beyond a single policy toward a system-level solution, including...
Google DeepMind’s embodied reasoning and action models, NVIDIA’s dual-system general-purpose VRA, vision models, and so on.
I won’t go into detail on those here.
One common feature is that they go beyond vision and language to incorporate touch and...
They combine virtual simulation with synthetic data to accurately predict future states.
These are their key technical features and main areas of focus.
This slide gives an overview of our current perception architecture.
To be honest, robots today—including humanoid robots, and industrial robots even more so—are being equipped with more and more sensors.
We see LiDAR, depth cameras, torque sensors, ultrasonic sensors, and standard RGB cameras.
So seamlessly integrating all these sensors is one of the challenges we’re facing right now.
As the diagram shows, one part of our perception architecture is visual perception through the robot’s eyes. It can determine an object’s six-dimensional pose, including its depth.
It tells us where the target is. Torque sensors in the joints can detect collisions, measure loads, and determine how much force is being applied.
Tactile sensors are mainly installed on our dexterous hands, where they can sense friction, slippage, and deformation. Proprioceptive sensing covers things like joint position and velocity.
It also monitors the state of the robot’s base, so it knows what the robot itself is doing.
Our approach has five functional levels, similar to the L1-to-L5 framework in autonomous driving, starting with basic motion control.
Then memory, then task execution.
Then come autonomous task planning and control through natural-language instructions. These correspond to three types of models: learned models, locally refined models, and models that are validated and then incorporated into what the system has learned.
There are also evaluation models that assess motion skills, task performance, and industrial value. Finally, there are memory models—another area everyone is working to tackle—which handle storage, registration, and retrieval across levels.
This column shows our architecture, from cognition and planning through skills and execution, down to physical control.
What sets us apart from consumer or commercial applications is that industrial applications have extremely stringent safety requirements—or, to put it another way…
We need independent safety monitoring, including motion limits, collision protection, emergency stops, and fault handling. We can’t rely on the model to make those judgments or decisions.
For this, we need a separate physical safety system built on basic safeguards—such as the PLCs commonly used in industry.
Or dedicated PCB boards. Safety monitoring needs to rely on manually designed safety rules, not on a large AI model.
This is also one of the main applications for our product.
Take box handling, for example. When it comes to delivering value in industrial settings, we believe a wheeled platform is more suitable. For one thing, it’s…
First, it’s much more stable than a bipedal platform. It also has longer battery life, and its movements are easier to control precisely.
Of course, we can also integrate seamlessly with customers’ on-site systems, including their MICE systems, to receive tasks and report back on their status.
Here’s a simple example: the task is to deliver materials to a workstation and install a component.
That breaks down into task dispatch, navigation integration, object detection and grasping, transport and loading, and verification and reporting.
During transport and loading, unexpected contact can occur—for example, a part may not fit properly, encounter unexpected force, slip, or be misaligned. Our system needs to be able to stop, back off, and reassess the situation.
Finally, we feed what we’ve learned from these situations back into our system model.
This helps improve our model’s capabilities.
So the task is only considered complete once the physical outcome has been verified.
The idea is to use each deployment to improve the next one, much like the previous example. We start by capturing real-world experiences and organizing the multimodal data.
Then we move on to simulation and prediction, training and evaluation, review and release, and finally turning experience into capability. That’s the theoretical framework.
Uh...
The idea here is to use verified results to improve the system’s capabilities, rather than simply pursuing a larger model.
We choose models for industrial applications based on whether they meet the required capability threshold, not on their size. So our approach is to...
We combine the VRM model with traditional models and lightweight policies to adapt to specific industrial tasks, such as loading, unloading, and material handling.
Finally, I’d like to emphasize that physical AI is a closed-loop system, with biology...
It takes biological evolution as inspiration, uses a layered architecture to organize end-to-end intelligence, and relies on physical interaction to drive continuous improvement.
So our approach is to design an architecture for the future while building on the capabilities we have today. We develop intelligence through layered end-to-end learning and the accumulation of skills, and validate it through real-world interactions and commercial value.
Okay, thank you.
Okay, thank you.
Thank you very much, Professor He, for your presentation.

## 原文 Original

好，非常感谢 Ronnie 的分享啊，这个是真正的研发精神，我希望大家都感受到了。
啊，下面我们请何文治老师来给我们好好的啊，聊一下 physical AI。
啊，他作为一个产品总监，嗯，是 AI Mongo Robotics 的产品总监，他有很多独特的见解，请大家欢迎。
呃，大家下午好，我是来自安徽莫甲集齐人啊，
负责工业啊，
具身智能这一块的啊，产品负责人。
然后我们呃主要产品就是面向工业生产中的一个呃智能化的机器人。
呃，所以说啊，
右边的图片是我们啊，目前已经啊，已经推出的第一款产品，并且在下个月会在我们啊，
合作伙伴的苏州工厂会上线部署。
呃，因为我对我们来说，
安徽莫甲机器人来说，我们是软硬结合啊，
可能是更多的偏硬件。
呃，所以说在我们研发，包括推广跟客户试用的过程中，我们就发现啊，目前不管是我们的传统模型，还是呃微软 VRA 模型，
都存在一个就是部署困难。
这与我们啊，
工业生产的一个特点有关，
可能各位呃，可能都在软件领域，
呃，工业实际现场啊，它的要求精度非常高，节拍非常快，然后稳定性要求也非常高。
所以说啊，用了上了 VRA 模型之后，
它就达不到稳定性和精确度，这是呃，对工业生产来说非常致命的。
呃，但是如果用传统的模型，
用了模型或者其他的视觉模型啊，就会有一个非常也非常严重的问题，就是啊，客户的产品非常多，种类也非常多啊，每一个工厂，
甚至每一条产品线上，都会有非常多的不同类型的产品，形状、颜色。
所以说造成我们呃，在传统模型这一块要啊，训练啊，要部署，包括调试，要花费非常多的人力啊，每个公司啊，每个客户，
我们都要派人长期的去调试和啊，值守。
所以说这个成本对我们呃，做产品的，做机器人产品的公司来说，也是啊，不可持续的，也是没法长久的。
啊，所以说呃，整个行业现在也都面临着这个问题啊，也值得大家软件层面的高手啊，能够啊，都解决。
但是说实话啊，
客户的需求还是非常大的，我们呃，是接，我们是不断的接到各种啊，工业产品的那个这个需求，但是就是应用起来啊，
碰到各种各样的问题。
所以说引出我们今天的话题就是，怎么样构建啊，超越视觉语言动作模型，来构建物理人工智能的第一性原理。
啊，我们的理念也是啊，智能不仅是做选择，机器人不不仅是做选择动作，还要感知动作的结果，并且能修正下一步行动。
下下面是 VRA 带来的能力，当然首先是语语义识别，还有动作的泛化，但它存在着一个问题，就是物理状态不完全可见，
仅凭外部的图像，你是没法完全观察到接触力、滑动，尤其机器人的呃，
双夹爪或者是灵巧手抓有没有抓稳，产产生没产生一些细微的滑动，这个是我们目前摩擦，还有这些误差，这是我们目前啊，
正在攻克的这一这一个内容。
所以说向哪里移动，不代表是接触是否正确，超越 VRA 意味着我们需要构建更丰富的闭环，感知闭环，并非完全放弃 VRA。
啊，下面是以我们的一个解决的思路啊，这个还没有说完全在呃，实践或者说部署中应用。
第一个就是说，我们从感知到估计与预测，再到行动，再到行动之后会检测偏差，
然后或者失败来调整动作，并保留经验，再返回到下一轮循环。
呃，下面介绍一下目前的一些主流的呃，主流的方向，就是都是从单一策略走向系统的解决方法，包括啊，
Google DeepMind，呃，具身推理加动作模型，还有英伟达的双系统通用的 VRA，还有视觉模型等等啊，
这里就不用赘述了。
他们他们的一些特点就是说呃，不仅仅是视觉语言，还加了触觉，加了呃，
就是虚拟的一个仿真，再加上人工的一个合成，综合来预测能啊，对未来的状态进行准确的预测。
这是他们的一个一个呃，技术特点和一个主要的方向。
呃，这页就是介绍一下我们现在的一些感知架构。
呃，说实话，我们机器人现在啊，包括人形机器人呃，工业工业的更加，现在是传感器越堆越多啊，
我们可能看到的有激光雷达啊，有啊，视深度视觉，有力矩传感器，有超声波雷达，包括啊，普通的 RGB 相机，呃，
所以说怎么样能把这些呃，传感器的进行一个非常无缝的融合，也是我们现在所面临的一个难题啊。
我们感知架构啊，从图上看，呃，一个是眼睛的视觉，它可以观察到物体的六维位置，包括它的一个深度啊，
能够知道目标在哪里啊，力矩传感器装在我们关节部分，可以检测到有没有撞击，有没有啊，负载，包括是加了多大的力。
呃，触觉传感器是主要放在我们的灵巧手上面，能够感觉到摩擦力和滑动变形啊，本体的感知，包括关节位置、速度，
还有底盘状态，呃，知道是机器人自身在做什么。
呃，我们的解决思路有五个部分，五个功能，当然跟自动驾驶也是类似，从 L1 到 L5 呃，从最基础的运动控制啊，
到记忆，到任务，
自动的任务规划，再到啊，目标语言控制，对应的三类模型，包括学习模型、局部改进啊，经验证后再沉淀的学习模型啊，
还有评价模型、衡量运动技能、任务和工业价值的啊，最后现在也是大家攻克的记忆模型，跨层存储、注册和检索。
呃，这一栏就是我们的一个架构，任包括任认知和规划、技能和运行啊，还有个物理，到最后的物理的控制，这一这一块呃，
可能我们有有点跟消费者消费级或者商业级不同的是，我们工业方面有一个对安全的一个非常苛刻的要求吧，或者说啊，
就是独立的安全监督，包括运动限制、碰撞保护、停止与故障处理，不能依赖模型来判断或者决策，
这一块必须有一套单独的物理或者是我们的基础来呃，基础的一些啊，包括我们那个呃，当然呃，工业上用 PLC 啊，
或者是 PCB 板呃，比较多的来通过自己人工手动做的安全策略来进行呃，做安全监督，不能依赖大模型。
呃，这个是我们也是我们产品的一个主要应用方向，
一个搬箱子的，所以说呃，围绕工业价值这一块，在工业场景，我们是呃，认为是轮式的平台比较合适，它啊，一个是导呃，
一个是稳定性足够高，比起双足的，再一个就是说我们的续航啊，呃，控制更加的续航更加的呃，长，然后控制能更加的精准和便捷。
当然我们也可以通过呃，工业系统集成跟客户的现场的系统，包括 MICE 系统进行无缝的对接啊，任务的下发或者是任务的反馈。
呃，这个是我们的一个举例啊，任务目标就说为某个工位进行补料，并并安装一个零件，这一个简单的场景，
对应的是任务下发、导航对接、感知抓取，还有转运装载、验证上报。
在转运装载这个过程中，经常发生的接触异常，包括就是装配不对、意外受力或者是滑动或安装偏差，这块就要求我们的系统能停止、撤回和重新估计。
最后把这一类呃，经验能够回回滚到我们的系统模型中啊，
来提升我们模模型的一个能力。
所以说只有物理结果经过验证，任务才算完成。
呃，这一块就是说让每一次部署来改进下一次部署，也跟我们上一篇的也类似啊，从我们的第一个采集真实经历，整理多模态数据，
到仿真与预测、训练与评价、审核与发布啊，到经验形成能力啊，这也是比较理论性的啊。
呃，
这一块就是依据验证结果提升能力，并非只追只追求那个模型的规模。
而以能力的门槛并非而非那个模型的大小来决定我们那个我们工业场景适用的模型，所以说我们也是呃，我们的思路也是通过呃，
VRM 模型，还有加上传统模型，还有小型策略来完成我们某一项的一些工业场景的适配，包括上下料啊，包括搬运。
最后也讲一下，就说物理人工智能是一个闭环系统，以生物。
进化作为一个启发架构，以分层架构组织端到端的智能，最后以物理交互推进持续演进。
所以说我们的思路也是面向未来的规划架构，立足当下的建设能力，以分层端到端学习和技能累积来发展智能，并非用来来验证我们的真实的交互结果和商业价值。
好，谢谢。
好，谢谢。
啊，非常感谢，非常感谢何老师的分享。
