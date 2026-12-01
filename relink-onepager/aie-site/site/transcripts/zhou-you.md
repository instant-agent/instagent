# 端侧AI：让智能与每个人0距离
# On-Device AI: Bringing Intelligence Closer to Everyone

讲者 Speaker：Alex
时间 Time：2026-11-05 14:31–14:51（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

嗯，下一位演讲嘉宾是来自 Auto Arc 的 Alex。
So let's welcome, 呃，下一位是来自 Auto Arc 的 Alex，啊，大家欢迎。
OK，直接用上面的，上面也有个话筒。
OK 好，谢谢大家。
呃，我叫 Alex，呃，我是来自无界方舟 Auto Arc 的 CTO，呃，我们公司是一家致力于做端侧 AI 模型的公司，
然后今天很高兴能在这个舞台能给大家分享我们在端侧模型和端侧 AI 这一块所做的一些工作和我们的一些思考。
好，我我今天会从这三个部分来讲一下我的内容，呃，首先我们会看一下为什么现在的智能硬件需要端侧 AI，
就端侧模型能够为咱们解决什么样的问题。
第二块的话会分享一下我们在端侧 AI 这块所做的一些工作，呃，
以及我们所开源的解决方案 SDK 和各种各样的模型能够为咱们的开发者带来哪些助力，让我们能开发出更多更好玩、更有意思的一些产品。
然后最后呢，我会通过一个案例来简单分享一下通过端侧 AI 能够为咱们的开发带来哪些实际的好处。
好，我们首先来看一下第一部分。
呃，为什么智能硬件需要端侧 AI 呢？
呃，或者说为什么我们不直接使用云端的 API 呢？
呃，相信在座的有不少听众啊，应该是自己做过智能硬件或者智能软件的一些产品，或者说 personal agent 的一些产品啊，
比如说我们在做一款智能眼镜、智能耳机，或者说一款软件的时候，我们通常的做法是，
当我完成这款硬件的开发之后呢，我们会选择调用云端大厂的一个 API，无论是音视频模型的 API 还是大语言模型的一个 API。
那通过这种方式呢，能够为我们的产品带来包括 AI 对话啊、智能体的一些应用，
包括会议纪要、智能转录等各种各样的一些需求。但是呢，通过这种调用云端 API 的形式，会带来哪些缺点呢？
我们来看一下。
好，首先我们来看一下成本方面。
那假设我们现在做了一款智能硬件，它非常的成功，
它的年销量达到了 100 万台，同时呢，咱们的用户它的粘性又非常好，它每天能够跟 AI 对话、
交互 20 次以上。
那么根据我们现在能拿到的公开的大厂的 API token 的成本呢，我们可以轻松的算出来，如果说一款年销 100 万台的设备，
并且每天每个用户交互 20 次的话，它的年成本可以轻松达到，
呃，10 亿元。
那么这就会带来一个非常尴尬的一个情况，就是说，呃，我们用产品的时候呢，我们的产品销量越高，我们反而越赔钱。
这是现在很多做 AI 应用公司所面临的一个困境。
那第二点呢，就是可用性了，
就是如果说我们一罐产品依赖云端 API 的形式来完成的话呢，那也就意味着它必须要在网络环境稳定的情况下去使用。
如果说一旦遇到断网和无网的环境，我们整个的核心体验会迅速下降，甚至于达到不可用的情况。
那么这一对于我们用户体验的延续来说是非常难以接受的。
第三点呢，就是隐私的问题。
啊，随着现在咱们 AI 的功能在普通消费者这边的渗透率越来越高，我们会发现呢，
就是用户对于隐私的关注也越来越强。
当然在日常生活过程中，咱们跟 AI 进行对话的时候，可能觉得还好，但是在一旦到了职场，
比如说像咱们的医疗、投资、法律这些场景，呃，我们核心的录音，呃，视频，核心的数据结论文件等，
一旦调用云端 API，这也就意味着你的数据会迅速的传递给我们的模型的 provider，从而带来数据的泄露。
那么在这些情况下，如果咱们做的一款产品是专门 target 这些，呃，非常专业的，呃，工作领域的话，你就会很快的遇到合规的问题。
那么，呃，端侧 AI 呢，就是很好的解决这件事情的一个方法。所谓什么是端侧 AI 呢？
我们简单给出一个定义。
啊，端侧 AI 它其实指的就是说在咱们的硬件本身上利用这个硬件本体的算力去运行咱们的模型，
从而完全避免对云端 API 的一个调用。
利用端侧 AI 呢，它带来的优势是显而易见的。
啊，首先就是及时响应，因为我们的整个模型是跑在我们的硬件本体上的，
这也就意味着我们可以做到所有的 AI 功能在毫秒级别的响应。
啊，而无需通过云端去调用云端的 API，自然也不会受到云端网络波动的影响。
那其次呢，就是可用性。
如果咱们的产品在无网弱网的环境下，通过调用云端模型的话呢，它自然就不会遇到任何体验方面的一些问题。
那无论是在高铁、飞机、电梯以及各种弱网无网的环境，它的 AI 的功能体验都可以得以延续。
那第三点呢，就是隐私了，这个很好理解，因为我们所有的核心数据都在我们的设备本身上去完成。
那么我们的核心的隐私数据是不出域的，这自然而然就带来了它的一个优势。
好，最后呢，就是零成本了，因为我们的模型不需要调用云端的 API，那自然就不会带来任何 token 的一个成本。
从行业趋势来看呢，大家其实也可以发现啊，现在云端的端侧 AI 已经出现了一个爆发的趋势。
一方面呢，随着咱们模型本身的尺寸和架构和训练方法在持续升级，1B 到 7B 这个规模的模型，它的智力水平也持续进步，
基本上已经能够接近前几年旗舰大模型的一个水平。
那第二呢，随着咱们芯片本身的算力也在加强，我们有越来越多的嵌入式芯片和手机芯片开始带上 NPU，
我们的算力也从零点几个 tops 到 1 tops、10 tops，甚至几百几千 tops，
这天然为我们的端侧模型的部署和运行创造了非常良好的一个条件。
当然在呃，部署端侧模型的时候也不完全是免费的，对于一款智能硬件而言，
它天然会受到包括内存啊、电量、续航各方面的一些限制，这天然阻碍了我们把无脑把最大的模型放到我们的硬件上去。
其次呢，就是我们每一个平台，像以前我们做云端模型的时候，我们通常只需要适配像 NVIDIA 的 CUDA 生态，
或者说像华为这种国产卡的算力新算力生态就可以了。
但是在端侧，我们有各种各样的一些平台，
比如像 FreeRTOS、Arm、Linux 啊、ESP32 啊、iOS、Android，各种各样的一些平台，
每一个平台每一个编程语言都需要重新去写这个端侧模型的部署逻辑。对于工程化来说是极大的一个成本。
当然，虽然存在这些问题啊，我们依然认为端侧 AI 是我们接下来发展的一个重心，
也也是我们接下来 AI 模型和 AI 产品发展的一个重心。
那么接下来我们就来简单看一下呃，
端侧 AI 如何能够实现，以及如何把智能能放到我们的硬件里面去。
那么在这一趴呢，我会简单介绍一下我们公司在这一块推出的一些产品和一些开源的模型和 SDK，希望能帮助到咱们的开发者。
好，首先呢，我们会把现在所有的硬件根据它的算力和资源水平呢，其实可以分为小算力设备、中算力设备和大算力设备这三档。
那分别对应的各种各样的形态，包括智能眼镜、耳机、手机、平板，以及到咱们的电脑、台式机和智能座舱。
那不同的场景呢，它的算力配置不同，它所需的模型的智能水平也不同。
那我们会发现呢，其实极大多数公司他们都局限在理论和 demo 的阶段，然后部分公司呢，开始触及到了大算力设备的端侧模型。
那我们呢，其实上是为各个尺寸、
各个算力配置的硬件都有完善的模型的一个提供，并且是全开源的。
好，我们首先呢，就来看一下小算力设备啊。
所谓小算力设备呢，通常指的就是包括咱们的智能眼镜、耳机以及小型的 AI 陪伴机器人。
这种场景呢，它的算力和硬件配置本身不强，但它所主打的场景呢，就是 AI 实时交互。
那所需要的就是包括 AI 的音视频对话，以及能完成一些非常简单的一些指令。
那么在这一块呢，我们其实主要推出的是包括我们的音视频模型。
你能满足咱们 AI 智能交互的一个需求。
那么接下来呢，我就能简单 demo 一下我们在小算力设备这块 AI 音视频模型的一个效果。
他心里明白，可他身无分文。他承受着巨大的压力，也知道一旦回到那间活动房屋，一切又会回到原点。
那大家可以看到我们的音频模型呢，主要是 SR 语音转录模型和 TTS 语音合成模型。
它可以实现非常快速的语音识别啊，专业的术语的识别。
同时呢，能实现非常拟真的情感的合成。好像无论我怎么做，都没办法拉近我们。
我实在没办法不介意。
怎么做？
那包括多语言的合成都是没问题的。
路德是最后一个问题。
你整天唠叨个没完。
我们这些模型呢，最小的尺寸只到 0.1B，可以完全满足端侧的需求。
同时呢，它的整个模型的效果，无论是语音转录的效果和语音智能合成的效果，都能完全达成云端模型的一个效果，并且是可以在端侧啊，无限的去做使用的。
那么对于一款 AI 智能硬件而言，无论是智能眼镜还是智能耳机，除了模型之外呢，
整个全双工的 AI 可打断的对话链路也是非常大的工程成本。
那么在这一块呢，为了给咱们开发者去做助力呢，我们也提供了一套全套的一站式 AI 交互开发套件。
我们把它叫做 EVA SDK，通过 EVA SDK 呢，你能获得的能力包括 3A 的算法，
包括音频的降噪、回声消除、人声的智能加强，包括全双工的 AI 对话的链路啊。
同时集成咱们的各种各样的端侧模型，能够实现快速的一个 AI 交互的一个实现。
同时呢，在这一块呢，
啊，无论你是哪种形态的硬件，无论是智能眼镜、智能耳机、可穿戴设备还是 IoT 嵌入式设备，你都可以用我们的 SDK 去实现。
对于各种各样的平台，像 ESP32、Linux、iOS、Android、Windows、Mac，
我们都有对应平台的 SDK 的实现，可以帮助你快速的一个接入啊。
当然我们也知道，现在有很多的工程师呢，开始使用 Vibe Coding 的形式去做开发啊，
无论是使用 Claude Code、Codex 还是 WorkBuddy，那么我们为了去适配这样一种开发模式呢，
我们也提供了对应的 AI 原生的 Agent Skill。
大家只需要通过一行命令，
就可以快速的把我们的 Skill 安装到你所喜欢的 Vibe Coding 的工具里面去，由 Agent 帮助你完成我们端侧模型和 EVA SDK 的一个快速接入。
好，第二块呢，叫做中算力设备。
所谓中算力设备呢，指的就是咱们的手机和平板。
那么这类产品呢，它们通常会有更高的一个配置，所以它所需要的呢，就是更强的一个模型的智能水平。
对于这样的形态的产品而言，我们通常会 target 的场景是 Personal Agent 以及我们的手机智能体。
就像最近刚刚发布的 iPhone Intelligence，或者像咱们国内的小爱同学等等，都是属于这样子的场景。
那么这样的场景而言呢，它需要的是更强的模型，能够满足手机上一定复杂类的一些任务的一些自动化的调用。
那么在这一块呢，我就想给大家 demo 一下我们在手机及中中算力设备上所提供的端侧模型。
对，大家可以看一下我们在这一块主打的是 35B 的 MOE 大模大语言模型。
这个模型是完全开源，并且在端侧能运行的。
我们通过推理引擎和模型的协同加速呢，我们成功实现了在 iPhone 16 Pro 上以最高 2G 的内存，
即可以运行 35B 的 MOE 大模型啊。
大家可以看一下这个录屏的右上角，它是打开飞行模式的，就是完全不调用任何网络，并且呢，它的整个录屏是不做任何加速的，是真机录屏的一个效果。
那通过 35B 的 MOE 大模型呢，它可以实现远超咱们端侧 4B、8B 和 10B 这种级别模型的智能水平，
可以完全满足咱们手机智能体的一些需求。
那像一些工作流的调用、风 use、computer use 以及我们的工具和智能体的调用，都完全不在没有问题。
那同样呢，我们这个 MOE 大模型，它本身也是支持多语言的。
我们现在的推理引擎呢，已经完全做了开源。
我们兼容了包括 iOS、Android、Windows、Mac 等各种各样的平台，
每一个平台上都有对应的开源代码、推理引擎和对应的 App，可以通过一键安装 App，即可以在离线的形式使用咱们的端侧模型。
好，大家可能会好奇啊，一个 35B 的 MOE 大模型怎么可能在端侧这么小的内存跑起来呢？
那事实上我们在这一块做了非常多的一些工作。
首先呢，
这是在模型这一块，我们主打的是 MOE 大模型。为什么呢？
是因为 35B 它的大模型，它的参数量会远远超过咱们手机和平板的内存，它是不可能完全放进来的。
而 MOE 大模型呢，它是一个稀疏模型架构，这也就意味着我们在做每一次推理的时候呢，
其实我们真正所激活的参数只有 3% 到 10%。
通过我们把活跃的参数加载到内存里面，从而能够突破我们这个模型部署的内存墙。
同时呢，在这一块也不是说简单的把活跃的参数放到内存就可以了。
有一个很严重的问题就是说，我们 MOE 大模型在做每一个 Token 解码的时候，
它下一个 Token 和这个 Token 所需的参数有可能完全不一样。
那么如果说我们在每一次 Token 解码的时候，
再把我们的参数从 SSD 加载到内存，我们的整个的解码速度会非常慢，有可能会达到好几秒吐一个 Token，
这显然是不满足咱们实际使用需求的。
那么就为了解决这一点呢，我们也创新性的提出了 pre-router，就是一个参数的预加载技术，
通过预训练的一个模块加载到我们的 LM 里面去，让我们的 LM 在每一座一个 Token 推理的时候，
我们可以实时的去预测下一个 Token 下下个 Token 和后面几个 Token 所需要的专家参数，
并且把这些参数通过后台异步的形式加载到我们的内存，从而当我们在解码每一个 Token 的时候，
它相关的参数已经准备好了。
通过这种形式，我们能实现数量级别的解码速度的提升，从而才能达成刚刚大家看见的录屏里面非常惊艳的一个效果。
好，呃，最后来看一下大算力设备。
所谓大算力设备呢，通常指的就是咱们的笔记本，比如说带独显的 Windows 笔记本、MacBook Pro、Mac mini、Mac Studio 啊，
或者像呃带独显的台式机这样的啊硬件设备。
对于这样的硬件设备而言呢，主打的需求就是 Vibe Coding 啊，
相信在座有非常多的工程师和产品经理已经开始用 Vibe Coding 去提升自己的工作流啊，提升自己的效率。但是呢，Token 的成本是非常大的一个问题。
那么在这一块呢，我们也是第一次发布啊一个 preview，就是我们即将开源 150B 的端侧 MOE 多模态大模型。
它可以实现最低 18 到 24G 的内存调内存占用，并且在咱们的笔记本、台式机和 MacBook 上都可以很好的运行，
能够实现最高轻松实现超过 1,000 的 profile 的 Token 的每秒的速度和超过 100 的解码的速度。
那通过端侧的 Vibe Coding 大模型，你能做什么事情呢？
那事实上它的智能水平接近 Flash 类模型的水平，那可以轻松实现包括像视频制作啊、软件开发啊和 computer use 调用 Blender 去做 3D 建模。
啊，这些场景都是可以通过我们的端侧模型，在你自己的笔记本和电脑上去完成的，不需要调用云端 API，也不会有任何 Token 费用。
那前面大家看到的所有的模型啊和所有的推理引擎，我们全部做了开源。
我们也非常高兴看到了整个开源社区给我们的一些反馈。
目前呢，我们的模型在开源社区的 leaderboard 上，
像我们的音频模型已经实现了啊 top one sota 的地位，并且呢，
我们多次登顶了 Hugging Face 的 training 搒单啊和首页推荐。我们的开源引擎呢，也实现了超过 1,500 万次的一个下载量。
好，
总体来说呢，就是我们目的就是为给大家提供全球领先的端侧 AI 模型。我们所有的引擎和模型都开源，所以非常欢迎大家去做一个试用。
啊，最后呢，我非常快速的拿一个案例来讲一下端侧 AI 能带来的一些好处。
那么在这一块呢，有一个我们现在跟韶音有合作的一款 AI 智能运动耳机，它配备了 AI 智能体，所以说呢，
你戴上这个耳机之后呢，你就可以通过唤醒词、唤醒智能体，实现 AI 对话、快捷指令调用等各种各样的一些功能。
好，我们首先从产品的角度来看一下一款运动耳机的用户，
它可能会问些什么样的问题。
那大家在这个 PPT 里面可以看到啊，
这些词它的文字越大，这也就意味着用户问的频次越高。
那么你会发现呢，其实大部分用户他们在问问题的时候呢，他的意图都局限在切割、调整音量、
查询我的心率、查询我的步频等等这些需求。
那这些需求如果通过调用云端 API 的形式呢，它的延迟很高，同时呢，一旦断网就不可用。
那我们是怎么解决这个问题的呢？
那事实上大家可以看到啊，当我们的用户佩戴这款耳机之后，
我们通过端侧的商业算法 VAD 端侧的 ASR 模型和端侧的 NLU 意图分类模块，会去判断用户的意图。
如果用户是一个非常简单的意图，比如说查询我的心率，我们会由我们的全端侧链路，由 ASR 到 TTS 播报，
并呃实现一个无网状态下的一个一个推理。
那如果用户是一个开放式问答，比如说肌肉乳酸堆积怎么办，今年的马拉松健将有哪些人，它才会发起一次云端调用。
那通过这种形式呢，我们实现了高于 92% 的 Token 成本的降低，这对于一款产品而言就意味着你能节约更多钱。
最终用户体验到的就是延迟非常低，断网环境下也可以用。
好，总结一下就是我们公司呢，是致力于给大家提供端侧 AI 解决方案和端侧 SDK。
我们所有的模型、推理引擎全部开源，
也非常欢迎大家去关注我们的 GitHub 和 Hugging Hugging Face 的模型搒单啊，
只要搜索 Edge 0 就可以搜到我们的推理引擎 SDK 和我们的模型啊，也我们右上角是我们的视频号，也非常欢迎大家扫码关注。
啊，我们最终我们的目的呢，就是让你的硬件学会思考，让你的硬件配备所有的端侧模型啊，谢谢大家。
谢谢。
有请 Alex。
分享。
谢谢 Alex 的分享。

## English

嗯， so next speaker is Alex, um, from the Auto Arc.
Next up is Alex from Auto Arc. Please give him a warm welcome!
Okay, just use the one up there. There’s a microphone up there too.
Okay, thank you, everyone.
My name is Alex, and I’m the CTO of Auto Arc. We’re a company focused on developing on-device AI models.
I’m delighted to be here today to share some of our work and thoughts on on-device models and on-device AI.
Today, I’ll cover three areas. First, we’ll look at why today’s smart devices need on-device AI.
What problems can on-device models help us solve?
Second, I’ll share some of the work we’ve done in on-device AI.
I’ll also discuss how our open-source solutions, SDKs, and models can help developers build more creative and engaging products.
Finally, I’ll use a case study to show some of the practical benefits on-device AI can bring to development.
Okay, let’s start with the first part.
Why do smart devices need on-device AI?
Or, put another way, why not just use cloud-based APIs?
I’m sure many of you here have worked on smart hardware or software products, or perhaps personal agents.
For example, when we’re developing smart glasses, smart earbuds, or an app, the usual approach is to…
Once we’ve built the device, we typically call an API from a major cloud provider—whether it’s for an audio or video model, or a large language model.
That lets us add features like AI conversations and agent-based applications to our products.
That includes features like meeting summaries and smart transcription. But what are the drawbacks of relying on cloud APIs?
Let’s take a look.
First, let’s look at the cost.
Suppose we’ve built a smart device and it’s a huge success.
It sells a million units a year, and our users are highly engaged—they talk to the AI every day…
…interacting with it more than 20 times a day.
Based on the publicly available token pricing from major providers, we can easily calculate the cost for a device that sells a million units a year.
And if each user interacts with it 20 times a day, the annual API cost could easily reach…
…one billion yuan.
That puts us in an awkward position: the more units we sell, the more money we lose.
This is the dilemma many AI application companies face today.
The second point is availability.
If our product relies entirely on cloud APIs, it can only be used when the internet connection is stable.
If the connection drops or there’s no internet access, the core experience deteriorates rapidly—and the product may even become unusable.
That’s a serious problem for delivering a consistent user experience.
The third point is privacy.
As AI features become more widespread among everyday consumers, we’re finding that…
Users are becoming increasingly concerned about privacy.
Of course, chatting with AI in everyday life may feel fine, but once we bring it into the workplace…
For example, in healthcare, investment, and legal settings, we’re dealing with sensitive recordings, videos, data, and reports.
Once you call a cloud API, your data is sent directly to the model provider, creating a risk of data leakage.
So if you’re building a product for these highly specialized professional fields, you’ll quickly run into compliance issues.
On-device AI is a great way to address this. So what exactly is on-device AI?
Let’s start with a simple definition.
On-device AI means running models directly on the hardware, using the device’s own computing power.
This eliminates the need to call a cloud API altogether.
The benefits of on-device AI are clear.
First, it responds instantly because the entire model runs on the device itself.
That means all our AI features can respond in milliseconds.
There’s no need to call a cloud API, so performance isn’t affected by fluctuations in the network connection.
Second, there’s availability.
If our product relies on a cloud model, users will naturally run into problems when there’s no connection or the network is weak.
So whether you’re on a high-speed train, a plane, or in an elevator—or anywhere with a weak or nonexistent connection—the AI features keep working.
Third is privacy. It’s straightforward: all our core data is processed on the device itself.
That means sensitive data never leaves the device, which naturally gives us a privacy advantage.
Finally, there’s zero API cost. Since our model doesn’t call a cloud API, there are no token fees.
Looking at industry trends, you can see that on-device AI is now taking off.
On one hand, as model sizes, architectures, and training methods continue to improve, the capabilities of models in the 1B-to-7B parameter range are steadily advancing.
They’re now approaching the performance of flagship large models from just a few years ago.
Second, as chips become more powerful, more embedded and smartphone chips are coming equipped with NPUs.
Computing power has also grown from fractions of a TOPS to 1 TOPS, 10 TOPS, and even hundreds or thousands of TOPS.
This creates ideal conditions for deploying and running our models on-device.
Of course, deploying an on-device model isn’t entirely free. For a smart device,
It’s inherently constrained by memory, power consumption, and battery life, so we can’t simply put the largest model we can find on the device.
Second, there’s the challenge of supporting different platforms. When we built cloud-based models, we usually only needed to support NVIDIA’s CUDA ecosystem.
Or a newer domestic accelerator ecosystem, such as Huawei’s.
But on-device, we have to deal with a wide variety of platforms.
For example, there’s FreeRTOS, Arm, Linux, ESP32, iOS, Android—a whole range of platforms.
For every platform and programming language, we have to rewrite the logic for deploying the on-device model. That’s a huge engineering cost.
Of course, despite these challenges, we still believe on-device AI will be a major focus for us going forward.
It will also be a major focus for our AI models and products going forward.
So next, let’s take a quick look at…
how we can make on-device AI work and build intelligence into our hardware.
In this section, I’ll briefly introduce some of the products, open-source models, and SDKs our company has released in this area. I hope they’ll be useful to developers.
First, we can group today’s hardware into three tiers based on computing power and available resources: low-, mid-, and high-compute devices.
These tiers cover a range of devices, from smart glasses and earbuds to phones, tablets, computers, desktops, and smart cockpits.
Different use cases have different computing resources and require different levels of model intelligence.
We’ve found that most companies are still at the theoretical or demo stage, while some have begun to develop on-device models for high-compute devices.
And we’ve actually developed solutions for devices of all sizes,
We offer a complete range of models for hardware at every compute level, and they’re all open source.
Okay, let’s start with low-compute devices.
By low-compute devices, we generally mean things like smart glasses, earbuds, and small AI companion robots.
These devices don’t have much computing power or high-end hardware, but they’re designed for real-time AI interaction.
So they need to support AI-powered audio and video conversations and carry out a few simple commands.
For these devices, our main offerings include audio and video models.
These models can meet the needs of AI-powered interaction.
Next, I’ll give you a quick demo of how our AI audio and video models work on low-compute devices.
He knows that, but he's broke, he's so stacked that he knows when he goes back to this mobile home, that's when it's back to the.
As you can see, our audio models are mainly an ASR speech-to-text model and a TTS text-to-speech model.
It can recognize speech very quickly, including specialized terminology.
It can also synthesize very lifelike emotion in speech. “It feels like no matter what I do, I can’t bring us closer.”
I just can’t help but be bothered by it.
How?
It can also synthesize speech in multiple languages without any problem.
The road is the final challenge.
You’ve been rambling on all day.
Our smallest models are just 0.1 billion parameters, making them well suited to on-device use.
At the same time, both its speech transcription and intelligent speech synthesis match the performance of cloud-based models, while allowing unlimited use directly on the device.
For any AI-powered device, whether smart glasses or smart earbuds, there’s more to consider than just the models.
Building a full-duplex AI conversation system that users can interrupt at any time is also a major engineering undertaking.
To help developers with this, we also offer a complete, one-stop AI interaction development kit.
We call it the EVA SDK. It gives you access to capabilities including 3A audio processing algorithms.
These include audio noise reduction, echo cancellation, intelligent voice enhancement, and a full-duplex AI conversation pipeline.
It also integrates our range of on-device models, so you can quickly build AI-powered interactions.
And in this area,
Whatever form your hardware takes—smart glasses, smart earbuds, wearables, or embedded IoT devices—you can use our SDK to build AI-powered interactions.
Across a wide range of platforms, including ESP32, Linux, iOS, Android, Windows, and macOS,
We have an SDK for each of these platforms to help you integrate quickly.
Of course, we also know that many engineers are now using vibe coding to develop their projects.
Whether you use Claude Code, Codex, or WorkBuddy, we’ve adapted to this way of developing.
We also provide a corresponding AI-native Agent Skill.
All you need is a single command.
With a single command, you can install our Skill in your favorite vibe-coding tool and let the agent help you quickly integrate our on-device models and EVA SDK.
Okay, the second category is mid-range devices in terms of computing power.
By mid-range devices, we mean phones and tablets.
These devices typically have more powerful hardware, so they need models with more advanced capabilities.
For these types of devices, we typically target use cases such as personal agents and smartphone agents.
The recently launched Apple Intelligence on iPhone, or Xiao Ai here in China, are examples of this kind of use case.
For these use cases, you need a more capable model that can automate moderately complex tasks on a phone.
So here, I’d like to demo the on-device models we offer for phones and other mid-range devices.
As you can see, our flagship offering here is a 35-billion-parameter mixture-of-experts large language model.
This model is fully open source and can run entirely on the device.
By jointly optimizing the inference engine and the model, we’ve managed to run it on an iPhone 16 Pro using no more than 2 GB of memory,
and still run the 35B mixture-of-experts model.
If you look at the top-right corner of the recording, you’ll see that airplane mode is on, so there’s no network access at all. The footage hasn’t been sped up—it’s a recording of the model running on a real device.
With this 35B mixture-of-experts model, we can achieve a level of intelligence far beyond that of 4B, 8B, or 10B on-device models.
It can fully meet the needs of an AI agent on a phone.
So it can handle workflow calls, phone use, computer use, and calls to our tools and agents without any problems.
Our MoE model also supports multiple languages.
Our inference engine is now fully open source.
It supports a wide range of platforms, including iOS, Android, Windows, and macOS.
For each platform, we provide open-source code, an inference engine, and an app. You can install the app with one click and use our on-device model entirely offline.
You might be wondering: how can a 35B MoE model run on a device with so little memory?
In fact, we’ve done a great deal of work to make this possible.
First of all,
On the model side, we focus on large MoE models. Why is that?
Because a 35B model has far more parameters than a phone or tablet can fit in memory, there’s no way to load the entire model at once.
But an MoE model uses a sparse architecture, which means that for each inference,
only 3% to 10% of its parameters are actually activated.
By loading only the active parameters into memory, we can overcome the memory limitations of deploying the model on-device.
At the same time, it’s not as simple as just loading the active parameters into memory.
There’s a major challenge: every time an MoE model decodes a token,
The parameters needed for the next token could be completely different from those needed for the current one.
So if, every time we decode a token,
we have to load the required parameters from the SSD into memory, decoding would be extremely slow—potentially taking several seconds to generate a single token.
That clearly wouldn’t meet the needs of real-world use.
To address this, we developed an innovative technique called the pre-router, which preloads the parameters.
By integrating a pretrained module into our language model, we can, each time it generates a token,
predict in real time which expert parameters the next token, the token after that, and several subsequent tokens will need.
We then load those parameters into memory asynchronously in the background, so that when we decode each token,
the parameters it needs are already in place.
This gives us an order-of-magnitude boost in decoding speed, making possible the impressive results you saw in the screen recording just now.
Okay, finally, let’s look at the high-compute devices.
By high-compute devices, we usually mean computers like laptops—for example, Windows laptops with dedicated GPUs, as well as MacBook Pros, Mac minis, and Mac Studios.
Or desktop computers with dedicated GPUs—hardware like that.
For devices like these, the main use case is vibe coding.
I’m sure many of the engineers and product managers here are already using vibe coding to improve their workflows and productivity. But the cost of tokens is a major challenge.
So today, we’re sharing a preview for the first time: we’ll soon open-source a 150-billion-parameter multimodal MoE model designed to run locally on devices.
It can run with as little as 18 to 24 GB of memory and works well on laptops, desktops, and MacBooks.
It can easily reach prefill speeds of over 1,000 tokens per second and decoding speeds of over 100 tokens per second.
So what can you do with a vibe coding model running locally on your device?
Its capabilities are close to those of Flash-class models. You can use it for video production, software development, and even 3D modeling by having it control Blender through computer use.
You can do all of this with our on-device model, right on your own laptop or desktop—no cloud API calls and no token fees.
All the models and inference engines you’ve seen so far are open source.
We’re also delighted by the feedback we’ve received from the open-source community.
Our models are currently on the open-source community leaderboards,
For example, our audio model has reached the top spot with state-of-the-art performance, and…
We’ve topped Hugging Face’s trending charts several times and been featured on its homepage. Our open-source inference engine has also surpassed 15 million downloads.
All right.
Overall, our goal is to give everyone access to world-leading on-device AI models. All our models and inference engines are open source, so we invite you to try them out.
Finally, let me briefly walk through an example of the benefits of on-device AI.
One example is an AI-powered sports headset we’re developing with Shokz. It has a built-in AI agent, so…
Once you put on the headset, you can use a wake word to activate the AI agent for conversations, voice commands, and more.
First, let’s look at this from the perspective of someone using a sports headset.
What kinds of questions might they ask?
As you can see on this slide,
The larger a phrase appears, the more often users ask about it.
You’ll notice that most users’ requests are limited to things like skipping tracks or adjusting the volume,
checking their heart rate or cadence, and similar tasks.
If these requests rely on cloud APIs, there’s a lot of latency—and they stop working as soon as you lose your internet connection.
So how did we solve this problem?
As you can see, once a user puts on these headphones,
We use an on-device VAD algorithm, an on-device ASR model, and an on-device NLU intent classifier to determine what the user wants to do.
If it’s a simple request, like checking your heart rate, we handle the entire process on-device, from speech recognition through to the spoken response.
That means we can process the request even without an internet connection.
But if the user asks an open-ended question—like “What should I do about lactic acid buildup in my muscles?” or “Who are this year’s top marathon runners?”—only then do we make a cloud API call.
This approach has cut our token costs by more than 92%, which means significant savings for the product.
For users, that means very low latency and a product that still works offline.
So, to sum up, our company is dedicated to providing on-device AI solutions and SDKs.
All our models and inference engines are open source.
We’d also love for you to check out our GitHub and our models on Hugging Face.
Just search for “Edge 0” to find our inference engine, SDK, and models. You can also scan the QR code in the top right to follow our video channel.
Ultimately, our goal is to make your hardware think by equipping it with on-device AI models. Thank you, everyone.
Thank you.
For um Alex
sharing.
Thank you, Alex, for sharing.

## 原文 Original

嗯， so next speaker is Alex, um, from the Auto Arc.
So let's welcome, 呃，下一位是来自 Auto Arc 的 Alex，啊，大家欢迎。
OK，直接用上面的，上面也有个话筒。
OK 好，谢谢大家。
呃，我叫 Alex，呃，我是来自无界方舟 Auto Arc 的 CTO，呃，我们公司是一家致力于做端侧 AI 模型的公司，
然后今天很高兴能在这个舞台能给大家分享我们在端侧模型和端侧 AI 这一块所做的一些工作和我们的一些思考。
好，我我今天会从这三个部分来讲一下我的内容，呃，首先我们会看一下为什么现在的智能硬件需要端侧 AI，
就端侧模型能够为咱们解决什么样的问题。
第二块的话会分享一下我们在端侧 AI 这块所做的一些工作，呃，
以及我们所开源的解决方案 SDK 和各种各样的模型能够为咱们的开发者带来哪些助力，让我们能开发出更多更好玩、更有意思的一些产品。
然后最后呢，我会通过一个案例来简单分享一下通过端侧 AI 能够为咱们的开发带来哪些实际的好处。
好，我们首先来看一下第一部分。
呃，为什么智能硬件需要端侧 AI 呢？
呃，或者说为什么我们不直接使用云端的 API 呢？
呃，相信在座的有不少听众啊，应该是自己做过智能硬件或者智能软件的一些产品，或者说 personal agent 的一些产品啊，
比如说我们在做一款智能眼镜、智能耳机，或者说一款软件的时候，我们通常的做法是，
当我完成这款硬件的开发之后呢，我们会选择调用云端大厂的一个 API，无论是音视频模型的 API 还是大语言模型的一个 API。
那通过这种方式呢，能够为我们的产品带来包括 AI 对话啊、智能体的一些应用，
包括会议纪要、智能转录等各种各样的一些需求。但是呢，通过这种调用云端 API 的形式，会带来哪些缺点呢？
我们来看一下。
好，首先我们来看一下成本方面。
那假设我们现在做了一款智能硬件，它非常的成功，
它的年销量达到了 100 万台，同时呢，咱们的用户它的粘性又非常好，它每天能够跟 AI 对话、
交互 20 次以上。
那么根据我们现在能拿到的公开的大厂的 API token 的成本呢，我们可以轻松的算出来，如果说一款年销 100 万台的设备，
并且每天每个用户交互 20 次的话，它的年成本可以轻松达到，
呃，10 亿元。
那么这就会带来一个非常尴尬的一个情况，就是说，呃，我们用产品的时候呢，我们的产品销量越高，我们反而越赔钱。
这是现在很多做 AI 应用公司所面临的一个困境。
那第二点呢，就是可用性了，
就是如果说我们一罐产品依赖云端 API 的形式来完成的话呢，那也就意味着它必须要在网络环境稳定的情况下去使用。
如果说一旦遇到断网和无网的环境，我们整个的核心体验会迅速下降，甚至于达到不可用的情况。
那么这一对于我们用户体验的延续来说是非常难以接受的。
第三点呢，就是隐私的问题。
啊，随着现在咱们 AI 的功能在普通消费者这边的渗透率越来越高，我们会发现呢，
就是用户对于隐私的关注也越来越强。
当然在日常生活过程中，咱们跟 AI 进行对话的时候，可能觉得还好，但是在一旦到了职场，
比如说像咱们的医疗、投资、法律这些场景，呃，我们核心的录音，呃，视频，核心的数据结论文件等，
一旦调用云端 API，这也就意味着你的数据会迅速的传递给我们的模型的 provider，从而带来数据的泄露。
那么在这些情况下，如果咱们做的一款产品是专门 target 这些，呃，非常专业的，呃，工作领域的话，你就会很快的遇到合规的问题。
那么，呃，端侧 AI 呢，就是很好的解决这件事情的一个方法。所谓什么是端侧 AI 呢？
我们简单给出一个定义。
啊，端侧 AI 它其实指的就是说在咱们的硬件本身上利用这个硬件本体的算力去运行咱们的模型，
从而完全避免对云端 API 的一个调用。
利用端侧 AI 呢，它带来的优势是显而易见的。
啊，首先就是及时响应，因为我们的整个模型是跑在我们的硬件本体上的，
这也就意味着我们可以做到所有的 AI 功能在毫秒级别的响应。
啊，而无需通过云端去调用云端的 API，自然也不会受到云端网络波动的影响。
那其次呢，就是可用性。
如果咱们的产品在无网弱网的环境下，通过调用云端模型的话呢，它自然就不会遇到任何体验方面的一些问题。
那无论是在高铁、飞机、电梯以及各种弱网无网的环境，它的 AI 的功能体验都可以得以延续。
那第三点呢，就是隐私了，这个很好理解，因为我们所有的核心数据都在我们的设备本身上去完成。
那么我们的核心的隐私数据是不出域的，这自然而然就带来了它的一个优势。
好，最后呢，就是零成本了，因为我们的模型不需要调用云端的 API，那自然就不会带来任何 token 的一个成本。
从行业趋势来看呢，大家其实也可以发现啊，现在云端的端侧 AI 已经出现了一个爆发的趋势。
一方面呢，随着咱们模型本身的尺寸和架构和训练方法在持续升级，1B 到 7B 这个规模的模型，它的智力水平也持续进步，
基本上已经能够接近前几年旗舰大模型的一个水平。
那第二呢，随着咱们芯片本身的算力也在加强，我们有越来越多的嵌入式芯片和手机芯片开始带上 NPU，
我们的算力也从零点几个 tops 到 1 tops、10 tops，甚至几百几千 tops，
这天然为我们的端侧模型的部署和运行创造了非常良好的一个条件。
当然在呃，部署端侧模型的时候也不完全是免费的，对于一款智能硬件而言，
它天然会受到包括内存啊、电量、续航各方面的一些限制，这天然阻碍了我们把无脑把最大的模型放到我们的硬件上去。
其次呢，就是我们每一个平台，像以前我们做云端模型的时候，我们通常只需要适配像 NVIDIA 的 CUDA 生态，
或者说像华为这种国产卡的算力新算力生态就可以了。
但是在端侧，我们有各种各样的一些平台，
比如像 FreeRTOS、Arm、Linux 啊、ESP32 啊、iOS、Android，各种各样的一些平台，
每一个平台每一个编程语言都需要重新去写这个端侧模型的部署逻辑。对于工程化来说是极大的一个成本。
当然，虽然存在这些问题啊，我们依然认为端侧 AI 是我们接下来发展的一个重心，
也也是我们接下来 AI 模型和 AI 产品发展的一个重心。
那么接下来我们就来简单看一下呃，
端侧 AI 如何能够实现，以及如何把智能能放到我们的硬件里面去。
那么在这一趴呢，我会简单介绍一下我们公司在这一块推出的一些产品和一些开源的模型和 SDK，希望能帮助到咱们的开发者。
好，首先呢，我们会把现在所有的硬件根据它的算力和资源水平呢，其实可以分为小算力设备、中算力设备和大算力设备这三档。
那分别对应的各种各样的形态，包括智能眼镜、耳机、手机、平板，以及到咱们的电脑、台式机和智能座舱。
那不同的场景呢，它的算力配置不同，它所需的模型的智能水平也不同。
那我们会发现呢，其实极大多数公司他们都局限在理论和 demo 的阶段，然后部分公司呢，开始触及到了大算力设备的端侧模型。
那我们呢，其实上是为各个尺寸、
各个算力配置的硬件都有完善的模型的一个提供，并且是全开源的。
好，我们首先呢，就来看一下小算力设备啊。
所谓小算力设备呢，通常指的就是包括咱们的智能眼镜、耳机以及小型的 AI 陪伴机器人。
这种场景呢，它的算力和硬件配置本身不强，但它所主打的场景呢，就是 AI 实时交互。
那所需要的就是包括 AI 的音视频对话，以及能完成一些非常简单的一些指令。
那么在这一块呢，我们其实主要推出的是包括我们的音视频模型。
你能满足咱们 AI 智能交互的一个需求。
那么接下来呢，我就能简单 demo 一下我们在小算力设备这块 AI 音视频模型的一个效果。
He knows that, but he's broke, he's so stacked that he knows when he goes back to this mobile home, that's when it's back to the.
那大家可以看到我们的音频模型呢，主要是 SR 语音转录模型和 TTS 语音合成模型。
它可以实现非常快速的语音识别啊，专业的术语的识别。
同时呢，能实现非常拟真的情感的合成。好像无论我怎么做，都没办法拉近我们。
我实在没办法不介意。
어떻게?
那包括多语言的合成都是没问题的。
ロードは最後の問題。
Den ganzen Tag laberst du ohne Ende.
我们这些模型呢，最小的尺寸只到 0.1B，可以完全满足端侧的需求。
同时呢，它的整个模型的效果，无论是语音转录的效果和语音智能合成的效果，都能完全达成云端模型的一个效果，并且是可以在端侧啊，无限的去做使用的。
那么对于一款 AI 智能硬件而言，无论是智能眼镜还是智能耳机，除了模型之外呢，
整个全双工的 AI 可打断的对话链路也是非常大的工程成本。
那么在这一块呢，为了给咱们开发者去做助力呢，我们也提供了一套全套的一站式 AI 交互开发套件。
我们把它叫做 EVA SDK，通过 EVA SDK 呢，你能获得的能力包括 3A 的算法，
包括音频的降噪、回声消除、人声的智能加强，包括全双工的 AI 对话的链路啊。
同时集成咱们的各种各样的端侧模型，能够实现快速的一个 AI 交互的一个实现。
同时呢，在这一块呢，
啊，无论你是哪种形态的硬件，无论是智能眼镜、智能耳机、可穿戴设备还是 IoT 嵌入式设备，你都可以用我们的 SDK 去实现。
对于各种各样的平台，像 ESP32、Linux、iOS、Android、Windows、Mac，
我们都有对应平台的 SDK 的实现，可以帮助你快速的一个接入啊。
当然我们也知道，现在有很多的工程师呢，开始使用 Vibe Coding 的形式去做开发啊，
无论是使用 Claude Code、Codex 还是 WorkBuddy，那么我们为了去适配这样一种开发模式呢，
我们也提供了对应的 AI 原生的 Agent Skill。
大家只需要通过一行命令，
就可以快速的把我们的 Skill 安装到你所喜欢的 Vibe Coding 的工具里面去，由 Agent 帮助你完成我们端侧模型和 EVA SDK 的一个快速接入。
好，第二块呢，叫做中算力设备。
所谓中算力设备呢，指的就是咱们的手机和平板。
那么这类产品呢，它们通常会有更高的一个配置，所以它所需要的呢，就是更强的一个模型的智能水平。
对于这样的形态的产品而言，我们通常会 target 的场景是 Personal Agent 以及我们的手机智能体。
就像最近刚刚发布的 iPhone Intelligence，或者像咱们国内的小爱同学等等，都是属于这样子的场景。
那么这样的场景而言呢，它需要的是更强的模型，能够满足手机上一定复杂类的一些任务的一些自动化的调用。
那么在这一块呢，我就想给大家 demo 一下我们在手机及中中算力设备上所提供的端侧模型。
对，大家可以看一下我们在这一块主打的是 35B 的 MOE 大模大语言模型。
这个模型是完全开源，并且在端侧能运行的。
我们通过推理引擎和模型的协同加速呢，我们成功实现了在 iPhone 16 Pro 上以最高 2G 的内存，
即可以运行 35B 的 MOE 大模型啊。
大家可以看一下这个录屏的右上角，它是打开飞行模式的，就是完全不调用任何网络，并且呢，它的整个录屏是不做任何加速的，是真机录屏的一个效果。
那通过 35B 的 MOE 大模型呢，它可以实现远超咱们端侧 4B、8B 和 10B 这种级别模型的智能水平，
可以完全满足咱们手机智能体的一些需求。
那像一些工作流的调用、风 use、computer use 以及我们的工具和智能体的调用，都完全不在没有问题。
那同样呢，我们这个 MOE 大模型，它本身也是支持多语言的。
我们现在的推理引擎呢，已经完全做了开源。
我们兼容了包括 iOS、Android、Windows、Mac 等各种各样的平台，
每一个平台上都有对应的开源代码、推理引擎和对应的 App，可以通过一键安装 App，即可以在离线的形式使用咱们的端侧模型。
好，大家可能会好奇啊，一个 35B 的 MOE 大模型怎么可能在端侧这么小的内存跑起来呢？
那事实上我们在这一块做了非常多的一些工作。
首先呢，
这是在模型这一块，我们主打的是 MOE 大模型。为什么呢？
是因为 35B 它的大模型，它的参数量会远远超过咱们手机和平板的内存，它是不可能完全放进来的。
而 MOE 大模型呢，它是一个稀疏模型架构，这也就意味着我们在做每一次推理的时候呢，
其实我们真正所激活的参数只有 3% 到 10%。
通过我们把活跃的参数加载到内存里面，从而能够突破我们这个模型部署的内存墙。
同时呢，在这一块也不是说简单的把活跃的参数放到内存就可以了。
有一个很严重的问题就是说，我们 MOE 大模型在做每一个 Token 解码的时候，
它下一个 Token 和这个 Token 所需的参数有可能完全不一样。
那么如果说我们在每一次 Token 解码的时候，
再把我们的参数从 SSD 加载到内存，我们的整个的解码速度会非常慢，有可能会达到好几秒吐一个 Token，
这显然是不满足咱们实际使用需求的。
那么就为了解决这一点呢，我们也创新性的提出了 pre-router，就是一个参数的预加载技术，
通过预训练的一个模块加载到我们的 LM 里面去，让我们的 LM 在每一座一个 Token 推理的时候，
我们可以实时的去预测下一个 Token 下下个 Token 和后面几个 Token 所需要的专家参数，
并且把这些参数通过后台异步的形式加载到我们的内存，从而当我们在解码每一个 Token 的时候，
它相关的参数已经准备好了。
通过这种形式，我们能实现数量级别的解码速度的提升，从而才能达成刚刚大家看见的录屏里面非常惊艳的一个效果。
好，呃，最后来看一下大算力设备。
所谓大算力设备呢，通常指的就是咱们的笔记本，比如说带独显的 Windows 笔记本、MacBook Pro、Mac mini、Mac Studio 啊，
或者像呃带独显的台式机这样的啊硬件设备。
对于这样的硬件设备而言呢，主打的需求就是 Vibe Coding 啊，
相信在座有非常多的工程师和产品经理已经开始用 Vibe Coding 去提升自己的工作流啊，提升自己的效率。但是呢，Token 的成本是非常大的一个问题。
那么在这一块呢，我们也是第一次发布啊一个 preview，就是我们即将开源 150B 的端侧 MOE 多模态大模型。
它可以实现最低 18 到 24G 的内存调内存占用，并且在咱们的笔记本、台式机和 MacBook 上都可以很好的运行，
能够实现最高轻松实现超过 1,000 的 profile 的 Token 的每秒的速度和超过 100 的解码的速度。
那通过端侧的 Vibe Coding 大模型，你能做什么事情呢？
那事实上它的智能水平接近 Flash 类模型的水平，那可以轻松实现包括像视频制作啊、软件开发啊和 computer use 调用 Blender 去做 3D 建模。
啊，这些场景都是可以通过我们的端侧模型，在你自己的笔记本和电脑上去完成的，不需要调用云端 API，也不会有任何 Token 费用。
那前面大家看到的所有的模型啊和所有的推理引擎，我们全部做了开源。
我们也非常高兴看到了整个开源社区给我们的一些反馈。
目前呢，我们的模型在开源社区的 leaderboard 上，
像我们的音频模型已经实现了啊 top one sota 的地位，并且呢，
我们多次登顶了 Hugging Face 的 training 搒单啊和首页推荐。我们的开源引擎呢，也实现了超过 1,500 万次的一个下载量。
好，
总体来说呢，就是我们目的就是为给大家提供全球领先的端侧 AI 模型。我们所有的引擎和模型都开源，所以非常欢迎大家去做一个试用。
啊，最后呢，我非常快速的拿一个案例来讲一下端侧 AI 能带来的一些好处。
那么在这一块呢，有一个我们现在跟韶音有合作的一款 AI 智能运动耳机，它配备了 AI 智能体，所以说呢，
你戴上这个耳机之后呢，你就可以通过唤醒词、唤醒智能体，实现 AI 对话、快捷指令调用等各种各样的一些功能。
好，我们首先从产品的角度来看一下一款运动耳机的用户，
它可能会问些什么样的问题。
那大家在这个 PPT 里面可以看到啊，
这些词它的文字越大，这也就意味着用户问的频次越高。
那么你会发现呢，其实大部分用户他们在问问题的时候呢，他的意图都局限在切割、调整音量、
查询我的心率、查询我的步频等等这些需求。
那这些需求如果通过调用云端 API 的形式呢，它的延迟很高，同时呢，一旦断网就不可用。
那我们是怎么解决这个问题的呢？
那事实上大家可以看到啊，当我们的用户佩戴这款耳机之后，
我们通过端侧的商业算法 VAD 端侧的 ASR 模型和端侧的 NLU 意图分类模块，会去判断用户的意图。
如果用户是一个非常简单的意图，比如说查询我的心率，我们会由我们的全端侧链路，由 ASR 到 TTS 播报，
并呃实现一个无网状态下的一个一个推理。
那如果用户是一个开放式问答，比如说肌肉乳酸堆积怎么办，今年的马拉松健将有哪些人，它才会发起一次云端调用。
那通过这种形式呢，我们实现了高于 92% 的 Token 成本的降低，这对于一款产品而言就意味着你能节约更多钱。
最终用户体验到的就是延迟非常低，断网环境下也可以用。
好，总结一下就是我们公司呢，是致力于给大家提供端侧 AI 解决方案和端侧 SDK。
我们所有的模型、推理引擎全部开源，
也非常欢迎大家去关注我们的 GitHub 和 Hugging Hugging Face 的模型搒单啊，
只要搜索 Edge 0 就可以搜到我们的推理引擎 SDK 和我们的模型啊，也我们右上角是我们的视频号，也非常欢迎大家扫码关注。
啊，我们最终我们的目的呢，就是让你的硬件学会思考，让你的硬件配备所有的端侧模型啊，谢谢大家。
Thank you.
For um Alex
sharing.
谢谢 Alex 的分享。
