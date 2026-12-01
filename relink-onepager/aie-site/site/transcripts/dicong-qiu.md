# Real2Real：具身智能机器人最优化行为生成的量子计算新范式
# Real2Real: A Quantum Embodied AI Paradigm for Optimal Behaviors Generation

讲者 Speaker：Dicong "David" Qiu
时间 Time：2026-11-06 15:31–15:50（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

好，接下来有请 David Cho 为我们分享。
他来自 Quant Sparkle AI，将分享一种源自量子计算的有趣方法，帮助机器人在现实世界中做出更好的决策。
让我们欢迎 David。
好的，谢谢。
好了，想必大家刚才都休息得不错。
首先，非常感谢大家。
大家下午好。
我们是 Quant Sparkle，我是来自 Quant Sparkle 的 David。
我是这家公司的首席技术官。
我们目前正在做的事情，是一个相当有意思的课题。
我们正尝试利用量子计算解决物理人工智能领域的问题。更具体地说，我们希望借助量子计算，更好地训练物理人工智能模型。
这是我们的团队。
接下来，我们简单介绍一下自己。
Cynthia 也在台下。
她是我们的首席执行官。
我本人是首席技术官，这是我第二次创业。
我在卡内基梅隆大学读硕士，之后在香港科技大学读博士。
我之前也曾与美国国家航空航天局，也就是 NASA，合作过。
现在，我投身于量子计算这个非常有意思的领域，然后……
以及物理人工智能领域。
我们还有一位，嗯……
量子计算专家高琦。
来担任我们的……
为我们提供量子计算方面的技术支持。
所以，为了……
要迈向通用人工智能，我们需要同时改变三个不同的变量。
第一个是算法或模型。
第二个是数据，第三个是计算方式。
我想向大家介绍一下实体人工智能目前面临的问题和挑战。
从数据层面来看，我们知道，尤其是由真人和实体机器人采集的数据……
这些数据的获取成本很高。
其次，这些数据还存在大量偏差和噪声。
我们也可以通过仿真来积累这类数据。
但我们都知道，仿真与现实之间存在差距。
这里值得一提的是，仿真与现实之间的差距，其背后的数学原理是什么。
它本质上是……
仿真环境和现实物理世界的状态转移分布是不同的。
这一点非常重要，因为后面我们还会用到。
从训练的角度来看，我们都希望有更好、更高效的训练方法，尤其是现在我们正进入……
RSI 这个新概念。
更重要的是，我们要选出下一个最值得执行的样本，以最大化学习效率、提升模型能力。这一点非常重要，因为……
这在很大程度上影响着我们的训练效率和模型质量。
而且通常……
嗯，现实物理世界中的问题很复杂，尤其是……
尤其是考虑到空间和时间上的依赖关系。
这个问题会变得更加非线性，学习起来也更困难。
而且通常是……
嗯，多模态问题。
所以，我们希望提出一种方法，一次性解决所有这些问题。
我们的方法是利用量子计算重塑这类物理人工智能模型，乃至各种生成式模型的潜在空间。
我们注意到一个非常有意思的现象：采用我们的方法之后，嗯……
训练完这些模型后，我们发现，它们在模式识别方面的表现远优于用传统 GPU 或 CPU 训练的模型。
也就是说，在模型条件相同、使用相同数据集的情况下，对吧？
训练完成后，嗯……
训练到一定程度、达到一定的成功率之后，就很难再继续训练，让它有明显提升。
但我们的方法能突破这一瓶颈，因为我们的量子技术可以实现一种叫作“全局最优优化”的方法。
我们还想介绍一下我们的 QSI 方法，看看如何利用这项量子技术，在……之间形成闭环。
也就是从数据采集、选择下一个要执行的采样，到更新模型，形成一个完整的闭环。
所以，我想先展示一些数据和统计结果。
作为基线，我们采用的基本上是目前最先进的模型，比如最新版的 OpenPi 模型。
我们以这个模型为基线，在一个公开基准数据集上进行训练。
它的平均成功率达到了93.7%。
即使在训练了大约八万轮之后继续训练，性能也没有明显提升。
但是，使用我们的……
通过量子重塑潜在空间，我们得到的这个模型本质上是一个量子—经典混合模型。
在我们完成训练之后，嗯……
而我们的模型只训练了约1.2万轮，成功率就达到了98%。
而且，与基线模型相比，我们基本上只训练并微调了这个模型的潜在空间。
我们进行全参数微调。
所以，成本效益要高得多，因为我们算是……
也就是说，我们使用的 GPU 资源更少。
有意思的是，我们还发现，在压缩程度更高的任务中，我们的模型表现也好得多。
嗯，在我们数据集中压缩程度最高的任务上，它的成功率比基线模型高了约25%。
然后，我们还在 RoboTrain 上做了另一项测试。其实，我们也在真实机器人上测试过模型，不过目前……
这些结果目前还不能公开，因为我们准备向学术会议投稿。希望很快也能向公众发布。
所以，在 RoboTrain 基准测试中，我们也进行了测试；此外，我们还在 RoboCasa 上进行测试。
基准测试。
所以，嗯，如果是这个问题，或者说这项测试……
嗯，难度大幅增加的话……
成功率，嗯……
成功率方面的优势扩大到了约33%，效果明显更好。那么，我们是怎么做到的呢？
嗯，
这就像是，嗯……
我们的机制。
我们称之为“实景到实景”的能量建模，然后，嗯……
通过量子采样，以一定概率找到全局最优解。
在此之前，我想先介绍一下我们的方法。
我想先介绍一下传统生成模型是如何工作的。
通常，我们会先输入多模态数据，再将其编码到潜在空间中。
经过多层处理，比如通过 Transformer，
嗯，我们可以把输入潜在空间中的表示转换到输出潜在空间，再将其映射为输出的潜在表示。
然后通常会进行采样，再将得到的向量解码，生成最终输出。
但这种范式有什么问题呢？
我们可以想象一下，如果它服从高斯分布，大家都知道那是什么，对吧？
那么，如果一个机器人想走出这个房间，
而且房间里有好几扇门，
如果我们用高斯模型来拟合数据，比如数据中既有机器人从左边的门出去，也有从右边的门出去的情况，那训练这个机器人时，
用这些数据拟合一个高斯分布，
结果概率最高的位置，反而是两扇门之间的墙，而不是任何一扇门。
这就是问题所在。
这就是我们所说的……
也就是对多模态分布的表征不完整，
以及模态抑制问题。
当然，也有办法改进，或者说缓解这个问题。
所以我们会用……
多个高斯分布，
或者用高斯混合模型来解决这个问题。
不过，结果中仍然会有很多伪影，因为我们还得决定要输出多少个高斯分布。
这个数量需要我们事先确定。
有没有一种方法，或者一种分布，能够拟合任意复杂的多模态分布？
答案是肯定的。
所以，这就像是……
我们使用的分布。
呃，它是一种玻尔兹曼能量景观分布。
所以我们甚至可以……
从数学上，我们甚至可以证明：在极限情况下，如果从现实世界中采集足够多的数据，这种分布就能收敛到我们的……
……拟合真实物理世界中的分布。
因此，借助这种分布，
嗯，这种能量分布的定义是，它的峰值或者……
这样我们就把问题简化了。
可能有 2 的 1000 次方种可能性，基本上没有任何 GPU、CPU 或其他经典计算设备能在 1 到 3 毫秒内算出答案。所以，这个问题就变得难以破解了。
而且它改进了很多方面，对吧？
所以也面临着很多挑战。
首先，
我们的玻尔兹曼能量景观可以与真实物理世界中的分布相对应。
呃，通过我们从现实世界中采集的样本。
在最理想的情况下，这种分布基本上可以与现实世界的分布完全一致。
我们利用量子采样来解决经典计算设备难以破解的问题。
而且，
至于多模态问题，正如我刚才介绍的，玻尔兹曼能量景观能够以概率方式刻画各种多模态分布，对吧？
因此，我们能够捕捉实际问题中的许多不同模式，并在此方法的基础上进一步提出量子 RSI，也就是量子自我改进过程。
因为，
我们只需要少量真实数据或样本，比如几十个，就能启动我们的……
呃，递归过程，并以此确定初始的能量景观。
之后，我们可以利用量子采样，从这个初始能量景观中采样出全局最优解。
然后，我们会让真实机器人执行采样得到的结果，
并重复这个过程。
有意思的是，获得新样本后，这个能量景观会如何更新。
因为，呃，正如我刚才提到的，
在极端情况下，如果我们的……
呃，如果我们收集更多真实机器人的执行样本，那么我们的能量景观最终就会收敛到……的分布。
真实物理世界的分布。
所以，如果此时我们又得到了一个新的最优样本，那么，假如它确实是真实的全局最优解，
呃，这个过程就会停止。
但如果不是，
下一个……
呃，下一个，比如说，局部的……
呃，能量景观更新后，就会立刻出现下一个全局最小值。
所以，从数学上我们可以证明，我们正逐步逼近真实物理世界分布中的全局最优解。
所以，这是一个非常高效的过程。
而且，这一过程可以融入机器人和物理人工智能模型的整个改进流程。
而且，实际上，
呃，这些方法和实验不仅在仿真环境中的公开基准测试上得到了验证，我们还拥有许多顶尖的物理人工智能领域客户。
他们已经在用我们的方法，结合自己的真实机器人数据，在实际机器人上进行测试。
就在一周前，我们收到了一位客户传来的特大好消息。
比如，在五次实际测试中，我们的模型都表现出了……
而且，效果明显优于他们原来的基线模型。
还有一点我想提的是，玻尔兹曼能量景观在某种程度上受量子计算机规模，也就是我们拥有的量子比特数量的限制。
但目前，我们使用的是一台拥有……的量子计算机。
一千个，呃，
相干量子比特。
所以，潜在空间的规模已经足够大了。
我们还对潜在空间做了一些定量实验。虽然这个潜在空间只有一千个比特——准确说，是一千个量子比特。
它能够同时学习双臂机器人执行的 40 种高难度任务，
所以，这可以说是……
呃，这和我们对经典计算的理解不太一样。
因为，一千比特大概也就相当于……
100 字节，对吧？
我们很难想象，仅仅 100 字节就能让机器人同时掌握 40 项高难度任务。
不过，在我们的实验中，
而我们的方法已经成功证明，它具备这样的能力。
而这仅仅是一个……
呃，这是对我们方法的一个简要展示。
还有很多很多技术细节，我现在没有在这里展开。
因为这些内容数学性很强，也相当复杂，所以我没有在这里向公众展开介绍。
但如果你对我们正在做的事情和我们的研究感兴趣，我们非常欢迎你……
欢迎随时来和我交流。如果你对我们的研究感兴趣，想当面聊聊，我会在台下，随时欢迎你过来。非常感谢大家的聆听。
谢谢。

## English

Okay, for the next sharing, we're going to invite David Cho.
From Quant Sparkle AI to share a very interesting method that from quantum computing that could teach how, um, robotics to make real-world decisions better.
Please welcome David.
Okay, thank you.
All right, um, I guess everybody has already had a very nice break.
And first of all, thank you very much,
and good afternoon, everyone.
We are Quant Sparkle, and, uh, I am David from Quant Sparkle.
I'm the CTO of this company.
So what we are doing right now, uh, is quite an interesting topic.
We are trying to leverage quantum computing to solve physical AI problems, more specifically, we are leveraging quantum computing in order to better train physical AI models so this.
Is, uh, our team,
and we do a very brief introduction of ourselves.
Uh, Cynthia also, uh, under, under the stage,
and she's our CEO.
Um, me, myself, uh, I am the CTO, and this is the second one.
So, um, I have been, like, uh, uh, doing my master's in Carnegie Mellon University and also my PhD in Hong Kong University of Science and Technology.
Um, I have been also working with NASA as well before.
So right now I go to this very interesting field to do quantum computing, and, uh,
across, uh, physical AI.
We also have a, um,
quantum expert, uh, Qi Gao,
uh, to be our, uh,
uh, uh, to serve our, uh, um, technology in, uh, quantum computing.
So in order to.
Go into the AGI area, there are three different variables we are going to change simultaneously.
The first one, uh, is algorithm or models.
The second one is data, and the third one is how we do the computation.
I would like to present to you what are the problems and challenges right now in physical AI.
From the data side, we, we know the data is especially data collected by, uh, real person, real robots.
Those data are expensive.
And secondly, um, those data, they have, uh, a lot of bias as well as noise.
We can also use simulation to accumulate such kind of data.
However, we all know that there are seem to real gaps.
And it is, uh, it is useful to, like, mention what is the mathematical principle of seem to real gap.
It's basically the,
uh, state transition distribution between the simulator world and our real physical world, uh, are different.
So this is very important to know because we would use this, uh, later on.
And from the training side, we all hope to have a much better and more efficient way to train, especially right now we go into the, uh,
RSI, this new concept.
Rather, we can pick the next great sample to execute in order to maximize the learning rate and maximize the capability of our model is very important because that, uh,
very much like affects our efficiency and also the quality of our model.
And usually,
uh, in the physical world, the problems are complex, especially,
uh, considering the spatial, temporal dependencies.
This problem becomes much more, uh, learning, non-linear,
and it is usually like,
uh, multimodal problems.
So we would like to present a way to solve all these problems all at once.
And with our methods, what we do is that we use quantum computing to reshape the latent space of this kind of like physical AI models, and even all kinds of generative models.
So one very interesting thing we notice is that using our leveraging our methods afterwards, um,
after we train these models, we observe a much better performance above the patterns of the model trained by traditional GPUs or CPUs.
That is like when the model in the same condition, the same data set, right,
after it is trained, um,
to some, uh, to some pattern, some success rate, and afterwards, uh, you are not able to train it further to make it much better.
But using our method is able to do that because our quantum technology is able to leverage, uh, one thing we call the, uh, globally, um, globally optimal optimization.
And we also present, uh, would like to present our QSI methods to leverage such a quantum technology, uh, to close the loop between, uh,
how we collect the data and how we choose the next sample to execute and how we update our model.
So I would like to first present some of the data and some of the statistics.
With the baseline, this is basically the latest SOTA models, for example, like, um, the OpenPi models, the latest OpenPi models.
With this baseline, we train on an open benchmark.
It reached, uh, 93.7 average success rate.
And even if we train it further after, like, uh, 80,000 apple, uh, epochs, it didn't, uh, get much better.
However, with our, uh,
quantum reshape, latent space, and with this model, it is basically a quantum classical hybrid model.
After we train it, um,
with our model, only after, uh, 12,000 epochs, it reached, like, 98%.
And we only kind of, like, uh, train, uh, and fine-tune the latent space of this model, uh, compared to our baseline.
We do a, a full parameter fine-tuning.
So the cost efficiency is much better because we kind of,
like, leverage less GPU.
And interestingly, we also observe in more compressed tasks, our model, uh, do much better,
um, and it kind of, like, reached, like, 25% of, uh, uh, success rate over the, our baseline in the most com, uh, compressed task in our liberal data sets.
And, and then we do, uh, another test in the, um, robo-train, actually we have tested our models in real robots as well, uh, but right now, uh,
those results are yet to release because we are going to submit our paper to some of the conference, and I hope very soon, uh, those results will, will be released to the public as, as well.
So, uh, in the robo-train, uh, benchmark, and we also test that, uh, we are also testing it in the, um, uh, uh, robo-ca, robo-casa,
uh, uh, benchmark.
So, um, if the problem or the test,
uh, gets much harder, um,
the success rate, uh,
the, the advantage of the success rate, success rate go to, like, uh, 33, uh, percent, and it's much better. So how do we do it?
Um,
this is like, uh, uh,
our mechanism.
We call it real to real, uh, energy modeling, and, um,
quantum sampling for probabilistically global optimality.
Before, I would like to introduce our method.
I would like to, uh, let you know how, uh, traditional generative model works.
So usually, we would have the multimodal input, and then we would have them encoded into the latent space.
After several layers, for example, like the transformer,
um, we can transform the input latent space into the output latent space and map that into the, uh, the output, uh, the latent representation.
Uh, and we would usually, uh, do sampling after that, and we would decode the, uh, vectors, uh, spit out.
And, but what's the problem with this paradigm?
So, uh, we can imagine if it is like a Gaussian distribution, we all know what it is, right?
So if a robot wants to get out of this, uh, this room,
and there are multiple doors,
and if we use a Gaussian model to fit the data, for example, we have the data, uh, for a robot going out of the left door and the right door, and if we train the robot, um,
to fit a Gaussian distribution with this data,
the highest probability shows that the robot would need to go into the, uh, wall between the two doors instead of going to into either one.
So that's the problem.
It is what we call, um,
the, uh, incomplete, uh, multimodality represent,
representation as well as the mode suppression problem.
Uh, of course, there are ways to improve it or, um, kind of like, uh, uh, alleviate this problem.
So we would use,
uh, multi, uh, Gaussian,
uh, or mixture of Gaussian to solve this problem.
However, uh, it is still, there are lots of artifacts in it because, like, how many Gaussians, uh, we are going to spit out.
This is a number we need to predefine beforehand.
Is there a way or a distribution allows us to fit into any kind of, um, complex multimodal distribution?
Uh, and the answer is yes.
So this is like,
uh, the distribution we use.
Uh, it is a, uh, Boltzmann energy landscape distribution.
So we can even, uh,
mathematically, uh, kind of prove like in the extreme case, if we, uh, sample a lot of, like, data from the real world, and this distribution can converge to our,
uh, to the distribution of our real physical world.
So by leveraging this distribution,
um, and the definition of this energy distribution is that the peak or the
So we reduce the problem.
Maybe it is 2 to the power of 1,000, and basically no GPU or CPU or any kind of classical computational device can figure out the answer into 1 to 3 milliseconds. So this problem becomes chatable.
And it pro- improves a lot of things, right?
And so a lot of challenges.
First,
our, um, Boltzmann energy landscape is able to, uh, be anchored into, uh, to the distribution of our real physical world.
Uh, by the sample we collected from our real world.
And in the extreme extreme case, this distribution, uh, can be basically the same as our real world distribution.
And we leverage quantum sampling to solve the unchatable problem.
And also.
For the multimodality problem, uh, because I already, uh, presented the Boltzmann energy landscape, it's able to capture any kinds of multimodal distribution, uh, like kind of like, uh, probabilistically, right?
So, uh, we can capture a lot of different modes in real problems, and we do further present a quantum RSI or quantum self, um, improvement process with this method.
Because,
uh, we can use only a few, for example, like, uh, several tens of real data or real samples to star our,
uh, recursive process, and it anchors an initial energy landscape.
And afterwards, we can use our quantum sampling to sample the globally optimal or the global optimum from this, uh, initial landscape.
The, the results of the sampling process is then executed with a real robot,
and we repeat this process.
The interesting thing happens in how the landscape is updated after it has a new sample.
Because, uh, as I mentioned just now,
in the extreme case, if our,
uh, if we collect much more, uh, real robot execution samples, and then the, our, uh, energy landscape would finally converge to the distribution just, uh,
of our real physical world.
So if we have another new optimal sample at this moment, what it would do is that if it is already the ground true global optimum,
uh, the process would stop.
However, if it is not,
a next,
uh, a next, like, local,
uh, a next global, uh, minimum of the landscape would appear immediately after the landscape is updated.
So we kind of have a mathematical proof to get closer to our, uh, global optimum in the, in our physical distribution.
So this is a very efficient process.
And this process can be put into the entire improvement process of the, uh, robot and our physical AI models.
And actually,
uh, all these things and all our experiments have not only been done in open benchmark in the simulation, but also we have a lot of, like, top-tier physical AI customers.
They are already leveraging and using our method to test on their own real robot data, and their real robots.
And, uh, just a week ago, we received a very great news from one of our customers.
Like, across 5 of the real tests, our model has, uh, presented, uh,
and demonstrated, like, much better results than the, uh, uh, than the baseline they had.
And one thing I would like to mention is that the Boltzmann energy landscape, it's kind of like constrained by the size of the quantum computer or, or the, or the qubits we have.
But right now, uh, we are using a quantum computer that has, uh,
1,000, uh,
coherent qubits.
So the size is, uh, the size of the, uh, latent space is large enough.
And we also did some of the, uh, quantitative experiments on our latent space, and only a latent space with 1,000 bits, but that is qubits, right?
It is able to simultaneously capture 40, uh, difficult, uh, kind of tasks of, like, dual-arm robots,
so it is kind of,
uh, different from what we can imagine in classical computation.
Because, like, uh, 100, uh, 1,000 bits is about just, like,
100 bytes, right?
Uh, we cannot imagine, like, just a 100 bytes can capture, uh, 4, 40 difficult tasks simultaneously for robots.
However, uh, in our experiments, uh,
our method has been successfully demonstrated its capability to do so.
And this is just a,
uh, very quick illustration of our method.
There are much, much more technical details I didn't present here at this moment,
uh, for the public because it is quite, uh, mathematical and quite complicated.
But if you are ever interested in what we are doing and our work, we are more than happy to have you,
uh, connect with me and also, um, if you are interested in our work and want to connect with me, uh, personally, I would be under the stage and just come over at any time. And thank you very much for your attention.
Thank you.

## 原文 Original

Okay, for the next sharing, we're going to invite David Cho.
From Quant Sparkle AI to share a very interesting method that from quantum computing that could teach how, um, robotics to make real-world decisions better.
Please welcome David.
Okay, thank you.
All right, um, I guess everybody has already had a very nice break.
And first of all, thank you very much,
and good afternoon, everyone.
We are Quant Sparkle, and, uh, I am David from Quant Sparkle.
I'm the CTO of this company.
So what we are doing right now, uh, is quite an interesting topic.
We are trying to leverage quantum computing to solve physical AI problems, more specifically, we are leveraging quantum computing in order to better train physical AI models so this.
Is, uh, our team,
and we do a very brief introduction of ourselves.
Uh, Cynthia also, uh, under, under the stage,
and she's our CEO.
Um, me, myself, uh, I am the CTO, and this is the second one.
So, um, I have been, like, uh, uh, doing my master's in Carnegie Mellon University and also my PhD in Hong Kong University of Science and Technology.
Um, I have been also working with NASA as well before.
So right now I go to this very interesting field to do quantum computing, and, uh,
across, uh, physical AI.
We also have a, um,
quantum expert, uh, Qi Gao,
uh, to be our, uh,
uh, uh, to serve our, uh, um, technology in, uh, quantum computing.
So in order to.
Go into the AGI area, there are three different variables we are going to change simultaneously.
The first one, uh, is algorithm or models.
The second one is data, and the third one is how we do the computation.
I would like to present to you what are the problems and challenges right now in physical AI.
From the data side, we, we know the data is especially data collected by, uh, real person, real robots.
Those data are expensive.
And secondly, um, those data, they have, uh, a lot of bias as well as noise.
We can also use simulation to accumulate such kind of data.
However, we all know that there are seem to real gaps.
And it is, uh, it is useful to, like, mention what is the mathematical principle of seem to real gap.
It's basically the,
uh, state transition distribution between the simulator world and our real physical world, uh, are different.
So this is very important to know because we would use this, uh, later on.
And from the training side, we all hope to have a much better and more efficient way to train, especially right now we go into the, uh,
RSI, this new concept.
Rather, we can pick the next great sample to execute in order to maximize the learning rate and maximize the capability of our model is very important because that, uh,
very much like affects our efficiency and also the quality of our model.
And usually,
uh, in the physical world, the problems are complex, especially,
uh, considering the spatial, temporal dependencies.
This problem becomes much more, uh, learning, non-linear,
and it is usually like,
uh, multimodal problems.
So we would like to present a way to solve all these problems all at once.
And with our methods, what we do is that we use quantum computing to reshape the latent space of this kind of like physical AI models, and even all kinds of generative models.
So one very interesting thing we notice is that using our leveraging our methods afterwards, um,
after we train these models, we observe a much better performance above the patterns of the model trained by traditional GPUs or CPUs.
That is like when the model in the same condition, the same data set, right,
after it is trained, um,
to some, uh, to some pattern, some success rate, and afterwards, uh, you are not able to train it further to make it much better.
But using our method is able to do that because our quantum technology is able to leverage, uh, one thing we call the, uh, globally, um, globally optimal optimization.
And we also present, uh, would like to present our QSI methods to leverage such a quantum technology, uh, to close the loop between, uh,
how we collect the data and how we choose the next sample to execute and how we update our model.
So I would like to first present some of the data and some of the statistics.
With the baseline, this is basically the latest SOTA models, for example, like, um, the OpenPi models, the latest OpenPi models.
With this baseline, we train on an open benchmark.
It reached, uh, 93.7 average success rate.
And even if we train it further after, like, uh, 80,000 apple, uh, epochs, it didn't, uh, get much better.
However, with our, uh,
quantum reshape, latent space, and with this model, it is basically a quantum classical hybrid model.
After we train it, um,
with our model, only after, uh, 12,000 epochs, it reached, like, 98%.
And we only kind of, like, uh, train, uh, and fine-tune the latent space of this model, uh, compared to our baseline.
We do a, a full parameter fine-tuning.
So the cost efficiency is much better because we kind of,
like, leverage less GPU.
And interestingly, we also observe in more compressed tasks, our model, uh, do much better,
um, and it kind of, like, reached, like, 25% of, uh, uh, success rate over the, our baseline in the most com, uh, compressed task in our liberal data sets.
And, and then we do, uh, another test in the, um, robo-train, actually we have tested our models in real robots as well, uh, but right now, uh,
those results are yet to release because we are going to submit our paper to some of the conference, and I hope very soon, uh, those results will, will be released to the public as, as well.
So, uh, in the robo-train, uh, benchmark, and we also test that, uh, we are also testing it in the, um, uh, uh, robo-ca, robo-casa,
uh, uh, benchmark.
So, um, if the problem or the test,
uh, gets much harder, um,
the success rate, uh,
the, the advantage of the success rate, success rate go to, like, uh, 33, uh, percent, and it's much better. So how do we do it?
Um,
this is like, uh, uh,
our mechanism.
We call it real to real, uh, energy modeling, and, um,
quantum sampling for probabilistically global optimality.
Before, I would like to introduce our method.
I would like to, uh, let you know how, uh, traditional generative model works.
So usually, we would have the multimodal input, and then we would have them encoded into the latent space.
After several layers, for example, like the transformer,
um, we can transform the input latent space into the output latent space and map that into the, uh, the output, uh, the latent representation.
Uh, and we would usually, uh, do sampling after that, and we would decode the, uh, vectors, uh, spit out.
And, but what's the problem with this paradigm?
So, uh, we can imagine if it is like a Gaussian distribution, we all know what it is, right?
So if a robot wants to get out of this, uh, this room,
and there are multiple doors,
and if we use a Gaussian model to fit the data, for example, we have the data, uh, for a robot going out of the left door and the right door, and if we train the robot, um,
to fit a Gaussian distribution with this data,
the highest probability shows that the robot would need to go into the, uh, wall between the two doors instead of going to into either one.
So that's the problem.
It is what we call, um,
the, uh, incomplete, uh, multimodality represent,
representation as well as the mode suppression problem.
Uh, of course, there are ways to improve it or, um, kind of like, uh, uh, alleviate this problem.
So we would use,
uh, multi, uh, Gaussian,
uh, or mixture of Gaussian to solve this problem.
However, uh, it is still, there are lots of artifacts in it because, like, how many Gaussians, uh, we are going to spit out.
This is a number we need to predefine beforehand.
Is there a way or a distribution allows us to fit into any kind of, um, complex multimodal distribution?
Uh, and the answer is yes.
So this is like,
uh, the distribution we use.
Uh, it is a, uh, Boltzmann energy landscape distribution.
So we can even, uh,
mathematically, uh, kind of prove like in the extreme case, if we, uh, sample a lot of, like, data from the real world, and this distribution can converge to our,
uh, to the distribution of our real physical world.
So by leveraging this distribution,
um, and the definition of this energy distribution is that the peak or the
So we reduce the problem.
Maybe it is 2 to the power of 1,000, and basically no GPU or CPU or any kind of classical computational device can figure out the answer into 1 to 3 milliseconds. So this problem becomes chatable.
And it pro- improves a lot of things, right?
And so a lot of challenges.
First,
our, um, Boltzmann energy landscape is able to, uh, be anchored into, uh, to the distribution of our real physical world.
Uh, by the sample we collected from our real world.
And in the extreme extreme case, this distribution, uh, can be basically the same as our real world distribution.
And we leverage quantum sampling to solve the unchatable problem.
And also.
For the multimodality problem, uh, because I already, uh, presented the Boltzmann energy landscape, it's able to capture any kinds of multimodal distribution, uh, like kind of like, uh, probabilistically, right?
So, uh, we can capture a lot of different modes in real problems, and we do further present a quantum RSI or quantum self, um, improvement process with this method.
Because,
uh, we can use only a few, for example, like, uh, several tens of real data or real samples to star our,
uh, recursive process, and it anchors an initial energy landscape.
And afterwards, we can use our quantum sampling to sample the globally optimal or the global optimum from this, uh, initial landscape.
The, the results of the sampling process is then executed with a real robot,
and we repeat this process.
The interesting thing happens in how the landscape is updated after it has a new sample.
Because, uh, as I mentioned just now,
in the extreme case, if our,
uh, if we collect much more, uh, real robot execution samples, and then the, our, uh, energy landscape would finally converge to the distribution just, uh,
of our real physical world.
So if we have another new optimal sample at this moment, what it would do is that if it is already the ground true global optimum,
uh, the process would stop.
However, if it is not,
a next,
uh, a next, like, local,
uh, a next global, uh, minimum of the landscape would appear immediately after the landscape is updated.
So we kind of have a mathematical proof to get closer to our, uh, global optimum in the, in our physical distribution.
So this is a very efficient process.
And this process can be put into the entire improvement process of the, uh, robot and our physical AI models.
And actually,
uh, all these things and all our experiments have not only been done in open benchmark in the simulation, but also we have a lot of, like, top-tier physical AI customers.
They are already leveraging and using our method to test on their own real robot data, and their real robots.
And, uh, just a week ago, we received a very great news from one of our customers.
Like, across 5 of the real tests, our model has, uh, presented, uh,
and demonstrated, like, much better results than the, uh, uh, than the baseline they had.
And one thing I would like to mention is that the Boltzmann energy landscape, it's kind of like constrained by the size of the quantum computer or, or the, or the qubits we have.
But right now, uh, we are using a quantum computer that has, uh,
1,000, uh,
coherent qubits.
So the size is, uh, the size of the, uh, latent space is large enough.
And we also did some of the, uh, quantitative experiments on our latent space, and only a latent space with 1,000 bits, but that is qubits, right?
It is able to simultaneously capture 40, uh, difficult, uh, kind of tasks of, like, dual-arm robots,
so it is kind of,
uh, different from what we can imagine in classical computation.
Because, like, uh, 100, uh, 1,000 bits is about just, like,
100 bytes, right?
Uh, we cannot imagine, like, just a 100 bytes can capture, uh, 4, 40 difficult tasks simultaneously for robots.
However, uh, in our experiments, uh,
our method has been successfully demonstrated its capability to do so.
And this is just a,
uh, very quick illustration of our method.
There are much, much more technical details I didn't present here at this moment,
uh, for the public because it is quite, uh, mathematical and quite complicated.
But if you are ever interested in what we are doing and our work, we are more than happy to have you,
uh, connect with me and also, um, if you are interested in our work and want to connect with me, uh, personally, I would be under the stage and just come over at any time. And thank you very much for your attention.
Thank you.
