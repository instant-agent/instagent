# Kubernetes不等于Agent沙箱
# Kubernetes Is Not Your Sandbox

讲者 Speaker：Mislav Ivanda
时间 Time：2026-11-05 14:51–15:05（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

那下一位就是来自 Dayton
a 的 Mislav。
那么，让我们用掌声欢迎来自 Daytona 的 Mislav。
啊，掌声欢迎，谢谢。
谢谢。接下来是下一场演讲。
这个，这个就是下一个。
好的，
大家好。
我叫 Mislav，是来自 Daytona 的一名经验丰富的开发工程师。
今天我想谈谈，为什么 Kubernetes 不适合用作智能体基础设施。
先声明一下：这场演讲不是要贬低 Kubernetes。Kubernetes 很棒。
我们自己的控制平面也在用 Kubernetes。
我想在座各位的公司大多也在用 Kubernetes，但我想说明的是，为什么不该选它来做智能体基础设施层。
所以我想提前提醒大家：不要走这条路，应该选择其他方案。
那么，为什么是 Kubernetes 呢？
因为在公司里做 AI 智能体项目，通常到了一定阶段，你就会需要隔离的运行环境。
比如运行智能体生成的代码，或者让智能体访问命令行，等等。
于是你找到公司的基础设施团队，请他们搭建一个 Kubernetes 集群来运行 Pod。
然后在 Kubernetes 里进行这些测试，
然后，嗯……
这就是为什么我们会在这个话题里讨论 Kubernetes。
我们 Daytona 是一家提供沙箱服务的公司，所以我想，最好先从解释沙箱到底是什么开始。
沙箱并不是一个新概念。
早在 AI 智能体出现之前，沙箱就已经存在了。
以前我们还在 Stack Overflow 上找解决方案的时候，
你可能注意过那种代码沙箱环境：用户可以把自己针对某个 Stack Overflow 问题的解决方案上传上去，
然后你就可以在这些沙箱里运行代码，看看是否一切正常。
看看他们的解决方案是否适用于你的问题。另外，你们有些人可能也接触过 Stripe 或 Salesforce 的沙箱，
它们的“沙箱”同样指测试环境：在正式上线之前，你可以先在里面测试各种功能。
而在 AI 智能体的语境下，沙箱指的是一个计算环境，供智能体执行需要隔离的任务。
所以我们可以看到，AI 智能体沙箱和以前的沙箱有一个共同点：隔离。
如果把沙箱宽泛地定义为“隔离的计算环境”，这个定义其实相当笼统。对于沙箱究竟是什么，目前并没有严格精确的定义，原因是相关技术变化得太快了。
所以，当最早的 AI 智能体出现时，嗯，
它们使用沙箱，只是为了运行自己生成的 Python 代码或脚本。
在那之后，
模型变得更加先进，也开始需要访问命令行，所以在那之后，
人们意识到：嘿，
也许可以把整个智能体都放进沙箱，让沙箱成为智能体的运行环境。
呃，
后来，大概是半年多以前，人们发现，如果能同时启动成千上万个这样的沙箱，并在每个沙箱里运行智能体，
就能做很多很厉害的事，尤其是在强化学习领域，比如模型评估、基准测试、后训练和模型微调等。
另外，对于一些没有开放 API 的应用，比如某些操作系统上的企业应用，呃，
于是，能够操作电脑的智能体开始出现了。可以说，它们就像通用型的知识工作者。
它们对算力也有一定要求。
然后，同样的事也在那里发生了。
于是人们发现，嘿，我们也可以大规模运行这些智能体，像在强化学习领域那样，用它们来做评估、基准测试和模型训练等工作。
现在回到 Kubernetes。
正如我之前所说，Kubernetes 非常擅长完成它最初设计要解决的任务。
它于 2014 年发布，主要目标是大规模、可靠地运行容器。
也就是说，容器发生错误或故障时，它能帮助恢复运行，还能让你在不中断服务的情况下更新容器。它非常适合运行长期在线的无状态 Web 服务。
但问题是，智能体的需求恰恰相反。
首先，智能体需要有状态，能够保存工作进度。比如，你暂停了它的工作，两天后还能接着做。
你希望沙箱里的一切都能保留下来。
而且，智能体执行的大多数任务都是短期任务。
所以，智能体通常会按需启动沙箱，在里面完成一些任务，然后将其关闭。
所以可以看到，这两种架构的需求和设计理念截然相反。
这也正是我们在 Daytona 接受的挑战：为智能体重新构建基础设施层。
所以，我们决定把每家沙箱服务商都应该具备的功能划分为三个方面。
第一大支柱是基础设施，涉及性能、吞吐量和并发能力。
第二个是，
我们称之为“基础能力”，主要指与基础设施层紧密相关的功能，比如分叉、创建快照等。
第三个是工具。
所以，既然智能体已经进入沙箱，呃，
作为沙箱服务商，你的目标是为智能体提供工具，让它以最高效的方式完成任务。
另一方面，你还得防止智能体干出泄露密钥之类的蠢事。
这就是用 Daytona 启动一个沙箱所需的步骤。右边则是从零开始用 Kubernetes 搭建沙箱所需的步骤。
所以，是的，
这张幻灯片不展开讲细节，但它引出了一个问题：为什么要这样做？
而且，这不只是关乎开发者体验和使用便利性。
这还关乎性能和成本。我认为，这两点是 AI 智能体领域的首要要求。
比如，对比第三行就能看到沙箱的启动时间。
所以接下来自然会问：相比 Kubernetes，我们做了什么，才能实现这些新功能并满足这些要求？
我这里只列了，呃，
我们有哪些不同的做法，我在这里只简要列了三点。
第一点是本地快照。
在 Daytona 中，每当一个沙箱运行结束并停止时，
它不会被删除，里面的数据也不会被清空。
它仍然保存在运行节点的设备或缓存存储中。
这样，下次恢复沙箱时，
基本上只需要重新启动容器。
呃，
所以我们的主要目标，是避免每次启动都要从 Docker 镜像仓库拉取镜像，从而减少冷启动。
嗯，还有就是，
我们的分配算法也会优先选择已经存有沙箱镜像的节点。
第二点是快照分发。
关于快照分发，简单来说，如果某个用户或公司使用……
某个快照的使用量很大、频率也很高，我们就会把它分发到更多运行节点。
如果有些快照不再使用，我们就会停用它们，并从节点上清除，以节省空间。
第三点是数据库方案。
所以我们不会传输整个镜像。
我们只传输差异数据，也就是增量部分。
这使得即使是冷启动，速度也相当快。
好，回到 Kubernetes。
这就是在 Kubernetes 上启动沙箱或 Pod 所需的流程。
如图所示，Kubernetes 本身的机制决定了：启动一个 Pod 必须依次完成这些步骤。
即使在最理想的情况下，也要一两秒才能启动一个 Pod 或沙箱。
但大多数情况下，启动时间要几十秒。
而且，由于这些步骤必须依次执行，每秒最多只能启动大约 100 个 Pod 或沙箱。
此外，默认密度，也就是每个 Kubernetes 节点上能部署的沙箱数量，大约是 110 个。接下来讲有状态性。
正如我之前提到的，智能体运行时的首要需求是有状态性。
而在 Daytona，一切默认都是有状态的，所有状态都会保留下来。
所以，当你恢复沙箱时，所有内容都已经保存在磁盘上了。
但在 Kubernetes 中，
Kubernetes 是无状态的。
这是什么意思？
这意味着，如果想在 Kubernetes 上实现有状态运行，就必须挂载某种外部存储。
这就是陷阱：一旦挂载外部存储，所有文件系统操作都得走网络，IOPS 就会从 Daytona 上接近原生性能的约 50 万大幅下降。
比如使用 EBS 时，IOPS 会降到大约 5 万到 6 万。
而且，你还得明确指定要保留哪些部分，或者哪些类型的数据。
所以它不会像 Daytona 那样默认保留所有内容。
而一旦引入外部存储、需要保持状态，启动一个 Pod 或沙箱就得花这么长时间。
所以，挂载通常需要大约 19 到 30 秒。
把这个外部存储卷挂载到 Pod 所在的节点上。
如果外部存储挂载出错，必须等 6 分钟才能重新挂载。
因为节点上的这类接口数量有限，
你最多只能挂载 25 到 39 个……
个存储卷到同一个节点上。
我之前提到过，一个节点可以运行 110 个 Pod。
所以可以看到，单个节点上能运行的沙箱数量减少到了原来的三分之一。
而且，每个 Pod 中的每个沙箱只能挂载一个存储卷。
所以，不能把同一个存储卷挂载给多个沙箱使用。
所以，如果你想自己搭建基于 Kubernetes 的有状态沙箱，就会陷入一个相当棘手的局面。
为了证明这些结论，而不只是纸上谈兵，我们还做了一些基准测试。
基准测试包含三个层级的任务。
第零层级的任务基本上就是启动一个沙箱，并在其中运行 sleep 命令。
这样就能测出沙箱的启动耗时。
第二层级的任务是执行一些轻量级的 CPU 运算和文件系统操作。
而第二层级是让智能体实际运行 SVE 测试，以此了解它在生产环境中处理真实任务时的耗时。
这就是三个层级的测试结果。
所以，大家可以看到，
绿色的代表 Daytona。
它位于图表底部，在所有选项中速度最快。
这是一条任务轨迹的测试结果。
试想一下，大多数人会同时运行成千上万条这样的任务轨迹。
这样你就能体会到，当任务数量很大时，这些时间差会累积成多大的优势。
再把它换算成具体数字。
因此，运行相同的工作负载时，Daytona 比其他基于 Kubernetes 的方案节省 36% 的时间。
这个数字相当可观。毕竟时间就是金钱，尤其在人工智能领域，行动速度至关重要。
接下来看看突发性工作负载。
这类工作负载需要大量的……
在特定时间段内需要大量基础设施资源。
但在这段使用时间之外，基础设施就会闲置，得不到利用，你却仍然要为它付费。
而使用沙箱服务商时，你只需按实际用量付费。
也就是说，你可以按需启动沙箱，只需为沙箱实际运行的时间付费。
我们做了个对比：让 1000 个沙箱运行……
呃，176 个小时。
这差不多就是朝九晚五地运行，呃……
连续一个月每天朝九晚五运行。
结果是，运行相同的工作负载，使用 Daytona 的成本比自行搭建 Kubernetes 低约 2.7 倍。
对，没错。
所以，我希望通过前面这些幻灯片，大家已经很清楚：在智能体基础设施层，使用沙箱服务商比使用 Kubernetes 更合适。
无论是开发者体验、使用便捷性，还是成本和时间，都是如此。
对，正如我们常说的，别重复造轮子。
同样，自己从头开发一套身份认证系统也不太明智；不如使用成熟的身份认证平台。
沙箱也是一样：你应该信任这个领域的专家。相信我，自己从头搭建沙箱并没有那么容易。
而且一旦搞砸，后果会很严重。
如果密钥之类的敏感信息泄露，整个产品基本上就完了。
所以，正如我们常说的：沙箱的事，就交给沙箱服务商吧。就这些，谢谢大家。
谢谢。

## English

Next up is a speaker from Dayton.
Mislav.
So uh let's give applause to uh Mislav from Daytona.
Let’s give him a round of applause. Thank you.
Thank you. This is the next speech.
This one, this one is the next.
Okay,
hello everyone.
My name is Mislav, and I'm a developer experienced engineer from Daytona.
And today I'll be talking about why Kubernetes is not a good option for using as agentic infrastructure.
And disclaimer right on the beginning, so this talk will not be about throwing hate about Kubernetes. Kubernetes is great.
We also use them on our side for our control plane.
As I guess most of you in your companies also use it, but I just want to showcase why choosing Kubernetes for agentic infra layer is not a good option.
And yeah, just notify you in advance to not go with this approach and choose the the other one.
And yeah, why Kubernetes?
Because most of the times when you start doing some stuff with AI agents inside your company, you eventually come to the phase where you need isolated environments,
either for running your agent-generated code or your agent needs a shell access, etc.
And then you contact your infra team in the company to set you up some Kubernetes cluster for running pods.
And doing these tests inside of Kubernetes,
and yeah,
that's why we choose Kubernetes for this topic.
So since we at Daytona are a sandbox provider company, I think the best way to start with this is to explain what actually sandbox is.
So sandbox is not a new term.
It existed before AI agents came into the picture.
Back in the days when we were searching for the solution on Stack Overflow,
you probably noticed the code sandbox environments where users could upload their solutions for some Stack Overflow problem,
and you could run these this code inside this sandboxes and check out if everything works.
And if their solution is applicable to yours, also if some of you tackle with, let's say, Stripe or Salesforce sandboxes,
their sandbox as well are referring to testing environments where you test all the stuff before you go to the production.
And in this AI agent terminology, sandbox is defined as a compute environment which your agent uses for tasks that require isolation.
So we can see that a common denominator between AI agent sandboxes and previous sandboxes is the isolation part.
And defining sandbox as like in this broad definition, like an isolated compute environment, is pretty general and there's no, let's say, precise mathematical definition of what sandbox is. And the reason behind that is that things are changing really fast.
So when first AI agents came into the picture, uh,
they use sandboxes for just running their Python-generated code or scripts.
After that,
uh, models became more advanced and they required shell access, uh, so uh, after that,
uh, people figured out, hey,
we can maybe move whole agents inside the sandbox and use sandbox as agent runtime.
Uh,
then since I would say more than a half an year, people figured out that if they can spin up thousands or tens of thousands of these sandboxes with agents inside them concurrently,
they can do pretty cool stuff, especially in the reinforcement learning space, like evals, benchmark, post-training, model fine-tuning, etc.
And then also for applications that don't have APIs exposed like some enterprise apps on some OS, uh,
these computer use agents which are let's say can be considered like general purpose knowledge workers started to emerge.
And they required some compute level requirements.
And then the same stuff happened there.
So then people figure out, hey, we can also run these agents on scale and and again do the same stuff as with RL space.
Now back to the Kubernetes.
As I said previously, Kubernetes is exceptional for the task it was designed to do.
So it was released in 2014 and it's its main objective was to run a containers on scale and run them reliably.
So recovering them from errors and failures, also letting you update running containers without downtime. And it's ideal for running low long running web stateless services.
But the thing is with the agents, the requirements are completely opposite.
So agents need number one statefulness, uh, to preserve their work where you, for example, when you stop agent work and resume it after two days,
you want everything preserved in the sandbox.
And most of the task that agent do are short-lived.
So agents often spin up these sandboxes on demand do some stuff inside it and shut them down.
So yeah, here we see complete completely opposite requirements and definitions between these two architecture types.
And yeah, that's the test that we took at Daytona to basically rebuild the infra layer for agents.
Uh, so we decided to divide features at every sandbox provider should implement into, let's say, three pillars.
First pillar, infrastructure pillar is related to performance, throughput, and concurrency.
Second one,
we call it primitive, is mostly regarding the features that are coupled with the infrastructure layer, like forking, snapshotting, etc.
Third one is the tools.
So since the agent moved inside the sandbox, uh,
your goal as a sandbox provider is to enable tools to the agent so that the agent can do its task in the most optimal way.
And on the other hand, you also need to prevent the agent from doing dumb things such as leaking your secrets, etc.
So this is what it takes you to spin up a sandbox using Daytona. And on the right is what it takes you to spin up the sandbox Kubernetes from ground zero.
So yeah,
based on this slide, we're not going into the details, but the question emerges like, why do you want to do this?
And it's not just about the developer experience and ergonomics.
It's also about the performance and the cost, which is, I would say, number one requirement in this AI agent space.
For example, you can see that by comparing, uh, third row sandbox spin up times.
So natural follow-up question can be, what do we do that we can achieve this kind of new, uh, features and requirements compared to Kubernetes?
I just put here, uh,
three short, uh, topics about what we do differently.
So number one is local snapshotting.
Everything inside Daytona, when a sandbox run and stops,
it isn't deleted or wiped out.
It's still preserved on the runner device or cache storage.
So next time when you resume the sandbox,
it's basically a, uh, just a start of the container.
Uh,
so there's also that's why we the main goal is here to prevent the pooling or cold starts where you need to pull the image from some Docker registry, etc.
Uh, and also yeah,
we are all distribution algorithm prefers the nodes that already have the sandbox image stored.
Number two is snapshot distribution.
So regarding snapshot distribution, short terms is like if some user or company uses,
uh, certain snapshot with on a large scale and pretty often, we will propagate these snapshots to more runners.
And if some snapshots are not used, we'll deactivate them and clear them up from nodes to save space.
Third one is database approach.
So we don't transfer whole images.
We only transfer differences or deltas.
Which enables, you know, even cold starts to be pretty, pretty fast.
So yeah, back to Kubernetes.
This is the flow that takes you that is required for you to spin up a sandbox or a pod on a Kubernetes.
And as you can see here, Kubernetes is because of its nature, it has defined these sequential steps that need to happen in order to spin up or start a pod.
And at best case, you'll get running pod or sandbox in one or two seconds.
But mostly it will be in orders of tens of seconds.
Also because of this sequential steps, your throughput can only be around 100 pods or sandboxes per second.
And default density, so the amount of sandboxes you can place on one Kubernetes node is around 110. Next part, statefulness.
As I mentioned before, so number one agentic runtime requirement is statefulness.
And at Daytona, everything is stateful by default and everything is preserved.
So when you resume the sandbox, everything is already on the disk.
But with Kubernetes,
Kubernetes is stateless.
What does that mean?
That means if you want to achieve statefulness on Kubernetes, you have to mount some kind of an external storage.
And this is the trap because once you do that, then all of your file system operations go over the network and your EOPS, uh, number falls from around 500k on Daytona, which is near native,
to around 50 to 60k when we're talking about EBS, for example.
And, and also you need to explicitly choose what parts or what types do you want to preserve.
So it's not preserve everything is not preserved by default like on Daytona.
And this is what it takes you then to spin up a pod or a sandbox when you have external storage in the picture and statefulness.
So typically it takes around 30 to 19 seconds to mount.
This external volume to the node where pod is running.
When it, uh, when the external storage, uh, mounting goes into error state, you can only remount it again after 6 minutes.
Because of the limited number of these, let's say, sockets on the nodes,
you can only mount 25 to 39, uh,
volumes on a single node.
Previously I mentioned you can have 110.
So you can see that the amount of sandboxes you can have on a single node is fell by three times.
And you can only mount, so you can only mount one volume per sandbox per pod.
So you can't mount, uh, single volume to be used by multiple sandboxes.
So this is pretty, pretty bad state you enter in when you try to tackle up with setting up your own stateful Kubernetes for sandboxes.
And to prove all of this, to not just talk about it, we did some benchmarks.
So the benchmarks consisted of three tiers of task.
Tier zero was essentially running a sleep command and starting a sandbox.
And it surfaces the sandbox spin up time.
Second one was doing some light CPU and file system work.
And tier two one was giving the agent actual SVE test to run on, which essentially surfaces what will your real time in production be like when your agent actually solves some real world task.
And these are the results for all three tiers.
So as you can notice,
Daytona is the green one.
It's on the on the bottom and it was fastest among all of the options.
And this is for one trajectory.
So imagine what most of the people do is run thousands or tens of thousand these trajectories concurrently.
So you can know sense how this can accumulate over, uh, large number.
And, uh, transfer to numbers.
So running the same workload on Daytona versus these other Kubernetes options, uh, takes 36% less time.
And this is like a huge number because yeah, time is money and you need to move fast, especially in this AI, uh, domain.
Now next spiky workloads.
So these are the workloads that require a lot of, you know,
infrastructure for some certain amount of time.
But then outside the outside this time, when infra is used, the infrastructure sits there idle and it's not utilized, but you still pay for them.
While contrary when you use sandbox provider, you just pay for the amount.
So you spin up sandboxes on demand and you just pay for the amount of time the sandbox is up and running.
So compared we did a comparison on 1000 sandboxes running for, uh,
47, uh, 176 hours.
That's like running 9 to 5, uh,
daily for a month.
And the result is that it costs you 2.7 times less to run the same workload on Daytona than on, uh, setting up your own Kubernetes.
And yeah,
so I hope based on all of these previous slides that it's pretty obvious why using sandbox providers is better approach than using Kubernetes for the agentic infra layer.
Both regarding developer experience, ergonomics, and money and, uh, time.
And yeah, as we like to say it, uh, don't reinvent the wheel.
Same as it's not that smart to roll up your own authentication system, say that you will use some well-established authentication platform.
Same as with sandboxes, you should trust people that are experts in this field because believe me, so doing rolling up your own sandbox, uh, isn't that, uh, easy.
And if you mess, you mess up big times.
If some secrets and stuff leak and you can basically kill your whole product.
And yeah, as we like to say it, uh, use sandbox for your sandbox. That's it. Thank you.
Thank you.

## 原文 Original

那下一位就是来自 Dayton
a 的 Mislav。
So uh let's give applause to uh Mislav from Daytona.
啊，掌声欢迎，谢谢。
Thank you. This is the next speech.
This one, this one is the next.
Okay,
hello everyone.
My name is Mislav, and I'm a developer experienced engineer from Daytona.
And today I'll be talking about why Kubernetes is not a good option for using as agentic infrastructure.
And disclaimer right on the beginning, so this talk will not be about throwing hate about Kubernetes. Kubernetes is great.
We also use them on our side for our control plane.
As I guess most of you in your companies also use it, but I just want to showcase why choosing Kubernetes for agentic infra layer is not a good option.
And yeah, just notify you in advance to not go with this approach and choose the the other one.
And yeah, why Kubernetes?
Because most of the times when you start doing some stuff with AI agents inside your company, you eventually come to the phase where you need isolated environments,
either for running your agent-generated code or your agent needs a shell access, etc.
And then you contact your infra team in the company to set you up some Kubernetes cluster for running pods.
And doing these tests inside of Kubernetes,
and yeah,
that's why we choose Kubernetes for this topic.
So since we at Daytona are a sandbox provider company, I think the best way to start with this is to explain what actually sandbox is.
So sandbox is not a new term.
It existed before AI agents came into the picture.
Back in the days when we were searching for the solution on Stack Overflow,
you probably noticed the code sandbox environments where users could upload their solutions for some Stack Overflow problem,
and you could run these this code inside this sandboxes and check out if everything works.
And if their solution is applicable to yours, also if some of you tackle with, let's say, Stripe or Salesforce sandboxes,
their sandbox as well are referring to testing environments where you test all the stuff before you go to the production.
And in this AI agent terminology, sandbox is defined as a compute environment which your agent uses for tasks that require isolation.
So we can see that a common denominator between AI agent sandboxes and previous sandboxes is the isolation part.
And defining sandbox as like in this broad definition, like an isolated compute environment, is pretty general and there's no, let's say, precise mathematical definition of what sandbox is. And the reason behind that is that things are changing really fast.
So when first AI agents came into the picture, uh,
they use sandboxes for just running their Python-generated code or scripts.
After that,
uh, models became more advanced and they required shell access, uh, so uh, after that,
uh, people figured out, hey,
we can maybe move whole agents inside the sandbox and use sandbox as agent runtime.
Uh,
then since I would say more than a half an year, people figured out that if they can spin up thousands or tens of thousands of these sandboxes with agents inside them concurrently,
they can do pretty cool stuff, especially in the reinforcement learning space, like evals, benchmark, post-training, model fine-tuning, etc.
And then also for applications that don't have APIs exposed like some enterprise apps on some OS, uh,
these computer use agents which are let's say can be considered like general purpose knowledge workers started to emerge.
And they required some compute level requirements.
And then the same stuff happened there.
So then people figure out, hey, we can also run these agents on scale and and again do the same stuff as with RL space.
Now back to the Kubernetes.
As I said previously, Kubernetes is exceptional for the task it was designed to do.
So it was released in 2014 and it's its main objective was to run a containers on scale and run them reliably.
So recovering them from errors and failures, also letting you update running containers without downtime. And it's ideal for running low long running web stateless services.
But the thing is with the agents, the requirements are completely opposite.
So agents need number one statefulness, uh, to preserve their work where you, for example, when you stop agent work and resume it after two days,
you want everything preserved in the sandbox.
And most of the task that agent do are short-lived.
So agents often spin up these sandboxes on demand do some stuff inside it and shut them down.
So yeah, here we see complete completely opposite requirements and definitions between these two architecture types.
And yeah, that's the test that we took at Daytona to basically rebuild the infra layer for agents.
Uh, so we decided to divide features at every sandbox provider should implement into, let's say, three pillars.
First pillar, infrastructure pillar is related to performance, throughput, and concurrency.
Second one,
we call it primitive, is mostly regarding the features that are coupled with the infrastructure layer, like forking, snapshotting, etc.
Third one is the tools.
So since the agent moved inside the sandbox, uh,
your goal as a sandbox provider is to enable tools to the agent so that the agent can do its task in the most optimal way.
And on the other hand, you also need to prevent the agent from doing dumb things such as leaking your secrets, etc.
So this is what it takes you to spin up a sandbox using Daytona. And on the right is what it takes you to spin up the sandbox Kubernetes from ground zero.
So yeah,
based on this slide, we're not going into the details, but the question emerges like, why do you want to do this?
And it's not just about the developer experience and ergonomics.
It's also about the performance and the cost, which is, I would say, number one requirement in this AI agent space.
For example, you can see that by comparing, uh, third row sandbox spin up times.
So natural follow-up question can be, what do we do that we can achieve this kind of new, uh, features and requirements compared to Kubernetes?
I just put here, uh,
three short, uh, topics about what we do differently.
So number one is local snapshotting.
Everything inside Daytona, when a sandbox run and stops,
it isn't deleted or wiped out.
It's still preserved on the runner device or cache storage.
So next time when you resume the sandbox,
it's basically a, uh, just a start of the container.
Uh,
so there's also that's why we the main goal is here to prevent the pooling or cold starts where you need to pull the image from some Docker registry, etc.
Uh, and also yeah,
we are all distribution algorithm prefers the nodes that already have the sandbox image stored.
Number two is snapshot distribution.
So regarding snapshot distribution, short terms is like if some user or company uses,
uh, certain snapshot with on a large scale and pretty often, we will propagate these snapshots to more runners.
And if some snapshots are not used, we'll deactivate them and clear them up from nodes to save space.
Third one is database approach.
So we don't transfer whole images.
We only transfer differences or deltas.
Which enables, you know, even cold starts to be pretty, pretty fast.
So yeah, back to Kubernetes.
This is the flow that takes you that is required for you to spin up a sandbox or a pod on a Kubernetes.
And as you can see here, Kubernetes is because of its nature, it has defined these sequential steps that need to happen in order to spin up or start a pod.
And at best case, you'll get running pod or sandbox in one or two seconds.
But mostly it will be in orders of tens of seconds.
Also because of this sequential steps, your throughput can only be around 100 pods or sandboxes per second.
And default density, so the amount of sandboxes you can place on one Kubernetes node is around 110. Next part, statefulness.
As I mentioned before, so number one agentic runtime requirement is statefulness.
And at Daytona, everything is stateful by default and everything is preserved.
So when you resume the sandbox, everything is already on the disk.
But with Kubernetes,
Kubernetes is stateless.
What does that mean?
That means if you want to achieve statefulness on Kubernetes, you have to mount some kind of an external storage.
And this is the trap because once you do that, then all of your file system operations go over the network and your EOPS, uh, number falls from around 500k on Daytona, which is near native,
to around 50 to 60k when we're talking about EBS, for example.
And, and also you need to explicitly choose what parts or what types do you want to preserve.
So it's not preserve everything is not preserved by default like on Daytona.
And this is what it takes you then to spin up a pod or a sandbox when you have external storage in the picture and statefulness.
So typically it takes around 30 to 19 seconds to mount.
This external volume to the node where pod is running.
When it, uh, when the external storage, uh, mounting goes into error state, you can only remount it again after 6 minutes.
Because of the limited number of these, let's say, sockets on the nodes,
you can only mount 25 to 39, uh,
volumes on a single node.
Previously I mentioned you can have 110.
So you can see that the amount of sandboxes you can have on a single node is fell by three times.
And you can only mount, so you can only mount one volume per sandbox per pod.
So you can't mount, uh, single volume to be used by multiple sandboxes.
So this is pretty, pretty bad state you enter in when you try to tackle up with setting up your own stateful Kubernetes for sandboxes.
And to prove all of this, to not just talk about it, we did some benchmarks.
So the benchmarks consisted of three tiers of task.
Tier zero was essentially running a sleep command and starting a sandbox.
And it surfaces the sandbox spin up time.
Second one was doing some light CPU and file system work.
And tier two one was giving the agent actual SVE test to run on, which essentially surfaces what will your real time in production be like when your agent actually solves some real world task.
And these are the results for all three tiers.
So as you can notice,
Daytona is the green one.
It's on the on the bottom and it was fastest among all of the options.
And this is for one trajectory.
So imagine what most of the people do is run thousands or tens of thousand these trajectories concurrently.
So you can know sense how this can accumulate over, uh, large number.
And, uh, transfer to numbers.
So running the same workload on Daytona versus these other Kubernetes options, uh, takes 36% less time.
And this is like a huge number because yeah, time is money and you need to move fast, especially in this AI, uh, domain.
Now next spiky workloads.
So these are the workloads that require a lot of, you know,
infrastructure for some certain amount of time.
But then outside the outside this time, when infra is used, the infrastructure sits there idle and it's not utilized, but you still pay for them.
While contrary when you use sandbox provider, you just pay for the amount.
So you spin up sandboxes on demand and you just pay for the amount of time the sandbox is up and running.
So compared we did a comparison on 1000 sandboxes running for, uh,
47, uh, 176 hours.
That's like running 9 to 5, uh,
daily for a month.
And the result is that it costs you 2.7 times less to run the same workload on Daytona than on, uh, setting up your own Kubernetes.
And yeah,
so I hope based on all of these previous slides that it's pretty obvious why using sandbox providers is better approach than using Kubernetes for the agentic infra layer.
Both regarding developer experience, ergonomics, and money and, uh, time.
And yeah, as we like to say it, uh, don't reinvent the wheel.
Same as it's not that smart to roll up your own authentication system, say that you will use some well-established authentication platform.
Same as with sandboxes, you should trust people that are experts in this field because believe me, so doing rolling up your own sandbox, uh, isn't that, uh, easy.
And if you mess, you mess up big times.
If some secrets and stuff leak and you can basically kill your whole product.
And yeah, as we like to say it, uh, use sandbox for your sandbox. That's it. Thank you.
Thank you.
