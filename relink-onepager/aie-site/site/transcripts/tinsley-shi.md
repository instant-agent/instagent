# 百万沙箱背后的Agent强化学习基础设施
# Reinforcement Learning at Scale on Agent Substrate: Orchestrating Millions of Sandboxes

讲者 Speaker：Tinsley Shi
时间 Time：2026-11-05 17:12–17:24（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

然后下一位是来自谷歌的Timsley。
接下来有请来自谷歌的嘉宾 Timsley，大家欢迎！
大家欢迎。
啊大家好。 大家下午好。
我是来自谷歌Agent Infra的产品经理。我叫诗婷。
今天我们来谈一下。
首先强化学习或训练应该是个非常热门的话题。
在做有多少同学是目前在做强化学习或者试图学习强化学习的？
有的话举个手好吗？
好的。
还挺多的。
那我感觉我今天的难度可能给大家上点难度。
有点有点干货。
好的。
我们开始讲一下。
首先为什么我今天讲的是百万量级？
就是今天如果大家去看强化学习对模型的训练有多重要，你会看到比如说Kimi K3、DeepSeek V4、Flash、GLM。
强化学习的后训练在比如说coding特定的任务上，它对模型效果提升是巨大的。
而且持续增长。
那么今天这些所有的前沿实验室都在强化学习训练，并且规模越来越大。
但是很多时候，当我们跟研究员聊的时候，他其实发现了一个很大的问题是说，我的可能很大一部分的程度我想持续的训练，
但是我会block在基础设施。
这个基础设施是什么？
其实是如何持续调度大规模的沙箱。
我们首先从最简单的一个RL的loop我们来讲起。
比方说我们要做一个训练，这个task是让这个AI输出一个hello world。
那我们这个任务就叫输出hello world，用python写。
那一般来说我们会给它一个镜像。
镜像里面打包了一个基础的python库。
你可以这个agent里面写。
那首先你要准备好这个镜像，在这个沙箱里。
那因为它是需要执行这个工作，有一些脱扣，它不再是像单纯的对话。
那么你就需要这些不可信的执行的code放在sandbox里。
也就是说每一次的这个LLM思考完了以后，这个东西都会放到sandbox里去执行。
执行完了之后呢，你就会去看，哎，执行完它写的是不是到底是hello world，
还是说hello今天的hello AI engineer伤害，对吧？
那结束完了之后呢，我们会进行一个评分，可以是LLM作为judge评分，哎，这个是对的还是这个是错的。
这个是大体的整个每次RL的强化学习的rollout的流程。
那么你会发现沙箱在每一步，每一个条轨迹上都必须要执行。
但是当我们在实践中的时候，你会发现出现了很多问题。
首先我刚才说的只是一个非常简单的一个过程，但实际上通常来说，前沿实验室对一个任务你会让LLM产生比如说16个16个任务，
而且每一个任务它的难度都指数级的上升。
那么今天你去看比如说小米它有一个实时直播的RL dashboard，
它上面会说，哎，我一次单个的任务它就要执行1000个1000个task，并且每个task都要做16次的这个rollout。
也就是说我单次这个沙箱的起停就要满足16000次。
这是一个非常常见的数字在前沿实验室。
但是对于我们普通的比如说agent serving和inference，你很少能够达到并发量这么大的一个量级。
首先这就对我们基础设施，比如说传统的容器infra产生巨大的挑战。
因为没有见过这么大的吞吐量。
第二点，我们的这个随着我们比如说code agent这些task，它也会变得越来越难。
那今天这些前沿实验室训练的时候，它拿的这个数据都会经常打包成一个镜像。
比如说拿一个GitHub的仓库，打包成一个镜像，像sweet bench，然后这些镜像也安装了各种依赖包。
你会发现它的这个size非常的大，基本上每一个镜像都会超过一个GB，基本上是几个GB不等。
这样的一个挑战，而且他们在训练的超大数据规模，如果你去看Kimi K3的这个技术报告，
他们训练了超过150万个镜像。
那在这样大的体量下，
我们的网络存储怎么把这个镜像拉取、解析，能够快速的执行，不影响这个整体的训练流程，其实是个非常大的挑战。
啊第三点其实是影响到的数据质量。
因为在你整个过程中，我们会发现这个研究员经常说在传统的这个情况下，我们的沙箱大概要等它几分钟，
比如说把这些镜像准备好等等等等。
但是如果在实际的训练过程中，
这些情况就有可能被你的reward的这个评估评估为，哎，这个任务没有完成。
有比如说内存溢出啊，或者超时等等。
那么这个你的整体的训练数据其实是被污染了，它没有正确的评定这个任务是否真的完成，而是是因为基础设施的问题而被评判为了没有完成。这会影响到最终模型的权重输出。
啊更大的一个问题是说，哎，今天我们其实是去看这些沙箱的过程中，它其实我们发现80%的时间它都是空的，
只有只有15%的时间它是在真正工作。
它80%的时间是在等这个模型产生，哎，我要写什么code，或者下一步的计划，等它的这个思维链的思考啊。
那这个过程其实我们的大量的沙箱是空闲的。
对于一个前沿实验室来说，它要适应比如说每天百万量级的这样一个轨迹，那这样对他们来说资源是一个极大的浪费。
而且这些等待的过程也使得我们非常昂贵的GPU啊，可能是百万美元的GPU集群就在那等几分钟，这其实是巨大巨大的一个浪费。
呃那我们今天呃聊的是一个Google的开源项目啊，我们对这个专门为了强化学习的后训练做的一个沙箱的基础设施，
如何能够高效的调度。
呃我们给的数字是，
我们可以做到百万量级，
同时的并发，它能够稳定持续的我们跑了8天，它都没有崩，没有产生一个沙箱的错误。
第二这个它能够使得首次指令的时间能够达到一秒以内，
包括P99的延迟也是在一秒以内。
第三装填这些沙箱，我们用的是一个预热池的方式，装填这100万个沙箱，你只需要用12分钟的时间，
并且我们这个测试是通过30万个大规模的镜像，它们都是公开的这些，比如说sweet bench啊，市面上大家有的数据集，
这个是我们今天啊，我们能够做到的一个情况啊。
这个情况理论上应该能够满足大大部分的场景。
如果你不是超大规模的实验室，我觉得这个这个应该是你今天就是open source可以用的一个东西。
那我们讲讲我们主要做了些什么东西能够使得它遇到哪些瓶颈，呃怎么解决的。
呃我们的架构大概分成四层，第一层其实我们的研究员他只想关心说，
哎，我的数据集是什么，我要用哪个哪个算法，哪个policy，他其实上层是一个非常简单的python SDK，
你只只需要写你的业务代码就可以，和和这个底层的infra调度没有任何关系。
那第二层我们是我们的这个后端，我们做了大量的工作是说，
哎，今天30万个镜像部署到比如说4000个CPU的节点上，这个过程它是怎么做的，
我们通过一些啊动态的算法能够使得这个镜像是呃放置在离这个节点更近的位置，通过这些cache的方式使得它的镜像的拉取和解析能够更快。
啊第三点是，在传统的过程中你会发现这个啊，这个控制平面的infra它会经常的崩溃或者超时，
因为它本身是没有设计过为这样前所未有的规模来设计的。
那么今天我们在这个控制平面上也做了大量的优化，使得它能够承载这样一个高吞吐量的情形。
呃我想谈一下我们遇到的一些这个呃瓶颈，比如说刚才提到的这个API server啊，
我们做了大量的这个在控制器上控制平面上的调整啊。
第二个问题是说，哎，我们会发现啊，其实在你的网络的identity上也会遇到问题，因为你是一个指数级的上升，
比如说你是一个批量处理的任务X乘以16，这非常大量，非常容易使得你的网络的identity也是指数级上升，
这大大大部分的情况下你是会遇到各种各样的问题。
所以呢我们进对这个网络的identity也进行了简化，使得你如果产生1万个沙箱，你也你也最多只需要512个identity，这样大规大幅的降低了整体集群的压力。
啊第三就是我们的这个镜像的分发，其实超大规模的镜像分发是，在每一个这个呃场景下都会产生呃挑战。
那最终我们实现的情形是，我们还能够提升非常高的密度，在一个节点上你能够部署60个沙箱，这个对于超大规模的训练来说是非常重要的，
你能够提升你的利用率。
啊并且我们这个沙箱的服务，并且不止验证在了GPU上，我们也在我们的TPU上做了一个验证，
我们训练了Qwen的379B的一个大模型，然后我们并且同时验证了它能够在呃一秒内完成所有的这个调度和手首次指令执行。
呃下面是有一个demo，但是好像这个视频有点问题，呃这展示的是我们就是整体一个一个数据看板，
能从整体的每一个从你roll out的细节一直到每个过程，呃整体的数据看板沙箱的这个波动和这个roll out的每每一次的时间。
啊整体来说，其实呃我们还遇到了一些新问题，就比如说在这个大规模下，有些有些的场景是需要有一些初始化的这个脚本，
你如何去做这个事情，其实是在预热池下它已经有一些瓶颈，并且呢如何更加进一步的提高这个沙箱的密度，降低这个资源成本。
啊这些问题，这呃这也是我们下一代的架构，我们称之为agent substrate，呃agent基座，
它能够通过呃snapshot快照和快速起停的方式完成，使得你每一步的这个优化都通过快照恢复，呃低于亚秒级的方式，
这个能够大幅提升你的沙箱的密度和降低你的成本，使得你的空闲时间都被优化掉。
啊最后一点是我们在控制平面上遇到的这瓶颈，我们会用一个新的数据平面来呃突破这个吞呃吞吐的瓶颈。
呃这个也是我们一一个demo，就是可以实现呃大规模的这个起停，并且在亚秒级的情形。
OK时间有限，呃呃主要的三个take away，首先呃如果你是一个大规模实验室，或者在百万量级，
或者是比它更小的实验，大部分的情况下，目前的这个方案我们叫agent sandbox，呃基于Kubernetes的，
它其实已经能够满足了你的需求。
啊其次我们在正在开发下一代的架构，它使得这个整整体的成本优化会更好，然后我们预计是这个月底会发布一个项目。
啊最后一点是我们的所有项目都是开源的，我们也非常希望能够和国内的这些呃实验室或者创业者们一起探讨啊，欢迎大家呃给我们share feedback，在我们的开源社区，谢谢大家。
呃thank you team sleep from Google，谢谢呃谷歌的这个team sleep。

## English

Next up is Timsley from Google.
So the next one our guest is Timsley from Google. Let's welcome.
Please give them a warm welcome.
Hello, everyone. Good afternoon.
I’m Shiting, a product manager on Google’s Agent Infrastructure team.
Today, we’re going to talk about…
First, reinforcement learning and training are very hot topics right now.
How many of you are currently working on reinforcement learning or trying to learn about it?
If so, could you raise your hand?
Okay.
Quite a few of you.
Looks like I might need to make today’s talk a bit more challenging for you all.
I’ll share some practical insights.
Okay.
Let’s get started.
First, why am I focusing on the million-scale level today?
If you look at how important reinforcement learning is to training models today, you’ll see it in models like Kimi K3, DeepSeek V4, Flash, and GLM.
In post-training, reinforcement learning can dramatically improve a model’s performance on specific tasks, such as coding.
And the gains keep growing.
So today, all the leading AI labs are using reinforcement learning to train their models, and they’re doing it at an ever-larger scale.
But when we talk to researchers, a major problem often comes up: they want to keep training their models, often at a much larger scale.
But I get blocked by the infrastructure.
What is this infrastructure?
The real challenge is how to continuously orchestrate sandboxes at scale.
Let’s start with the simplest reinforcement learning loop.
Suppose we want to train an AI to output “Hello, world.”
So the task is to write a Python program that prints “Hello, world.”
Generally, we’d give it a container image.
The image comes with the basic Python libraries installed.
You can write it in this agent.
First, you need to have the image ready in the sandbox.
Because it needs to execute the task and use some tools, it’s no longer just a simple conversation.
So you need to run this untrusted code in a sandbox.
In other words, after each time the LLM finishes thinking, its output is sent to the sandbox for execution.
Once it’s run, you check whether it actually prints “Hello, world.”
Or does it say, “Hello, AI engineer,” or something else? Right?
Once it’s done, we score it. We can use an LLM as a judge to decide whether the result is right or wrong.
That’s roughly how each rollout works in RL training.
So you’ll notice that the sandbox has to run at every step of every rollout.
But in practice, you’ll find that a lot of problems come up.
First, what I just described was a very simple process. In practice, frontier labs typically have the LLM generate, say, 16 attempts for a single task.
And the difficulty of each task increases exponentially.
If you look at Xiaomi’s real-time RL dashboard today, for example,
It shows that a single training run involves 1,000 tasks, with 16 rollouts for each task.
That means the sandbox needs to start and stop 16,000 times in a single run.
That’s a very common number at frontier labs.
But with ordinary agent serving and inference, you rarely see concurrency at anything like that scale.
First, this poses a huge challenge for our infrastructure, including traditional container infrastructure.
Because it’s never had to handle throughput on this scale.
Second, tasks for agents like coding agents are also becoming increasingly difficult.
So when frontier labs train their models today, they often package the data into an image.
For example, they’ll package a GitHub repository into an image, as with SWE-bench, and install all the necessary dependencies in that image.
You’ll find these images are quite large. Almost every one is over a gigabyte, and many are several gigabytes.
That’s one challenge. And the scale of their training data is enormous—if you look at the Kimi K3 technical report,
They trained on more than 1.5 million images.
At that scale,
Getting our network storage to pull and unpack these images quickly enough to run them without slowing down the overall training process is a major challenge.
The third challenge is data quality.
Because throughout the process, researchers often tell us that, with the traditional setup, they have to wait several minutes for a sandbox to start up.
For example, the system has to prepare the images and so on.
But during the actual training process,
These delays could cause the reward evaluator to mark the task as incomplete.
For example, it might run out of memory or time out.
That means your training data is effectively contaminated. The task is marked as incomplete not because it actually failed, but because of an infrastructure issue. That, in turn, affects the model’s final weights.
An even bigger issue is that, when we looked at these sandboxes, we found they were idle 80% of the time.
They’re actually doing useful work only 15% of the time.
For 80% of the time, the sandbox is waiting for the model to decide what code to write or what to do next—waiting for it to work through its chain of thought.
So during that process, a large number of our sandboxes are idle.
For a frontier lab handling millions of trajectories a day, that’s an enormous waste of resources.
And all that waiting leaves our extremely expensive GPUs—potentially a GPU cluster worth millions of dollars—sitting idle for minutes at a time. That’s a tremendous waste.
Today we’re talking about an open-source Google project: sandbox infrastructure built specifically for reinforcement-learning post-training.
How can we schedule those resources efficiently?
The figures we’re giving are...
We can scale to millions.
We can run millions concurrently. In our eight-day test, the system stayed stable throughout, without crashing or producing a single sandbox error.
Second, it can bring the time to the first instruction down to under one second.
Even the P99 latency is under one second.
Third, we use a prewarmed pool to provision the sandboxes. It takes just 12 minutes to provision a million of them.
And we ran this test using 300,000 large container images from public datasets, such as SWE-bench and others widely available.
That’s what we’re able to achieve today.
In theory, this should meet the needs of the vast majority of use cases.
If you’re not a hyperscale lab, I think this is something you can use as open source today.
Now let’s talk about the main bottlenecks we encountered and what we did to overcome them.
Our architecture has roughly four layers. At the first layer, researchers really just want to focus on...
What’s my dataset? Which algorithm and policy should I use? At the top layer, it’s really just a simple Python SDK.
You just write your application code; you don’t need to worry about the underlying infrastructure or scheduling.
The second layer is our backend, where we’ve done a lot of work to...
Say you need to deploy 300,000 images across 4,000 CPU nodes. How does that process work?
We use dynamic algorithms to place images closer to the nodes that need them. Caching then speeds up image pulls and parsing.
Third, with traditional approaches, you often find that the control-plane infrastructure crashes or times out.
Because it was never designed to operate at this unprecedented scale.
So we’ve also made extensive optimizations to the control plane to handle this level of throughput.
I’d like to talk about some of the bottlenecks we’ve encountered, such as the API server I mentioned earlier.
We’ve made extensive changes to the controllers and the control plane.
The second issue is network identity: as you scale exponentially, you start running into problems there too.
For example, if a batch job scales by a factor of 16, that’s a huge increase, and the number of network identities can grow exponentially too.
In the vast majority of cases, you’ll run into all kinds of problems.
So we simplified network identity as well. Even if you create 10,000 sandboxes, you need at most 512 identities, which greatly reduces the load on the cluster.
Third is image distribution. Distributing images at a very large scale poses challenges in every scenario.
Ultimately, we were able to achieve very high density: you can deploy 60 sandboxes on a single node. That’s crucial for training at a massive scale.
You can improve resource utilization.
And we’ve validated our sandbox service not only on GPUs, but also on our TPUs.
We trained a 379-billion-parameter Qwen model and confirmed that it could complete scheduling and execute its first instruction within one second.
Next is a demo, though there seems to be a problem with the video. It shows our overall data dashboard.
The dashboard lets you see the whole process, from the details of each rollout to fluctuations in sandbox usage and the time each rollout takes.
Overall, we’ve also run into some new challenges. For example, at this scale, some scenarios require initialization scripts.
How do we handle that? The warm pool is already becoming a bottleneck. We also need to further increase sandbox density and reduce resource costs.
These challenges are what our next-generation architecture, which we call Agent Substrate, is designed to address.
It uses snapshots and fast startup and shutdown, so each step can resume from a snapshot in under a second.
This can greatly increase sandbox density and reduce costs by eliminating idle time.
Finally, we’ve hit a bottleneck in the control plane. We’ll introduce a new data plane to overcome this throughput bottleneck.
This is another demo showing how we can start and stop sandboxes at scale in under a second.
Okay, time is limited, so here are three main takeaways. First, if you’re a large-scale lab, operating at the million-sandbox scale...
...or a smaller lab, in most cases our current Kubernetes-based solution, which we call Agent Sandbox, will meet your needs.
It can already meet your needs.
Second, we’re developing a next-generation architecture that will improve overall cost efficiency, and we expect to release a project by the end of this month.
Finally, all our projects are open source. We’d love to connect with labs and startups here in China, so please share your feedback in our open-source community. Thank you!
Thank you to the Google team.

## 原文 Original

然后下一位是来自谷歌的Timsley。
So the next one our guest is Timsley from Google. Let's welcome.
大家欢迎。
啊大家好。 大家下午好。
我是来自谷歌Agent Infra的产品经理。我叫诗婷。
今天我们来谈一下。
首先强化学习或训练应该是个非常热门的话题。
在做有多少同学是目前在做强化学习或者试图学习强化学习的？
有的话举个手好吗？
Okay.
还挺多的。
那我感觉我今天的难度可能给大家上点难度。
有点有点干货。
Okay.
我们开始讲一下。
首先为什么我今天讲的是百万量级？
就是今天如果大家去看强化学习对模型的训练有多重要，你会看到比如说Kimi K3、DeepSeek V4、Flash、GLM。
强化学习的后训练在比如说coding特定的任务上，它对模型效果提升是巨大的。
而且持续增长。
那么今天这些所有的前沿实验室都在强化学习训练，并且规模越来越大。
但是很多时候，当我们跟研究员聊的时候，他其实发现了一个很大的问题是说，我的可能很大一部分的程度我想持续的训练，
但是我会block在基础设施。
这个基础设施是什么？
其实是如何持续调度大规模的沙箱。
我们首先从最简单的一个RL的loop我们来讲起。
比方说我们要做一个训练，这个task是让这个AI输出一个hello world。
那我们这个任务就叫输出hello world，用python写。
那一般来说我们会给它一个镜像。
镜像里面打包了一个基础的python库。
你可以这个agent里面写。
那首先你要准备好这个镜像，在这个沙箱里。
那因为它是需要执行这个工作，有一些脱扣，它不再是像单纯的对话。
那么你就需要这些不可信的执行的code放在sandbox里。
也就是说每一次的这个LLM思考完了以后，这个东西都会放到sandbox里去执行。
执行完了之后呢，你就会去看，哎，执行完它写的是不是到底是hello world，
还是说hello今天的hello AI engineer伤害，对吧？
那结束完了之后呢，我们会进行一个评分，可以是LLM作为judge评分，哎，这个是对的还是这个是错的。
这个是大体的整个每次RL的强化学习的rollout的流程。
那么你会发现沙箱在每一步，每一个条轨迹上都必须要执行。
但是当我们在实践中的时候，你会发现出现了很多问题。
首先我刚才说的只是一个非常简单的一个过程，但实际上通常来说，前沿实验室对一个任务你会让LLM产生比如说16个16个任务，
而且每一个任务它的难度都指数级的上升。
那么今天你去看比如说小米它有一个实时直播的RL dashboard，
它上面会说，哎，我一次单个的任务它就要执行1000个1000个task，并且每个task都要做16次的这个rollout。
也就是说我单次这个沙箱的起停就要满足16000次。
这是一个非常常见的数字在前沿实验室。
但是对于我们普通的比如说agent serving和inference，你很少能够达到并发量这么大的一个量级。
首先这就对我们基础设施，比如说传统的容器infra产生巨大的挑战。
因为没有见过这么大的吞吐量。
第二点，我们的这个随着我们比如说code agent这些task，它也会变得越来越难。
那今天这些前沿实验室训练的时候，它拿的这个数据都会经常打包成一个镜像。
比如说拿一个GitHub的仓库，打包成一个镜像，像sweet bench，然后这些镜像也安装了各种依赖包。
你会发现它的这个size非常的大，基本上每一个镜像都会超过一个GB，基本上是几个GB不等。
这样的一个挑战，而且他们在训练的超大数据规模，如果你去看Kimi K3的这个技术报告，
他们训练了超过150万个镜像。
那在这样大的体量下，
我们的网络存储怎么把这个镜像拉取、解析，能够快速的执行，不影响这个整体的训练流程，其实是个非常大的挑战。
啊第三点其实是影响到的数据质量。
因为在你整个过程中，我们会发现这个研究员经常说在传统的这个情况下，我们的沙箱大概要等它几分钟，
比如说把这些镜像准备好等等等等。
但是如果在实际的训练过程中，
这些情况就有可能被你的reward的这个评估评估为，哎，这个任务没有完成。
有比如说内存溢出啊，或者超时等等。
那么这个你的整体的训练数据其实是被污染了，它没有正确的评定这个任务是否真的完成，而是是因为基础设施的问题而被评判为了没有完成。这会影响到最终模型的权重输出。
啊更大的一个问题是说，哎，今天我们其实是去看这些沙箱的过程中，它其实我们发现80%的时间它都是空的，
只有只有15%的时间它是在真正工作。
它80%的时间是在等这个模型产生，哎，我要写什么code，或者下一步的计划，等它的这个思维链的思考啊。
那这个过程其实我们的大量的沙箱是空闲的。
对于一个前沿实验室来说，它要适应比如说每天百万量级的这样一个轨迹，那这样对他们来说资源是一个极大的浪费。
而且这些等待的过程也使得我们非常昂贵的GPU啊，可能是百万美元的GPU集群就在那等几分钟，这其实是巨大巨大的一个浪费。
呃那我们今天呃聊的是一个Google的开源项目啊，我们对这个专门为了强化学习的后训练做的一个沙箱的基础设施，
如何能够高效的调度。
呃我们给的数字是，
我们可以做到百万量级，
同时的并发，它能够稳定持续的我们跑了8天，它都没有崩，没有产生一个沙箱的错误。
第二这个它能够使得首次指令的时间能够达到一秒以内，
包括P99的延迟也是在一秒以内。
第三装填这些沙箱，我们用的是一个预热池的方式，装填这100万个沙箱，你只需要用12分钟的时间，
并且我们这个测试是通过30万个大规模的镜像，它们都是公开的这些，比如说sweet bench啊，市面上大家有的数据集，
这个是我们今天啊，我们能够做到的一个情况啊。
这个情况理论上应该能够满足大大部分的场景。
如果你不是超大规模的实验室，我觉得这个这个应该是你今天就是open source可以用的一个东西。
那我们讲讲我们主要做了些什么东西能够使得它遇到哪些瓶颈，呃怎么解决的。
呃我们的架构大概分成四层，第一层其实我们的研究员他只想关心说，
哎，我的数据集是什么，我要用哪个哪个算法，哪个policy，他其实上层是一个非常简单的python SDK，
你只只需要写你的业务代码就可以，和和这个底层的infra调度没有任何关系。
那第二层我们是我们的这个后端，我们做了大量的工作是说，
哎，今天30万个镜像部署到比如说4000个CPU的节点上，这个过程它是怎么做的，
我们通过一些啊动态的算法能够使得这个镜像是呃放置在离这个节点更近的位置，通过这些cache的方式使得它的镜像的拉取和解析能够更快。
啊第三点是，在传统的过程中你会发现这个啊，这个控制平面的infra它会经常的崩溃或者超时，
因为它本身是没有设计过为这样前所未有的规模来设计的。
那么今天我们在这个控制平面上也做了大量的优化，使得它能够承载这样一个高吞吐量的情形。
呃我想谈一下我们遇到的一些这个呃瓶颈，比如说刚才提到的这个API server啊，
我们做了大量的这个在控制器上控制平面上的调整啊。
第二个问题是说，哎，我们会发现啊，其实在你的网络的identity上也会遇到问题，因为你是一个指数级的上升，
比如说你是一个批量处理的任务X乘以16，这非常大量，非常容易使得你的网络的identity也是指数级上升，
这大大大部分的情况下你是会遇到各种各样的问题。
所以呢我们进对这个网络的identity也进行了简化，使得你如果产生1万个沙箱，你也你也最多只需要512个identity，这样大规大幅的降低了整体集群的压力。
啊第三就是我们的这个镜像的分发，其实超大规模的镜像分发是，在每一个这个呃场景下都会产生呃挑战。
那最终我们实现的情形是，我们还能够提升非常高的密度，在一个节点上你能够部署60个沙箱，这个对于超大规模的训练来说是非常重要的，
你能够提升你的利用率。
啊并且我们这个沙箱的服务，并且不止验证在了GPU上，我们也在我们的TPU上做了一个验证，
我们训练了Qwen的379B的一个大模型，然后我们并且同时验证了它能够在呃一秒内完成所有的这个调度和手首次指令执行。
呃下面是有一个demo，但是好像这个视频有点问题，呃这展示的是我们就是整体一个一个数据看板，
能从整体的每一个从你roll out的细节一直到每个过程，呃整体的数据看板沙箱的这个波动和这个roll out的每每一次的时间。
啊整体来说，其实呃我们还遇到了一些新问题，就比如说在这个大规模下，有些有些的场景是需要有一些初始化的这个脚本，
你如何去做这个事情，其实是在预热池下它已经有一些瓶颈，并且呢如何更加进一步的提高这个沙箱的密度，降低这个资源成本。
啊这些问题，这呃这也是我们下一代的架构，我们称之为agent substrate，呃agent基座，
它能够通过呃snapshot快照和快速起停的方式完成，使得你每一步的这个优化都通过快照恢复，呃低于亚秒级的方式，
这个能够大幅提升你的沙箱的密度和降低你的成本，使得你的空闲时间都被优化掉。
啊最后一点是我们在控制平面上遇到的这瓶颈，我们会用一个新的数据平面来呃突破这个吞呃吞吐的瓶颈。
呃这个也是我们一一个demo，就是可以实现呃大规模的这个起停，并且在亚秒级的情形。
OK时间有限，呃呃主要的三个take away，首先呃如果你是一个大规模实验室，或者在百万量级，
或者是比它更小的实验，大部分的情况下，目前的这个方案我们叫agent sandbox，呃基于Kubernetes的，
它其实已经能够满足了你的需求。
啊其次我们在正在开发下一代的架构，它使得这个整整体的成本优化会更好，然后我们预计是这个月底会发布一个项目。
啊最后一点是我们的所有项目都是开源的，我们也非常希望能够和国内的这些呃实验室或者创业者们一起探讨啊，欢迎大家呃给我们share feedback，在我们的开源社区，谢谢大家。
呃thank you team sleep from Google，谢谢呃谷歌的这个team sleep。
