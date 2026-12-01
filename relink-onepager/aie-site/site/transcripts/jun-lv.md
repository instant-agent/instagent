# Noe-0：从真实人类经验构建World Action Model
# Noe-0: A World Action Model Built on Real-World Human Experience

讲者 Speaker：Jun Lv
时间 Time：2026-11-06 15:50–16:06（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

非常感谢你，大卫。不知道大家怎么想，但我确实很惊讶。
我很惊讶。
他居然说这还是简化版。
那么，好吧。
接下来，
uh, 我们请有请穷车智能的模型负责人吕俊来给我们介绍一下怎么样用真实的人类经验来构建 world action model。
请大家欢迎。
对，呃，
大家好，我叫吕俊，然后来自穷车智能。
今天主要是会跟大家分享一些，呃，我过去一段时间在，呃，就是具身物理AI里面去做模型预训练的一些工作和进展。对。
好的。
OK，可能先简单介绍一下穷车智能这家公司，我们成立于2023年，是由上海交通大学卢策务教授创办。
然后，
呃，卢老师自己有两个身份，他，呃，是之前在李菲菲团队做博后，然后博士后结束之后回到国内，加入了上海交通大学，
然后今天他是交大的，呃，人工智能学院的副院长，然后也是长江学者。
同时他在回国的第一时间就开始做具身智能相关的研究，所以也是整个国内最早去做具身智能研究的学者之一。
所以我们团队有着，呃，非常多年在，呃，
就是具身智能整个学术领域一些实践。
同时卢策务老师也是一个连续创业者，他之前跟，呃，王世全一起创办了飞西科技一家协作机械臂公司，然后卢老师也拥有超过10年的在，呃，
协作臂本体，包括落地应用方面的一些经验。
呃，我们公司呢，穷车智能是以物理AI基座模型作为我们核心的一个研发目标。
当然为了做好这个模型，为了让这个模型真正在，呃，
人类的生产生活中能够发挥价值，所以我们也会围绕，呃，数据采集、模型的架构的研发，以及硬件本体的设计与研发，
再包括应用场景的落地部署与交付，去做一系列全链路的工作。
然后这里也简单分享一下穷车这两个字的含义，因为可能不是一个，就是一个相对比较晦涩的两个字嘛，就是穷其实代表我们，呃，
这个前沿技术探索、学术背景这样一个出身。
我们是希望我们能够不断去探索具身智能一些前沿的技术，去，呃，在这个物理AI的基础模型上去取得一些新的进展。
然后澈呢，又是希望我们能够将这种，呃，
前沿的技术能够在人类的生产生活中落实一些真正的价值，去创造一些，呃，商业价值，完成一个公司的使命。
那，呃，接下来，哎，sorry，接下来一页可能会稍微分享一下我自己对于，呃，就是物理AI或者说具身智能最近的一些，
呃，一些小小的看法嘛。
因为刚刚也提到了，其实今天所有的具身智能公司，大家其实都在做两件事。
第一件事情就是探索前沿的技术，第二件事情就是希望把这个前沿的技术在真实场景中去做一个落地。
但其实最近几个月，大家也会有越来越多的声音在讨论，就是，
呃，其实这两个之间显然是有非常巨大的 gap 的。
你在今天2026年的今天，我们几乎可以在互联网上看到任何一种机器人 demo，
我们可以看到机器人做任何一样的事情，但是我们却在工厂或者服务业的场景里面，
其实非常难看到一个机器人它真正去满足了，呃，落地场景的要求。
那中间这个巨大的 gap 在哪里呢？
我认为当然有很多，比如说模型的能力，比如说成本，比如说交付的能力，售后运维的能力，但我觉得其中非常重要的一点是在于，呃，
叫做任务部署的效率，或者叫做一个机器人、一个具身智能系统，它获取一个新能力的成本大概是什么样子的。
我们可以看今天我们非常在做的，呃，在做的非常多工厂里面的落地交付，其实回到10年前，我们大家都能看到，
10年前可能也可以做同样的 demo，但为什么它不是一个成立的商业故事？
因为在那个时间点，我们想要用机器人、用AI做任何事情，我们都必须以像最左边，
呃，对，最左边的项目制的方式去推进。
我们需要独立的去滤项，我们需要一整个可能超过10人，甚至超过百人的研发团队，用大概几个月的时间，终于交付部署了工厂里面一个非常简单的工位。
但是这个简单的工位可能它并没有非常强的付费能力，这个巨大的 gap 使得用机器人替代人类劳动力并不是一个很成立的故事。
但是今天AI的出现，因为AI基础模型的出现，其实给了我们一个新的机会，就是我们有，
有可能会将机器人获取新能力的成本从大团队开发数个月去逐渐推动到一个人去用两周内去交付。
就像我们就今天出现的AI coding一样，普通人没有经受过专业的计算机训练，
但是却可以一个人去完成过去可能整个二三十个开发团队才能够做到的事情。
那我们希望具身智能在，我觉得可能会在未来半年或者一年内，我们能够做到由一个算法工程师，或者甚至是一个受训过的蓝领工人，
我们可以叫它FDE或者 anyway，就在两周内完成一个工位的交付。
那在这种情况下，就意味着具身智能可以打开规模化 to be 的一个新的里程碑，可以做更多的商业化场景的尝试。
那再进一步的话，像刚刚提到的，可能我们在现在谈论的算法工程师或者蓝领工人，
他其实做到的还是用我们常规的技术性的工具链，比如说数据采集、模型训练、
测评，然后不断的闭环去让机器人赋予新的能力。
但如果这个能力真的已经降低到，呃，由普通人用一些普通人尝试性的操作，比如说语言、文本、图像，甚至是一些身体的姿态，
就像我们人教会一个小朋友做一件事情一样，去教会一个机器人获取一个新的能力，那就意味着我们进入了具身智能 to C 的时代。
所以我们会，会，大家会看到有非常多的讨论关于 to be 和 to C，但至少在我看来，其实有一个非常重要的脉络，
就是我们需要不断的去压低具身智能获取新任务的难度。
我们推动整个具身智能系数向，就是这个轴线的右边不断去推进，就会使得我们能够打开更多的场景，创造更多的商业价值。
所以我今天可能想要分享的呢，也是，呃，我们在实践中怎么样去真的去降低新任务获取的难度。
这是一项非常复杂系统工程，当然它可能也包括了硬件，包括了部署，呃，但是可能我今天更多会聚焦到，
呃，我自己的工作本身，就是可能围绕一些数据和模型相关的，包括说真实场景的数据采集、基座模型的训练、后训练相关的技术，
以及一些，呃，可能最近比较火的一些 agentic system 去，去帮助整个 robotic system 能够去做一些自动化。
对，首先是数据，但刚刚谈到的，如果我们想要真的想要让具身智能的模型获取新任务更加简单，
那就要求我们的基座模型一定要建过足够多人类真实生产生活中所遇到的场景、物体和任务。
那穷车智能团队呢，其实是在2027年，
呃，当时穷车还没有成立，我们是国内最早去做大规模数据采集的团队之一，同时我们也在2023年率先发布了全球范围内率先发布了无本体的数据采集方案。
同时我们在今年呢，也基于我们自己的无体、无本体的采集设备去做大规模的数据采集。
无本体采集最大的特点就在于，它不再将数采发生在比如说数采工厂或者一个单一的一个，一个车间里面。
这就意味着我们可以把数采工具带到非常多真实的生产场景里面，我们面对真实的物体、真实的场景去做真实的任务，
采集到更多真实的经验，这才能帮助像前页描述的一样，当我们的机器人真的走到一个新的环境里面，呃，它面对这个新的环境，能够以更低的成本学会新的任务。
然后也就是从今年开始吧，我们，呃，让数采这个过程走出了数采工厂，我们没有建设任何一座数采工厂，
在全国现在是接近100个城市，峰值有超过1,000名数采员为我们服务。
到截至今天为止，大概收集了，呃，超过30，接近30万小时的，呃，这个我们自己的数采方案的数据，当然同步我们也在采购，包括 EagleTrace 或者自然，自然视频的 data。
呃，当然这样的规模化的采集其实会带来困难的。
如果说我们是在工厂里面采集，它最大的优势就在于整个采集的过程是非常容易管理的，因为在同一个房间里面，
可能我们同时有100名数采员在对着一个虚假的桌子和一些虚假的物体做相同的操作，那其实非常容易去传达它，
你今天应该采集什么样的任务，以及当它采集出现过程的，出现问题的过程中呢，你也能够第一时间的发现，第一时间的去指正。
但当如果这个数据采集离开了这样固定的数采工位，进入到了真实的生产和工作场景，它的管理的困难就会极度的加大，
因为这些人他可能主观上会偷懒，或者客观上他不理解数据采集的过程，他可能没有办法把这个数据采集过程很好的做好。
然后另外一点，当这个数据变得足够多样，他使用的是一些在数采运营过程中难以预期到的物、物体、场景，呃，这样更多样的物体，
就会使得质检和标注的难度也急剧的上升。
因此想要去，呃，就当我们做了这种无本体的采集，获得了更多样的数据，我们就需要面对这样的困难，那破解这样的困难呢，就需要搭建更加稳健的整个 data infra 的 system。
呃，当然我觉得整个数据管线其实在 AI 领域是一个非常常见的东西，
包括说，呃，更常规的 AI，以及说自动驾驶领域，大家都会需要有高效的数据管线来保证我们时刻有好的数据交付给训练的过程。
但其实对于具身来讲，刚刚提到的两点困难，它就会带来一些新的挑战，比如说我们其实需要让这个数据，它不只是能够交付给训练，
还需要在几乎在 T+0 的时间范围内，给一线的数采、数采的团队第一时间的反馈，
告诉它最新采集到的一个 batch 的 data 是好的还是坏的。
然后同时呢，因为整个数据它在，呃，不只是刚刚提到的这种质量的反馈，也包括面向训练的数据的质检和标注，也都会变得更加复杂，
所以我们也会需要有更多 AI native 的 data infra，我们会让更多的 AI 技术去帮助我们完成质检、标注等等的流程。
至少在穷车今天的实践里面，我们已经完全放弃了，呃，生产级别的人工的质检、标注和，呃，就是你能想到的各种对数据处理的工作。
我们认为这个其实在，呃，至少在具身这样的，这样的场景里面是不具备人类标注员实践的价值的。
对，然后有了这个模型呢，我有了这些数据呢，我们训练了自己的基座模型，
当然今天时间的问题，可能只能非常简单的介绍，就是告诉大家我们是一个世界模型的架构，我们输入的是图像和，呃，一些，
呃， language 的 prompt 去给这个机器人做一些指令，然后输出是一些对未来 window 的预测，
以及 action 的预测。
当然为什么选择世界模型，其实也非常简单，就是当我们拥有了更加丰富的数据，能够更好的建模这个人类物理世界的时候呢，
世界模型能够更好的吸收这些数据，
然后来进一步帮助这个模型在真的建到 novel 的物理世界的时候，它能够知道怎么去面对这个物理世界。
那，呃，当然其实我们之前只是发布了一个我们自己模型的 preview，然后未来其实在下个月我们会发布一个更详尽的技术报告，
我们会展示我们的模型已经具备一定的 Zero Trust 的能力，以及在经过后训练的时候呢，
不仅能够比较好的保留预训练已经获得的能力，也可以在，呃，后训练过的任务上有更好的表现。
我们也在一些公开的 benchmark 上取得比较领先的表现。
当然就是因为实，就是时间点的原因，非常遗憾，可能今天没有办法向大家公开我们最新的一些数字，
但其实可以跟大家分享一些我们我认为非常重要的结论，就是我们已经在这种无本体的数据和世界模型的组合下，
其实验证到了我们的 scaling law。
我们会发现，伴随着 data 的不断的增长，我们是可以让我们的，呃，整个模型的性能有一个持续的上升。
呃，同时呢，我们这个模型经过预训练之后，呃，就刚刚有提到，我们会在预训练的过程中尽量使用无本体数据，
帮助我们采集到更加真实多样的数据，然后让这个模型有更强的通用能力。
那我们在后训练过程中，同样也会用无本体的方案，我们不会用要操作的方案去收集 data 去，呃，
post train 这个，这个 model。
然后重要的原因也在于，首先，呃，无本体的采集方案它成本更低，更加灵活，那同时很重要的也在于，呃，
我们尽可能的去保留预训练和后训练使用的是相同的数据来源，使得它的整个 data 的 pattern 是非常一致的。
所以在这种情况下，就会使得新任务的适配难度能够伴随着预训练模型的增长而得到不断的降低。
对，同时穷车智能也非常关注力这个模态在，呃，
具身智能里面的应用。
哎，简单分享一下，就是我们现在的尝试是在我们的预训练阶段，会使用纯视频和动作的数据，
但是会在预训练阶段去引入一些力控的数据去帮助机器人获得一些力层面的能力。
这个其实非常符合直觉，因为力其实是非常本质的嘛，就是你是，呃，
位置发生产生了力，最终才产生了我们想要的交互。
所以其实力对，我觉得对具身智能操作而言，其实是非常第一性的一个东西。
那我们有一些简单的结论可以分享吧，第一点就是非常符合直觉的，对于一些高精度的操作，如果你在没有力的模态的加入之下，你是无法做到的。
然后对于一些可能相对没有那么高精度，但是也是一些，呃，比较 context rich 的操作，比方说削一个苹果皮，
如果你没有力的模态的话，它可能成功率会更加低。
然后同时还有一个非常重要的，哪怕是在大家认为不需要力学模态的一些任务上，其实，呃，力的模态的加入会帮助这个模型在后训练中收敛的更快，
需要的数据更少，这个其实非常重要的，呃，也非常符合直觉，因为它你多了一个模态的输入，就意味着你可以学习的更快，这也就回应到了我们，
呃，最开始我分享的观点，这会有效的帮助我们在后训练过程中部署的成本下降，帮助机器人更快的获取新的能力。
呃，同时今最近其实，
呃，GPT-6 Extra 的出现呢，也让大家更加关注 agentic 方面的工作。
我们，呃，其实也是在前几个月开源了，以及发布了我们的整个 Robot RSI 的 system。
因为前面介绍到的具身智能的基座模型呢，它可能更多关注到的是一个单一的原子动作，我们怎么更好的让它去学会。
但是真的要把它交付到现场，其实还是有非常多的系统能力，比如说对于一些更长程和复杂的工作流，我们需要有一些任务的调度的能力，以及在执行的过程中，
我们需要对任务系统有一些，呃，执行和诊断。
同时呢，
当我们发现能力不够用的时候呢，可能还要有一些自进化帮助能力去不断的提升。
这里其实有个非常直接的 case，就是，呃，
左边其实是我们穷车智能团队在 2024 年参加上海的 VEC 大会的时候展示的一个地面清理的 demo，
一个小的机器人能够从地上捡起一些东西。
然后当时我们想要做到这个 demo 呢，大概两个工程师用了一个月的时间编写了，呃，2,000 到 3,000 行代码去走通了整个 demo。
但是两年半之后，在 2026 年的今天，我们用最新的机模能力，然后基于这样一套 system，
我们其实可以用一个工程师看着我们的整个 system，在大概一天时间里面去迭代出，呃，
我们两年半之前用两个人月同样做到的一件事情。
所以再次 echo 可能，呃，最开始我的分享，就是我们一直想要做的事情，就是希望，呃，机器人能够用更快的速度、更少的成本去获取新的能力。
所以最后其实是一个小小的总结，就是，呃，我，我在穷车智能的，呃，最近一年吧，
可能我们花了非常多时间在一些真实数据采集、基座模型预训练和后训练，以及系统自进化方面做了非常多的探索。
我们想要做的呢，就是希望用真实世界的数据更多去让模型在学习这些能力之前，就见过足够多的真实场景。
同时呢，又希望通过模型的预训练把这些数据的能力转化成强的机模能力，再通过后训练的技术尽可能的保留预训练能力的同时呢，
尽快的去学会我们想要它完成的任务，然后再依靠整个 system 去帮助这个系统能够很好的，呃，自进化。
然后我们希望通过这个方式，让具身智能能够从项目制大团队开发数个月完成一个能力，
逐渐推进到由一个算法工程师或者一个受训的蓝领工人用两周交付一个，呃，机器人的操作能力，
再逐渐进化到普通人能够用自己的自然语言指令去帮助机器人学会新的技能。
那我希望通过这种方式去推动具身智能能够在，呃，更多工厂、服务业以及家庭场景里面发挥更多的价值。
然后我的分享大概就是这些，谢谢大家。

## English

Thank you so much, David. I mean, I don't know how everyone feels, but, uh, I was surprised.
I'm surprised.
That he said this is a simplified version.
So, um, all right.
Next,
Let’s welcome Lü Jun, head of models at Qiongche Intelligence, to tell us how to build a world action model using real human experience.
Please join me in welcoming them.
Right, um...
Hello, everyone. I’m Lü Jun from Qiongche Intelligence.
Today, I’ll share some of the work I’ve been doing and the progress we’ve made on model pretraining for embodied physical AI.
Okay.
Okay, let me start with a brief introduction to Qiongche Intelligence. The company was founded in 2023 by Professor Lu Cewu of Shanghai Jiao Tong University.
And then...
Professor Lu has two roles. He previously worked as a postdoc on Fei-Fei Li’s team, and after finishing his postdoc, he returned to China and joined Shanghai Jiao Tong University.
Today, he’s the associate dean of the School of Artificial Intelligence at Shanghai Jiao Tong University and a Changjiang Scholar.
He also began researching embodied AI as soon as he returned to China, making him one of the earliest scholars in the country to work in the field.
So our team has many years of experience in, um...
the broader field of embodied AI, both in research and in practice.
Professor Lu Cewu is also a serial entrepreneur. He previously co-founded Flexiv, a collaborative robotics company, with Wang Shiquan. Professor Lu also has over ten years of experience in, um...
collaborative robot arms, including their real-world applications.
Our company, Qiongche Intelligence, is focused on developing a foundation model for physical AI.
Of course, to build this model well and make it truly work in, um...
...human work and everyday life, we’re also working on data collection, model architecture, and the design and development of the robot hardware.
That also includes deploying and delivering solutions in real-world settings. We’re working across the entire pipeline.
Let me briefly explain the meaning behind our name, Qiongche, since the two characters may be a bit obscure. “Qiong” represents our, um...
We come from a background in frontier technology research and academia.
We want to keep exploring cutting-edge technologies in embodied AI and make new advances in foundation models for physical AI.
And “Che” reflects our hope that we can take these, um...
...cutting-edge technologies and put them to work in people’s lives, creating real-world and commercial value and fulfilling our mission as a company.
Next—sorry, on the next slide, I’ll briefly share some of my recent thoughts on physical AI, or embodied intelligence...
...just a few thoughts of my own.
As I mentioned earlier, essentially every embodied AI company today is working on two things.
The first is exploring cutting-edge technologies. The second is putting those technologies to work in real-world settings.
But over the past few months, more and more people have started asking...
There’s clearly a huge gap between the two.
Today, in 2026, you can find demos of just about any kind of robot online.
We can see robots doing just about anything in demos, but in factories or service settings...
...it’s actually very hard to find a robot that truly meets the demands of real-world deployment.
So where does this huge gap come from?
I think there are many factors, of course—model capabilities, cost, the ability to deliver, and after-sales support and maintenance. But I think one particularly important factor is...
...the efficiency of deploying a new task—or, put another way, how much it costs for a robot or an embodied AI system to acquire a new capability.
Think about the many factory deployments we’re working on today. If we go back ten years, we could all see...
We could probably do the same demos ten years ago, so why wasn’t there a viable business case for them?
Because back then, whenever we wanted robots and AI to do anything, we had to start with something like what you see on the far left...
Uh, yes, we had to approach it as a custom project, like the one on the far left.
We had to set up each project separately, with an R&D team of more than ten—sometimes even over a hundred—people. After months of work, we’d finally deploy a robot at just one very simple workstation in a factory.
But that simple workstation might not generate enough value to justify the cost. That huge gap meant replacing human labor with robots wasn’t a viable business proposition.
But today, the emergence of AI—especially foundation models—has given us a new opportunity: we now have...
We may be able to bring the cost of giving a robot a new capability down from months of work by a large team to a deployment delivered by one person in under two weeks.
Just like with AI coding today, even people without formal computer science training...
…can now do on their own what used to take an entire development team of twenty or thirty people.
We hope that within the next six months to a year, embodied AI will reach a point where a single algorithm engineer—or even a trained blue-collar worker—can...
We might call that person an FDE, or whatever—but they could deploy a robot at a workstation within two weeks.
That would mark a new milestone on the path to scaling embodied AI and allow us to explore many more commercial applications.
And taking that a step further, as I mentioned earlier, the algorithm engineer or blue-collar worker we’re talking about today...
They would still be using our conventional technical toolchain, such as data collection and model training...
…evaluation, and an iterative feedback loop to give the robot new capabilities.
But if it becomes simple enough for ordinary people to use intuitive inputs—like speech, text, images, or even body movements—
Just as we teach a child to do something, people could teach a robot a new skill. That would mean we’ve entered the era of consumer-facing embodied AI.
So you’ll hear a lot of discussion about B2B and B2C. But to me, there’s a very important progression here.
We need to keep making it easier for embodied AI to learn new tasks.
As we keep moving embodied AI further along this spectrum—making it easier to learn new tasks—we’ll unlock more applications and create greater commercial value.
So today, I’d like to share what we’ve learned in practice about making it easier for robots to learn new tasks.
This is a highly complex undertaking that involves hardware and deployment, among other things. But today, I’ll focus more on...
My own work focuses mainly on data and models, including collecting data in real-world settings, training foundation models, and developing post-training techniques.
And some of the agentic systems that have attracted a lot of attention recently, which can help automate parts of the overall robotics system.
Right. First, there’s data. But as I mentioned, if we really want to make it easier for embodied AI models to learn new tasks,
Our foundation models need to have been exposed to a wide enough range of the settings, objects, and tasks people encounter in everyday life and work.
The Qiongche Intelligent team was actually founded in 2027,
At the time, Qiongche hadn’t been founded yet. We were one of the first teams in China to collect data at scale, and in 2023, we were among the first worldwide to introduce a robot-agnostic data collection approach.
And this year, we’ve been using our own robot-agnostic collection devices to gather data at scale.
The key advantage of robot-agnostic data collection is that it no longer has to take place in a dedicated data-collection facility or a single workshop.
That means we can bring our data-collection tools into a wide range of real-world workplaces and perform real tasks with real objects in real settings.
This lets us collect more real-world experience. As the previous slide showed, that’s what helps a robot learn new tasks at lower cost when it enters an unfamiliar environment.
Starting this year, we’ve moved data collection out of dedicated facilities. In fact, we haven’t built a single one.
We now operate in nearly 100 cities across China, with more than 1,000 data collectors working with us at peak times.
As of today, we’ve collected nearly 300,000 hours of data using our own collection system. At the same time, we’re also acquiring data from sources such as EagleTrace and natural videos.
Of course, collecting data at this scale comes with challenges.
If we were collecting data in a factory, the biggest advantage would be that the whole process is much easier to manage because everyone is in the same room.
You might have a hundred data collectors at once performing the same actions at mock tables with mock objects. That makes it very easy to communicate the instructions.
You can tell them what tasks to collect data for that day, and if anything goes wrong during collection, you can spot it and correct it right away.
But once data collection moves beyond fixed stations into real production and work environments, it becomes much harder to manage.
Some collectors may slack off, or they may simply not understand the process well enough to collect the data properly.
Another challenge is that as the data becomes more diverse, collectors encounter objects and settings that are hard to anticipate when planning the data collection process.
That also makes quality control and annotation much more difficult.
So when we use this kind of collection without a physical robot and obtain more diverse data, we have to deal with these challenges. Overcoming them requires a more robust data infrastructure system.
Of course, I think data pipelines are very common in AI.
That’s true of conventional AI and autonomous driving as well: both need efficient data pipelines to ensure a steady supply of high-quality data for training.
But for embodied AI, the two difficulties I just mentioned create new challenges. For example, the data can’t just be delivered for training.
We also need to give frontline data collection teams immediate feedback, almost in real time.
We need to tell them right away whether the latest batch of collected data is good or bad.
At the same time, it’s not just the quality feedback I mentioned earlier that gets harder. Quality control and annotation of the data used for training also become more complex.
So we need more AI-native data infrastructure, using AI to help with quality control, annotation, and other parts of the pipeline.
At least in our work at Qiongche today, we’ve completely moved away from manual quality checks, annotation, and pretty much every other kind of production-level data processing you can think of.
We don’t think it’s practical to rely on human annotators for this, at least in embodied AI settings.
Right. With that data, we trained our own foundation model.
Given the time, I can only give a very brief overview. We use a world-model architecture, and the inputs are images and, uh, some…
We use language prompts to give the robot instructions, and the model outputs predictions for a future time window.
As well as predictions of the actions it will take.
Why did we choose a world model? The reason is simple: with richer data, we can better model the physical world humans live in.
A world model can make better use of this data.
That, in turn, helps the model navigate unfamiliar physical environments when it encounters them in the real world.
So far, we’ve only released a preview of our model. Next month, we’ll publish a more detailed technical report.
We’ll show that our model already has some zero-shot capabilities, and that after post-training…
It can not only retain much of what it learned during pretraining, but also perform better on the tasks it was post-trained on.
We’ve also achieved leading results on several public benchmarks.
Unfortunately, given the timing, we can’t share our latest figures with you today.
But I can share what I think is a very important finding: by combining data collected without the robot itself with a world model, we’ve already…
This has actually validated our scaling law.
We’ve found that as the amount of data grows, our model’s overall performance continues to improve.
At the same time, as I mentioned earlier, we try to use as much data collected without the robot itself as possible during pretraining.
This helps us collect more realistic and diverse data, giving the model stronger general-purpose capabilities.
During post-training, we also use a robot-free approach. We don’t collect data by having someone operate the robot to…
Then we post-train the model.
The main reasons are that collecting data without the robot is cheaper and more flexible. Just as importantly, it also…
We try to use the same data sources for pretraining and post-training so the data patterns remain consistent throughout.
So as the pretrained model improves, adapting it to new tasks becomes progressively easier.
Right. At the same time, Qiongche Intelligence is also paying close attention to the role of force as a modality in…
Applications in embodied AI.
Let me briefly share what we’re trying now: during pretraining, we use both video-only data and data that includes actions.
But during pretraining, we introduce some force-control data to help the robot develop force-related capabilities.
This is quite intuitive, because force is fundamental. I mean, when you’re, uh…
A change in position generates force, which ultimately creates the interaction we want.
So I think force is truly fundamental to manipulation in embodied AI.
We have a few preliminary findings to share. The first is fairly intuitive: some high-precision manipulation tasks simply can’t be done without force feedback.
And for tasks that may not require quite as much precision but still involve a lot of context—like peeling an apple—
Without force feedback, the success rate is likely to be lower.
Another important finding is that even for tasks people think don’t require force feedback, adding it helps the model converge faster during post-training.
It needs less data, which is really important—and intuitive. With another input modality, the model can learn faster. That brings us back to our…
The point I made at the beginning: this can effectively reduce the cost of post-training and help robots acquire new capabilities faster.
And recently, actually…
The release of GPT-6 Extra has also drawn more attention to work on agentic AI.
We also open-sourced and released our full Robot RSI system a few months ago.
As I mentioned earlier, foundation models for embodied AI tend to focus on how to teach a robot individual, atomic actions.
But deploying it in the field requires many more system-level capabilities. For longer, more complex workflows, we need the ability to schedule tasks and, during execution…
We need to monitor task execution and diagnose problems as they arise.
At the same time,
And when we find that the robot’s capabilities fall short, we need a way for it to keep improving on its own.
There’s actually a very straightforward example here, which is…
On the left is a floor-cleaning demo our embodied AI team presented at the VEC conference in Shanghai in 2024.
A small robot can pick things up off the floor.
At the time, it took two engineers about a month and 2,000 to 3,000 lines of code to get the whole demo working.
But two and a half years later, in 2026, we’re using the latest foundation-model capabilities, built on a system like this…
With just one engineer overseeing the whole system, we can iterate on it in about a day to produce, uh…
…the same thing that took two engineers a month to accomplish two and a half years ago.
So, to echo what I said at the start, our goal has always been to help robots acquire new capabilities faster and at lower cost.
So, to wrap up briefly, over the past year or so at our embodied AI team…
We’ve spent a lot of time exploring real-world data collection, foundation-model pretraining and post-training, and ways for the system to improve itself.
What we’re trying to do is use more real-world data so the model has seen enough real-world situations before it starts learning these skills.
At the same time, we want pretraining to turn what the model learns from that data into strong foundation-model capabilities. Then, through post-training, we want to preserve as much of those pretrained capabilities as possible while…
…quickly learning the tasks we want it to perform, and then using the overall system to help it continually improve on its own.
And we hope this approach will move embodied AI beyond the model of large, project-based teams spending months developing a single capability…
…toward a point where a single algorithm engineer or trained blue-collar worker can deliver a new robotic manipulation capability in two weeks.
…and gradually toward a future where anyone can teach a robot new skills using natural-language instructions.
I hope this approach will help embodied AI deliver greater value in more factories, service settings, and homes.
That’s all I have to share. Thank you, everyone.

## 原文 Original

Thank you so much, David. I mean, I don't know how everyone feels, but, uh, I was surprised.
I'm surprised.
That he said this is a simplified version.
So, um, all right.
Next,
uh, 我们请有请穷车智能的模型负责人吕俊来给我们介绍一下怎么样用真实的人类经验来构建 world action model。
请大家欢迎。
对，呃，
大家好，我叫吕俊，然后来自穷车智能。
今天主要是会跟大家分享一些，呃，我过去一段时间在，呃，就是具身物理AI里面去做模型预训练的一些工作和进展。对。
Okay.
OK，可能先简单介绍一下穷车智能这家公司，我们成立于2023年，是由上海交通大学卢策务教授创办。
然后，
呃，卢老师自己有两个身份，他，呃，是之前在李菲菲团队做博后，然后博士后结束之后回到国内，加入了上海交通大学，
然后今天他是交大的，呃，人工智能学院的副院长，然后也是长江学者。
同时他在回国的第一时间就开始做具身智能相关的研究，所以也是整个国内最早去做具身智能研究的学者之一。
所以我们团队有着，呃，非常多年在，呃，
就是具身智能整个学术领域一些实践。
同时卢策务老师也是一个连续创业者，他之前跟，呃，王世全一起创办了飞西科技一家协作机械臂公司，然后卢老师也拥有超过10年的在，呃，
协作臂本体，包括落地应用方面的一些经验。
呃，我们公司呢，穷车智能是以物理AI基座模型作为我们核心的一个研发目标。
当然为了做好这个模型，为了让这个模型真正在，呃，
人类的生产生活中能够发挥价值，所以我们也会围绕，呃，数据采集、模型的架构的研发，以及硬件本体的设计与研发，
再包括应用场景的落地部署与交付，去做一系列全链路的工作。
然后这里也简单分享一下穷车这两个字的含义，因为可能不是一个，就是一个相对比较晦涩的两个字嘛，就是穷其实代表我们，呃，
这个前沿技术探索、学术背景这样一个出身。
我们是希望我们能够不断去探索具身智能一些前沿的技术，去，呃，在这个物理AI的基础模型上去取得一些新的进展。
然后澈呢，又是希望我们能够将这种，呃，
前沿的技术能够在人类的生产生活中落实一些真正的价值，去创造一些，呃，商业价值，完成一个公司的使命。
那，呃，接下来，哎，sorry，接下来一页可能会稍微分享一下我自己对于，呃，就是物理AI或者说具身智能最近的一些，
呃，一些小小的看法嘛。
因为刚刚也提到了，其实今天所有的具身智能公司，大家其实都在做两件事。
第一件事情就是探索前沿的技术，第二件事情就是希望把这个前沿的技术在真实场景中去做一个落地。
但其实最近几个月，大家也会有越来越多的声音在讨论，就是，
呃，其实这两个之间显然是有非常巨大的 gap 的。
你在今天2026年的今天，我们几乎可以在互联网上看到任何一种机器人 demo，
我们可以看到机器人做任何一样的事情，但是我们却在工厂或者服务业的场景里面，
其实非常难看到一个机器人它真正去满足了，呃，落地场景的要求。
那中间这个巨大的 gap 在哪里呢？
我认为当然有很多，比如说模型的能力，比如说成本，比如说交付的能力，售后运维的能力，但我觉得其中非常重要的一点是在于，呃，
叫做任务部署的效率，或者叫做一个机器人、一个具身智能系统，它获取一个新能力的成本大概是什么样子的。
我们可以看今天我们非常在做的，呃，在做的非常多工厂里面的落地交付，其实回到10年前，我们大家都能看到，
10年前可能也可以做同样的 demo，但为什么它不是一个成立的商业故事？
因为在那个时间点，我们想要用机器人、用AI做任何事情，我们都必须以像最左边，
呃，对，最左边的项目制的方式去推进。
我们需要独立的去滤项，我们需要一整个可能超过10人，甚至超过百人的研发团队，用大概几个月的时间，终于交付部署了工厂里面一个非常简单的工位。
但是这个简单的工位可能它并没有非常强的付费能力，这个巨大的 gap 使得用机器人替代人类劳动力并不是一个很成立的故事。
但是今天AI的出现，因为AI基础模型的出现，其实给了我们一个新的机会，就是我们有，
有可能会将机器人获取新能力的成本从大团队开发数个月去逐渐推动到一个人去用两周内去交付。
就像我们就今天出现的AI coding一样，普通人没有经受过专业的计算机训练，
但是却可以一个人去完成过去可能整个二三十个开发团队才能够做到的事情。
那我们希望具身智能在，我觉得可能会在未来半年或者一年内，我们能够做到由一个算法工程师，或者甚至是一个受训过的蓝领工人，
我们可以叫它FDE或者 anyway，就在两周内完成一个工位的交付。
那在这种情况下，就意味着具身智能可以打开规模化 to be 的一个新的里程碑，可以做更多的商业化场景的尝试。
那再进一步的话，像刚刚提到的，可能我们在现在谈论的算法工程师或者蓝领工人，
他其实做到的还是用我们常规的技术性的工具链，比如说数据采集、模型训练、
测评，然后不断的闭环去让机器人赋予新的能力。
但如果这个能力真的已经降低到，呃，由普通人用一些普通人尝试性的操作，比如说语言、文本、图像，甚至是一些身体的姿态，
就像我们人教会一个小朋友做一件事情一样，去教会一个机器人获取一个新的能力，那就意味着我们进入了具身智能 to C 的时代。
所以我们会，会，大家会看到有非常多的讨论关于 to be 和 to C，但至少在我看来，其实有一个非常重要的脉络，
就是我们需要不断的去压低具身智能获取新任务的难度。
我们推动整个具身智能系数向，就是这个轴线的右边不断去推进，就会使得我们能够打开更多的场景，创造更多的商业价值。
所以我今天可能想要分享的呢，也是，呃，我们在实践中怎么样去真的去降低新任务获取的难度。
这是一项非常复杂系统工程，当然它可能也包括了硬件，包括了部署，呃，但是可能我今天更多会聚焦到，
呃，我自己的工作本身，就是可能围绕一些数据和模型相关的，包括说真实场景的数据采集、基座模型的训练、后训练相关的技术，
以及一些，呃，可能最近比较火的一些 agentic system 去，去帮助整个 robotic system 能够去做一些自动化。
对，首先是数据，但刚刚谈到的，如果我们想要真的想要让具身智能的模型获取新任务更加简单，
那就要求我们的基座模型一定要建过足够多人类真实生产生活中所遇到的场景、物体和任务。
那穷车智能团队呢，其实是在2027年，
呃，当时穷车还没有成立，我们是国内最早去做大规模数据采集的团队之一，同时我们也在2023年率先发布了全球范围内率先发布了无本体的数据采集方案。
同时我们在今年呢，也基于我们自己的无体、无本体的采集设备去做大规模的数据采集。
无本体采集最大的特点就在于，它不再将数采发生在比如说数采工厂或者一个单一的一个，一个车间里面。
这就意味着我们可以把数采工具带到非常多真实的生产场景里面，我们面对真实的物体、真实的场景去做真实的任务，
采集到更多真实的经验，这才能帮助像前页描述的一样，当我们的机器人真的走到一个新的环境里面，呃，它面对这个新的环境，能够以更低的成本学会新的任务。
然后也就是从今年开始吧，我们，呃，让数采这个过程走出了数采工厂，我们没有建设任何一座数采工厂，
在全国现在是接近100个城市，峰值有超过1,000名数采员为我们服务。
到截至今天为止，大概收集了，呃，超过30，接近30万小时的，呃，这个我们自己的数采方案的数据，当然同步我们也在采购，包括 EagleTrace 或者自然，自然视频的 data。
呃，当然这样的规模化的采集其实会带来困难的。
如果说我们是在工厂里面采集，它最大的优势就在于整个采集的过程是非常容易管理的，因为在同一个房间里面，
可能我们同时有100名数采员在对着一个虚假的桌子和一些虚假的物体做相同的操作，那其实非常容易去传达它，
你今天应该采集什么样的任务，以及当它采集出现过程的，出现问题的过程中呢，你也能够第一时间的发现，第一时间的去指正。
但当如果这个数据采集离开了这样固定的数采工位，进入到了真实的生产和工作场景，它的管理的困难就会极度的加大，
因为这些人他可能主观上会偷懒，或者客观上他不理解数据采集的过程，他可能没有办法把这个数据采集过程很好的做好。
然后另外一点，当这个数据变得足够多样，他使用的是一些在数采运营过程中难以预期到的物、物体、场景，呃，这样更多样的物体，
就会使得质检和标注的难度也急剧的上升。
因此想要去，呃，就当我们做了这种无本体的采集，获得了更多样的数据，我们就需要面对这样的困难，那破解这样的困难呢，就需要搭建更加稳健的整个 data infra 的 system。
呃，当然我觉得整个数据管线其实在 AI 领域是一个非常常见的东西，
包括说，呃，更常规的 AI，以及说自动驾驶领域，大家都会需要有高效的数据管线来保证我们时刻有好的数据交付给训练的过程。
但其实对于具身来讲，刚刚提到的两点困难，它就会带来一些新的挑战，比如说我们其实需要让这个数据，它不只是能够交付给训练，
还需要在几乎在 T+0 的时间范围内，给一线的数采、数采的团队第一时间的反馈，
告诉它最新采集到的一个 batch 的 data 是好的还是坏的。
然后同时呢，因为整个数据它在，呃，不只是刚刚提到的这种质量的反馈，也包括面向训练的数据的质检和标注，也都会变得更加复杂，
所以我们也会需要有更多 AI native 的 data infra，我们会让更多的 AI 技术去帮助我们完成质检、标注等等的流程。
至少在穷车今天的实践里面，我们已经完全放弃了，呃，生产级别的人工的质检、标注和，呃，就是你能想到的各种对数据处理的工作。
我们认为这个其实在，呃，至少在具身这样的，这样的场景里面是不具备人类标注员实践的价值的。
对，然后有了这个模型呢，我有了这些数据呢，我们训练了自己的基座模型，
当然今天时间的问题，可能只能非常简单的介绍，就是告诉大家我们是一个世界模型的架构，我们输入的是图像和，呃，一些，
呃， language 的 prompt 去给这个机器人做一些指令，然后输出是一些对未来 window 的预测，
以及 action 的预测。
当然为什么选择世界模型，其实也非常简单，就是当我们拥有了更加丰富的数据，能够更好的建模这个人类物理世界的时候呢，
世界模型能够更好的吸收这些数据，
然后来进一步帮助这个模型在真的建到 novel 的物理世界的时候，它能够知道怎么去面对这个物理世界。
那，呃，当然其实我们之前只是发布了一个我们自己模型的 preview，然后未来其实在下个月我们会发布一个更详尽的技术报告，
我们会展示我们的模型已经具备一定的 Zero Trust 的能力，以及在经过后训练的时候呢，
不仅能够比较好的保留预训练已经获得的能力，也可以在，呃，后训练过的任务上有更好的表现。
我们也在一些公开的 benchmark 上取得比较领先的表现。
当然就是因为实，就是时间点的原因，非常遗憾，可能今天没有办法向大家公开我们最新的一些数字，
但其实可以跟大家分享一些我们我认为非常重要的结论，就是我们已经在这种无本体的数据和世界模型的组合下，
其实验证到了我们的 scaling law。
我们会发现，伴随着 data 的不断的增长，我们是可以让我们的，呃，整个模型的性能有一个持续的上升。
呃，同时呢，我们这个模型经过预训练之后，呃，就刚刚有提到，我们会在预训练的过程中尽量使用无本体数据，
帮助我们采集到更加真实多样的数据，然后让这个模型有更强的通用能力。
那我们在后训练过程中，同样也会用无本体的方案，我们不会用要操作的方案去收集 data 去，呃，
post train 这个，这个 model。
然后重要的原因也在于，首先，呃，无本体的采集方案它成本更低，更加灵活，那同时很重要的也在于，呃，
我们尽可能的去保留预训练和后训练使用的是相同的数据来源，使得它的整个 data 的 pattern 是非常一致的。
所以在这种情况下，就会使得新任务的适配难度能够伴随着预训练模型的增长而得到不断的降低。
对，同时穷车智能也非常关注力这个模态在，呃，
具身智能里面的应用。
哎，简单分享一下，就是我们现在的尝试是在我们的预训练阶段，会使用纯视频和动作的数据，
但是会在预训练阶段去引入一些力控的数据去帮助机器人获得一些力层面的能力。
这个其实非常符合直觉，因为力其实是非常本质的嘛，就是你是，呃，
位置发生产生了力，最终才产生了我们想要的交互。
所以其实力对，我觉得对具身智能操作而言，其实是非常第一性的一个东西。
那我们有一些简单的结论可以分享吧，第一点就是非常符合直觉的，对于一些高精度的操作，如果你在没有力的模态的加入之下，你是无法做到的。
然后对于一些可能相对没有那么高精度，但是也是一些，呃，比较 context rich 的操作，比方说削一个苹果皮，
如果你没有力的模态的话，它可能成功率会更加低。
然后同时还有一个非常重要的，哪怕是在大家认为不需要力学模态的一些任务上，其实，呃，力的模态的加入会帮助这个模型在后训练中收敛的更快，
需要的数据更少，这个其实非常重要的，呃，也非常符合直觉，因为它你多了一个模态的输入，就意味着你可以学习的更快，这也就回应到了我们，
呃，最开始我分享的观点，这会有效的帮助我们在后训练过程中部署的成本下降，帮助机器人更快的获取新的能力。
呃，同时今最近其实，
呃，GPT-6 Extra 的出现呢，也让大家更加关注 agentic 方面的工作。
我们，呃，其实也是在前几个月开源了，以及发布了我们的整个 Robot RSI 的 system。
因为前面介绍到的具身智能的基座模型呢，它可能更多关注到的是一个单一的原子动作，我们怎么更好的让它去学会。
但是真的要把它交付到现场，其实还是有非常多的系统能力，比如说对于一些更长程和复杂的工作流，我们需要有一些任务的调度的能力，以及在执行的过程中，
我们需要对任务系统有一些，呃，执行和诊断。
同时呢，
当我们发现能力不够用的时候呢，可能还要有一些自进化帮助能力去不断的提升。
这里其实有个非常直接的 case，就是，呃，
左边其实是我们穷车智能团队在 2024 年参加上海的 VEC 大会的时候展示的一个地面清理的 demo，
一个小的机器人能够从地上捡起一些东西。
然后当时我们想要做到这个 demo 呢，大概两个工程师用了一个月的时间编写了，呃，2,000 到 3,000 行代码去走通了整个 demo。
但是两年半之后，在 2026 年的今天，我们用最新的机模能力，然后基于这样一套 system，
我们其实可以用一个工程师看着我们的整个 system，在大概一天时间里面去迭代出，呃，
我们两年半之前用两个人月同样做到的一件事情。
所以再次 echo 可能，呃，最开始我的分享，就是我们一直想要做的事情，就是希望，呃，机器人能够用更快的速度、更少的成本去获取新的能力。
所以最后其实是一个小小的总结，就是，呃，我，我在穷车智能的，呃，最近一年吧，
可能我们花了非常多时间在一些真实数据采集、基座模型预训练和后训练，以及系统自进化方面做了非常多的探索。
我们想要做的呢，就是希望用真实世界的数据更多去让模型在学习这些能力之前，就见过足够多的真实场景。
同时呢，又希望通过模型的预训练把这些数据的能力转化成强的机模能力，再通过后训练的技术尽可能的保留预训练能力的同时呢，
尽快的去学会我们想要它完成的任务，然后再依靠整个 system 去帮助这个系统能够很好的，呃，自进化。
然后我们希望通过这个方式，让具身智能能够从项目制大团队开发数个月完成一个能力，
逐渐推进到由一个算法工程师或者一个受训的蓝领工人用两周交付一个，呃，机器人的操作能力，
再逐渐进化到普通人能够用自己的自然语言指令去帮助机器人学会新的技能。
那我希望通过这种方式去推动具身智能能够在，呃，更多工厂、服务业以及家庭场景里面发挥更多的价值。
然后我的分享大概就是这些，谢谢大家。
