# 开源模型推理的全栈工程：延迟、吞吐与成本
# Full-Stack Inference Engineering: Latency, Throughput and Cost

讲者 Speaker：Chen Wang
时间 Time：2026-11-05 11:10–11:26（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=290151883

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

接下来，让我们欢迎来自 Base10 的 Chen。
下一场是来自base 10王晨的分享，然后大家欢迎。
好，谢谢大家。大家上午好。
我这边可以连到我自己的电脑吗？
对，是这样。
因为我之前这边没有意识到我们今天可以讲中文在这边，所以我之后的那个报告是用英文来讲，但是之后欢迎大家来找我继续沟通。
这边也很感谢我们AIE的这个会议的发起人，然后把我。
大家都带到了这里来。
我请问一下，这个是我自己的，这不是我电脑，是吧？
这是那个。
哎，好的，谢谢。
是的。
我们在 Base10 做的就是全栈推理工程。
这也是接下来 15 分钟我想和大家分享的主题。
但这还不是全部。
我还想给大家讲个故事。
我知道我们在这里本该聊技术内容，但毕竟大家都是人嘛。
对吧？
好。
故事就从这里开始。有人知道这是谁、这张照片出自哪里吗？
哪家媒体？
有人知道吗？
好吧，
好。
这位是约瑟夫·坎贝尔。
这是他在《瑞克和莫蒂》中的形象。
如果你既喜欢约瑟夫·坎贝尔，也喜欢《瑞克和莫蒂》，待会儿来找我，我们交个朋友。
如果你不太了解约瑟夫·坎贝尔，
我们还是可以做朋友的。
但这里要知道的是，他提出了“英雄之旅”理论，对吧？
也就是不同文化的神话中，人物成长历程所共有的模式。
也就是故事背后的故事。
“英雄之旅”这一概念，在他的著作中得到了最详尽的阐述，
比如《神之面具》和《千面英雄》。
所以，乔治·卢卡斯创作的《星球大战》系列中，主角卢克·天行者的成长历程，正是按照“英雄之旅”的原型展开的，对吧？
英雄卢克·天行者起初在塔图因星球上过着平凡的生活，
然后离开家乡，踏上冒险之旅，对吧？
面临看似不可能克服的挑战，
迷失自我，经历意识的转变，最终以全新的自我归来。
那么，这段发生在遥远星系的“英雄之旅”，与推理工程有什么关系呢？
嗯，这里先卖个关子。
所以，接下来的12分钟千万别走神。
我差点错过了。
宇宙中总有一种神秘而宏大的联系，将万物连接在一起。
要找到其中的联系，我们得先了解开放模型的推理现状。
过去18个月里，开放模型的采用率大幅攀升。
技术能力各不相同的企业客户，正以不同方式采用开放模型。
选择最符合自身业务需求的方式。
对于更在意成本的客户来说。
可以先使用开放模型的无服务器 API，作为闭源模型 API 的替代方案。
对于大规模运行模型推理的客户来说，
专属部署，
往往是满足其性能要求的合适方案。
尤其是在吞吐量和延迟方面，对吧？
如果客户数据是他们的竞争壁垒，
他们会针对特定任务微调开放模型，从而获得比顶尖闭源模型更好的效果。
最重要的是，
他们不再把最宝贵的资产——客户使用数据——拱手交给模型提供商，让后者利用这些数据，针对同样的应用场景改进自己的产品。
在推理平台 Baseten，我们基于开放模型为客户提供上述所有服务，包括无服务器 API 和专属部署，
以及模型微调。
随着。
随着这些工作负载投入使用，我们看到，自今年年初以来，OpenRouter 上开放模型的 token 消耗量已超过闭源模型。
而且这个差距还在持续扩大。这就是大家谈到开放模型推理的普及时，常见的说法，对吧？
但我认为，还有一个宏观层面的重要问题被忽略了。
所以，请容我展开说说，
这里给大家布置一个小任务。
过去四年，我们都感觉自己正迅速滑向那个早已被反复警告要提防的赛博朋克未来。
在这样的未来，科技正越来越多地控制我们，也让我们彼此越来越疏离。
我们生活在一个“高科技、低生活质量”的世界里。
而且，无论走到哪里，都躲不开人工智能的发展。
其中一个标志看起来像字母 O，另一个看起来像字母 A。
我不知道它是从哪里冒出这些想法的。
我相信，要让人类在未来始终牢牢掌控人工智能，就必须建立一个蓬勃发展的开放生态系统，分散过度集中的权力，并在人工智能技术体系的每一层提供更多选择。
为了防止赛博朋克式的反乌托邦成为现实，我们每个人都能发挥作用。
顺便说一句，这张图其实是我在这页幻灯片上的一张纸上完全手绘出来的，所以我还挺得意的。
所以。
开放模型的推理技术，正让太平洋两岸的人们走到一起，形成一个充满活力的社区。这是过去三十年里从未见过的景象，对吧？
这里面有模型提供商、推理平台、推理引擎、芯片制造商、大型云服务商和新兴 GPU 云服务商，应有尽有。今天我们大家齐聚一堂，正是这个生态的最好体现，也让我对未来充满希望。

建设这样一个高度融合、相互依存的开放模型推理生态极其重要，不只是因为它在技术上有优势、商业上行得通，更因为一个联系更紧密、更加繁荣的人类社会需要它。而且，这对我的心理健康也大有好处！好了，这段小插曲就到这里。核心观点是：开放模型推理至关重要。

那么，做推理时该怎么选择？首先要明确目标：你的业务对性能有什么要求？同时，还得权衡延迟、吞吐量和成本。为了说明这种取舍，这里展示了在不同类型的 GPU 上运行 DeepSeek V4 Flash 的帕累托前沿曲线。纵轴是单块 GPU 的总吞吐量，横轴是每个用户请求的输出速度，基本上就是 token 间延迟的倒数。

假设用中间这条绿线所代表的 B200 来部署模型，采用不同的并发量，就会落在这条线上的不同位置。低并发时，每个请求的输出速度更快，但总体吞吐量较低；高并发时，总体吞吐量更高，但每位用户可能要等更久，请求才能完成。如果流量很大，而 GPU 数量有限，那么在端到端延迟可以接受的前提下，优先优化吞吐量可能是正确的选择。
有很多推理技术可以提高吞吐量、降低延迟，这里我重点介绍几种。像 vLLM 和 SGLang 这样的推理引擎，主要优化的是在单个 GPU 节点上部署模型的场景。

首先，推理可以分为两个阶段：预填充和解码。预填充阶段会生成 KV 缓存和第一个输出 token，因此它决定了首 token 延迟，也就是 TTFT。这一阶段主要进行矩阵乘法运算，所以瓶颈在算力。

解码阶段则利用 KV 缓存，逐个生成后续 token，因此它决定了 token 间延迟，也就是 ITL。每生成一个 token，都要读取更新后的 KV 缓存，所以传输 KV 缓存所需的内存带宽就成了瓶颈。由于预填充和解码对硬件资源的需求差别很大，把它们放在不同的副本上运行，可以提高 GPU 利用率。这就叫作预填充与解码分离。

图中左上角的分块预填充、中间的 FlashAttention，以及下方的分页式 KV 缓存，都是把大块计算或内存数据拆成更小的部分，以提高效率。量化则可以缩小模型权重的体积，也可以应用于激活值和 KV 缓存。如果处理得当，量化模型仍能保持与原始全精度模型接近的效果。
此外，还可以采用不同的并行策略，把模型权重和输入数据分配到多个 GPU 上，加快推理。这里我重点标出了专家并行，它主要用于混合专家模型（MoE）：让不同的专家运行在不同的 GPU 上。

最后，右下角的推测解码会用一个小型草稿模型或多 token 预测头，快速生成多个候选 token，再由大型目标模型一次性验证，从而提高吞吐量。

这些推理技术的核心，都是减少重复计算、去掉不必要的操作、尽量减少数据搬运，并最大限度提高硬件利用率。以上讲的都是单个 GPU 节点上的推理。
如今，推理服务商在一小时内处理数万亿个 token 已经很常见了。显然，这样的工作负载不是靠某人桌下叠放的几台 Mac mini 来运行，而是部署在跨云、跨地区的分布式 GPU 集群上。客户既要求低延迟和高可靠性，流量模式又不断变化，因此这本质上是一个系统级的编排问题。

路由用户请求时，不仅要考虑地理距离和可用容量，还要考虑 KV 缓存的匹配情况。如果请求中有很长一段内容已在某处缓存，把请求路由到那里，就能更快生成第一个 token，同时降低用户成本。为提高缓存命中率，还可以将 KV 缓存卸载到不同层级的存储中，保存更多前缀缓存。

当负载超过现有实例的容量时，系统必须及早发现需要扩容，并在满足数据驻留要求的前提下，从不同云和地区找到可用集群，尽快启动并预热实例。同时，还要具备故障切换能力，不能依赖任何单一集群。否则，P90 延迟就可能急剧飙升。

与直接从 Hugging Face 下载模型权重、不做任何优化就运行的基准实现相比，这些技术都能提升推理性能。这里列出了一些社区公开的性能提升数据：采用其中任何一项技术，都可能大幅改善吞吐量和延迟；把它们结合起来，提升幅度甚至可以达到几个数量级。

在 BaseTen，我们覆盖了从编排层一直到基础设施层的整个技术栈。正因如此，我们才能在实现极高输出速度和吞吐量的同时，为企业客户保持 99.99% 的可靠性和可用性。要打造高性能推理平台，每一层都不可或缺，但单靠任何一层都不够。
除了高度集成的技术栈，为开发者提供恰当的抽象层级也至关重要，这样他们才能保有控制权和可观测性。
好了，演讲快结束了。我答应过要讲一个故事。现在，你们看到的就是一个 token 的旅程，也就是端到端的推理过程。

一个 token 首先被转换成嵌入向量，经过一层又一层的矩阵乘法，在潜在空间中穿行，历经数以千万亿计的浮点运算。记忆散布各处，最终，系统从成千上万种可能中选出下一个 token，并将它返回。

如果说 token 是故事里的英雄，那么整个推理技术栈就是它所处的宇宙：其中有每一个 token、每一次相遇，以及所有资源与约束。语言模型就是命运，以微妙而神秘的方式决定下一个 token。而你们，我的朋友们——AI 用户和 AI 开发者——就是 token 眼中的神。

神有千张面具，英雄有千种面孔。这是约瑟夫·坎贝尔的思想，也是我今天要讲的故事。谢谢大家。
好的，谢谢彭晨的分享。

## English

So next let's welcome Chen from base 10.
Next up is a talk by Wang Chen from Base 10. Please give them a warm welcome.
Thank you, everyone. Good morning.
Can I connect my own laptop here?
Yes, that’s right.
I didn’t realize we could speak Chinese here today, so I’ll give my presentation in English. But please feel free to come talk to me afterward.
I’d also like to thank the organizers of the AIE conference for inviting me.
...and for bringing us all together here.
Sorry, is this my screen? This isn’t my computer, right?
This is the one.
Oh, okay. Thank you.
Yeah,
so full stack inference engineering, that's what we do at base 10.
And also the topic for you all for the next 15 minutes.
But that's not all.
I also have a story for all of you.
I know we're all supposed to be talking technical content here, but hey, you know, we're all humans after all,
right?
Cool.
We start of the story. Can anyone guess or do anyone know who this is and where this picture is coming from?
Which media?
Anyone?
Alright,
cool.
So this is a Joseph Campbell.
And this is his appearance in Rick and Morty.
If you're a fan of both of them, please come find me later and we should be friends.
And if you're not familiar with Joseph Campbell,
we can still be friends.
But what's important to know here is that he developed the theory of the hero's journey, right?
Which is the shared pattern of character development in mythology across different cultures.
And the story behind the stories.
The concept of a hero's journey has been best described in his work,
such as The Masks of God and The Hero, with a thousand faces.
So George Lucas created the Star Wars saga where the main protagonist Luke Skywalker followed the exact archetype of the hero's journey, right?
The hero Luke Skywalker starts with his ordinary life on the planet of Tatooine,
and leaves home and embarks on an adventure, right?
Faces impossible challenges,
loses himself, goes through a transformation of consciousness, and return as a new self.
So how does this hero's journey in a galaxy far, far away relate to inference engineering?
Well, that's a suspense.
So don't blink in the next 12 minutes.
I'm closing my missed it.
There's always a mythical and cosmic connection in the universe that links everything.
To find the connection, first we have to understand the state of inference with open models.
Over the past 18 months, we have seen a tremendous surge of open model adoption.
Enterprise customers at different levels of technical capabilities have been adopting open models in different ways.
That works the best with their own business requirements.
For someone who is more concerned about cost.
Start with open model serverless API as a good alternative for closed model API can be a good solution.
For customers who are running inference at scale,
dedicated deployment,
often it's the right solution to meet their performance requirements.
On throughput and latency, right?
And if the customer data is their defensive mode,
they would fine-tune open models on their specific tasks to achieve higher quality compared to frontier closed models.
And the most importantly,
they're no longer handing their most valuable assets which is their customer signal on a silver platter to the model providers for them to improve their own product on the same set of use cases.
And base 10 at the inference platform, we provide all these services on open models to customers, including serverless API, dedicated deployment,
and model fine-tuning.
With.
All these type of workload activated, we have seen the open model token consumption overtook closed models on open router since the beginning of the year.
And the margin has continued to widen and that was the kind of common narrative on open model inference adoption, right?
But I think there is one big picture item has been left out.
So if you may indulge me,
here's a little side quest for all of you.
For the past four years, we've all have felt that we're slipping quickly into this cyberpunk future where we have been warned for a long time.
In this version of the future, we have increasingly we're increasingly controlled and isolated by technology,
and we live in a state of high tech, and low life.
And there's nowhere to escape from AI development.
In which one of the logo looks at an O and another look like an A.
I don't know where it got those ideas from.
And I believe the pathway to a future where human remain in the firm control of AI is by building a thriving open ecosystem to diffuse the concentration of power and to create more choices in every layer in the AI stack.
And we all have agency in this effort to prevent a cyberpunk dystopia from happening.
And by the way, actually this picture entirely by hand on a piece of paper on the slide over here. So I was very proud of myself.
So.
Open model inference have been really bringing people together across a Pacific Ocean to form this very vibrant community in a way we haven't seen before in the past three decades, right?
That's including model providers inference platforms inference engines the chip makers the cloud hyperscaler and neo GPU clouds you name it right and all of us being the same room here today is actually a perfect manifestation of this and for that I'm very hopeful and building this highly integrated and co-dependent ecosystem of open model inference is extremely important not just because it's technological superiority or commercial viability but also because it's a necessity for more interconnected and flourishing human society right and it's also much much better for my own sanity so that's the end of our little side quest the gist is that open model inference is mission critical right and so what do we do in inference well the first thing to consider is your goal right what kind of performance requirements do you have for your workloads and there are trade-offs you have to consider as well between latency throughput and cost to realize the trade-off here's a preto frontier for running DSV for one flash on a different GPU types the Y axis here is the aggregated throughput of a GPU and the X axis here is the output speed per user request which is essentially the inverse of input token inter token latency so let's say you're using B200 which is a green line in the middle to host the model with different concurrency you will land a different dots on this line right a low concurrency yields a higher output speed for each request but overall lower throughput if you have high traf if you're doing high running high concurrency it will give you a high throughput overall but each user may have to take longer will have to wait longer for their request to complete in the case you have very high traffic volume and limited number of GPU optimizing for high throughput with a tolerable end-to-end latency could be a right choice and.
There are many many inference techniques to improve throughput and latency here I highlighted a few and inference engines like VLM and SGLAN are built largely to optimize one model deployed to a single GPU node and first thing to notice here is that inference can be divided into two stages prefill and decode and in prefill on this side the KV cache is produced along with the first output token so the prefill stage determines the time to first token latency TTFT and prefill is mostly doing matrix multiplication right so which makes it a compute bound and in the decode stage it takes the KV cache and recursively generates the next token so the decode stage determines your inter token latency ITL at every step it reads the updated KV cache so the memory bandwidth for transferring the KV cache become the bottleneck in here and because the requirement for prefill and decode are very different running them on separate replicas can improve the GPU utilization rate so this is called prefill decode disaggregation and on the top left the chunked prefill that flash attention in the middle and down the bottom the paged KV cache these are all different techniques that breaks down large chunks of compute and memory into smaller pieces to improve efficiency and quantization here helps to reduce the size of model weights you can also apply it to activation and KV cache as well and when done properly you can preserve the quantized model fidelity to the original full precision model and.
Also different parallelisms can be applied which distributes model weights and input data to different GPUs for faster inference here I highlighted Tensor sorry expert parallelism which essentially applies to MOE models to host different experts on different GPUs and lastly the speculative decoding here down the bottom right corner generates multiple draft tokens really really fast with a small draft model or MTP heads and then the large language model target model verifies all the draft token in a single pass for high throughput and at the core all these inferencing techniques are really about reducing repeated compute remove unnecessary operations minimize data movement and maximize the hardware utilization rate and that's inference in a single GPU node and.
Today it's very common for an inference provider to serve trillions of tokens in just one hour right and so inference workload is obviously not running on a stack of Mac minis under someone's desk they're running in distributed GPU cluster across different clouds and regions and customer expects low latency and high reliability with ever-changing traffic patterns and this is a whole system level orchestration problem user request are routed not only by geo proximity and capacitive availability but also by matching KV cache if a large chunk of query has been cached somewhere that route the request accordingly is a lot faster to get the first token out and also a lot of cheaper for the user as well and to increase cache hit rate KV cache is overloaded to different memory hierarchies so more prefix cache can be stored when workload exceeds capacity of existing replicas the system needs to recognize early that more capacity is needed often with data residence requirements as well than locate the available cluster across different clouds and regions and warm up instance as fast as possible and also have a failover resilience to any particular cluster if you don't if you don't do any of these while your P90 latency can go through the roof and all these techniques improve the inference performance compared to a baseline implementation where if you just download the weights from Hugging Face and run it with no optimization and here are some published performance uplift metrics from the community so you can realize massive massive improvements on throughput latency with any of the technique and when you combine all the technique together the improvements can be several orders of magnitude higher and the base 10 we cover the entire vertical step from orchestration layer all the way down to infrastructure and that's how we achieve really high output speed and and throughput while maintain a four nines of reliability and uptime from enterprise customers so for a highly performant inference platform each of this layer is necessary but not sufficient by themselves while.
The integrated well with this very integrated stack it is also critical to provide the right level of abstractions for developers to maintain control and the visibility for them
all right so now we're at the end and I did promise a story so now you're looking at the journey of a token and this end to end inference process again the token starts by turning into an embedding in processed in layers after layers of matrix multiplication go through latent space and quadrillions of floating point operations the memories are scattered and out of thousands of choices a new token is chosen and returned if a token is a is a hero in the story the entire inference stack is a universe it contains every single token with every encounter all the resources and constraints the language model is fate it determines the next token in ways that are nuanced and mysterious and you all my friends the AI user and AI builders are gods to the token the god has a thousand masks and the hero has a thousand faces and that is Joseph Campbell and that's my story for you thank you
right thank you Chen for the sharing 谢谢彭晨的分享

## 原文 Original

So next let's welcome Chen from base 10.
下一场是来自base 10王晨的分享，然后大家欢迎。
好，谢谢大家。大家上午好。
我这边可以连到我自己的电脑吗？
对，是这样。
因为我之前这边没有意识到我们今天可以讲中文在这边，所以我之后的那个报告是用英文来讲，但是之后欢迎大家来找我继续沟通。
这边也很感谢我们AIE的这个会议的发起人，然后把我。
大家都带到了这里来。
我请问一下，这个是我自己的，这不是我电脑，是吧？
这是那个。
哎，好的，谢谢。
Yeah,
so full stack inference engineering, that's what we do at base 10.
And also the topic for you all for the next 15 minutes.
But that's not all.
I also have a story for all of you.
I know we're all supposed to be talking technical content here, but hey, you know, we're all humans after all,
right?
Cool.
We start of the story. Can anyone guess or do anyone know who this is and where this picture is coming from?
Which media?
Anyone?
Alright,
cool.
So this is a Joseph Campbell.
And this is his appearance in Rick and Morty.
If you're a fan of both of them, please come find me later and we should be friends.
And if you're not familiar with Joseph Campbell,
we can still be friends.
But what's important to know here is that he developed the theory of the hero's journey, right?
Which is the shared pattern of character development in mythology across different cultures.
And the story behind the stories.
The concept of a hero's journey has been best described in his work,
such as The Masks of God and The Hero, with a thousand faces.
So George Lucas created the Star Wars saga where the main protagonist Luke Skywalker followed the exact archetype of the hero's journey, right?
The hero Luke Skywalker starts with his ordinary life on the planet of Tatooine,
and leaves home and embarks on an adventure, right?
Faces impossible challenges,
loses himself, goes through a transformation of consciousness, and return as a new self.
So how does this hero's journey in a galaxy far, far away relate to inference engineering?
Well, that's a suspense.
So don't blink in the next 12 minutes.
I'm closing my missed it.
There's always a mythical and cosmic connection in the universe that links everything.
To find the connection, first we have to understand the state of inference with open models.
Over the past 18 months, we have seen a tremendous surge of open model adoption.
Enterprise customers at different levels of technical capabilities have been adopting open models in different ways.
That works the best with their own business requirements.
For someone who is more concerned about cost.
Start with open model serverless API as a good alternative for closed model API can be a good solution.
For customers who are running inference at scale,
dedicated deployment,
often it's the right solution to meet their performance requirements.
On throughput and latency, right?
And if the customer data is their defensive mode,
they would fine-tune open models on their specific tasks to achieve higher quality compared to frontier closed models.
And the most importantly,
they're no longer handing their most valuable assets which is their customer signal on a silver platter to the model providers for them to improve their own product on the same set of use cases.
And base 10 at the inference platform, we provide all these services on open models to customers, including serverless API, dedicated deployment,
and model fine-tuning.
With.
All these type of workload activated, we have seen the open model token consumption overtook closed models on open router since the beginning of the year.
And the margin has continued to widen and that was the kind of common narrative on open model inference adoption, right?
But I think there is one big picture item has been left out.
So if you may indulge me,
here's a little side quest for all of you.
For the past four years, we've all have felt that we're slipping quickly into this cyberpunk future where we have been warned for a long time.
In this version of the future, we have increasingly we're increasingly controlled and isolated by technology,
and we live in a state of high tech, and low life.
And there's nowhere to escape from AI development.
In which one of the logo looks at an O and another look like an A.
I don't know where it got those ideas from.
And I believe the pathway to a future where human remain in the firm control of AI is by building a thriving open ecosystem to diffuse the concentration of power and to create more choices in every layer in the AI stack.
And we all have agency in this effort to prevent a cyberpunk dystopia from happening.
And by the way, actually this picture entirely by hand on a piece of paper on the slide over here. So I was very proud of myself.
So.
Open model inference have been really bringing people together across a Pacific Ocean to form this very vibrant community in a way we haven't seen before in the past three decades, right?
That's including model providers inference platforms inference engines the chip makers the cloud hyperscaler and neo GPU clouds you name it right and all of us being the same room here today is actually a perfect manifestation of this and for that I'm very hopeful and building this highly integrated and co-dependent ecosystem of open model inference is extremely important not just because it's technological superiority or commercial viability but also because it's a necessity for more interconnected and flourishing human society right and it's also much much better for my own sanity so that's the end of our little side quest the gist is that open model inference is mission critical right and so what do we do in inference well the first thing to consider is your goal right what kind of performance requirements do you have for your workloads and there are trade-offs you have to consider as well between latency throughput and cost to realize the trade-off here's a preto frontier for running DSV for one flash on a different GPU types the Y axis here is the aggregated throughput of a GPU and the X axis here is the output speed per user request which is essentially the inverse of input token inter token latency so let's say you're using B200 which is a green line in the middle to host the model with different concurrency you will land a different dots on this line right a low concurrency yields a higher output speed for each request but overall lower throughput if you have high traf if you're doing high running high concurrency it will give you a high throughput overall but each user may have to take longer will have to wait longer for their request to complete in the case you have very high traffic volume and limited number of GPU optimizing for high throughput with a tolerable end-to-end latency could be a right choice and.
There are many many inference techniques to improve throughput and latency here I highlighted a few and inference engines like VLM and SGLAN are built largely to optimize one model deployed to a single GPU node and first thing to notice here is that inference can be divided into two stages prefill and decode and in prefill on this side the KV cache is produced along with the first output token so the prefill stage determines the time to first token latency TTFT and prefill is mostly doing matrix multiplication right so which makes it a compute bound and in the decode stage it takes the KV cache and recursively generates the next token so the decode stage determines your inter token latency ITL at every step it reads the updated KV cache so the memory bandwidth for transferring the KV cache become the bottleneck in here and because the requirement for prefill and decode are very different running them on separate replicas can improve the GPU utilization rate so this is called prefill decode disaggregation and on the top left the chunked prefill that flash attention in the middle and down the bottom the paged KV cache these are all different techniques that breaks down large chunks of compute and memory into smaller pieces to improve efficiency and quantization here helps to reduce the size of model weights you can also apply it to activation and KV cache as well and when done properly you can preserve the quantized model fidelity to the original full precision model and.
Also different parallelisms can be applied which distributes model weights and input data to different GPUs for faster inference here I highlighted Tensor sorry expert parallelism which essentially applies to MOE models to host different experts on different GPUs and lastly the speculative decoding here down the bottom right corner generates multiple draft tokens really really fast with a small draft model or MTP heads and then the large language model target model verifies all the draft token in a single pass for high throughput and at the core all these inferencing techniques are really about reducing repeated compute remove unnecessary operations minimize data movement and maximize the hardware utilization rate and that's inference in a single GPU node and.
Today it's very common for an inference provider to serve trillions of tokens in just one hour right and so inference workload is obviously not running on a stack of Mac minis under someone's desk they're running in distributed GPU cluster across different clouds and regions and customer expects low latency and high reliability with ever-changing traffic patterns and this is a whole system level orchestration problem user request are routed not only by geo proximity and capacitive availability but also by matching KV cache if a large chunk of query has been cached somewhere that route the request accordingly is a lot faster to get the first token out and also a lot of cheaper for the user as well and to increase cache hit rate KV cache is overloaded to different memory hierarchies so more prefix cache can be stored when workload exceeds capacity of existing replicas the system needs to recognize early that more capacity is needed often with data residence requirements as well than locate the available cluster across different clouds and regions and warm up instance as fast as possible and also have a failover resilience to any particular cluster if you don't if you don't do any of these while your P90 latency can go through the roof and all these techniques improve the inference performance compared to a baseline implementation where if you just download the weights from Hugging Face and run it with no optimization and here are some published performance uplift metrics from the community so you can realize massive massive improvements on throughput latency with any of the technique and when you combine all the technique together the improvements can be several orders of magnitude higher and the base 10 we cover the entire vertical step from orchestration layer all the way down to infrastructure and that's how we achieve really high output speed and and throughput while maintain a four nines of reliability and uptime from enterprise customers so for a highly performant inference platform each of this layer is necessary but not sufficient by themselves while.
The integrated well with this very integrated stack it is also critical to provide the right level of abstractions for developers to maintain control and the visibility for them
all right so now we're at the end and I did promise a story so now you're looking at the journey of a token and this end to end inference process again the token starts by turning into an embedding in processed in layers after layers of matrix multiplication go through latent space and quadrillions of floating point operations the memories are scattered and out of thousands of choices a new token is chosen and returned if a token is a is a hero in the story the entire inference stack is a universe it contains every single token with every encounter all the resources and constraints the language model is fate it determines the next token in ways that are nuanced and mysterious and you all my friends the AI user and AI builders are gods to the token the god has a thousand masks and the hero has a thousand faces and that is Joseph Campbell and that's my story for you thank you
right thank you Chen for the sharing 谢谢彭晨的分享
