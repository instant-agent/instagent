# 团队同时驱动一群Agent，记忆与判断怎么分工？
# Memory Engineering, RSI and Team Knowledge Layer

讲者 Speaker：Siwei Gu
时间 Time：2026-11-06 17:02–17:23（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

那下面我们有请古思维来给我们讲解一下 Memory Engineering 。它是 Knowledge Labs 的联合创始人兼 CEO。
请大家欢迎。
谢谢。
呃，大家好，非常开心跟大家分享我们，呃，做了很多跟上下文和，呃，Knowledge Layer 的工作，然后，
呃，我们是 Knowledge Labs 。
嗯，我先从这个，呃，这个问题说起，这个是叫，呃，
呃，Artemis 是、是那个 NASA 的一个最近的一个，又再一次登月的一个项目。
然后大家如果关注的话，会注意到一个有意思的事情，就是他们，呃，50 年之后再次登月中有很多挑战，其中有一个非常非常，呃，
重要的一个工作是他们在，呃，材料上的一个，呃，
呃，一个很、很有意思的一个工作，但是他们花了很多很多的 effort，但是实际上，
嗯，他们在50 年之、之前已经完完全全地，呃，解决过这个问题，只是他们，呃，现在完全、完全就是这件事情已经忘掉了。
那我们把这个事情如果在一个 organization 里边，我们叫，呃，组织遗忘，
那如果是我们日常大家很熟悉的你，呃，跳跃在不同的 AI session，不同的 AI agents 之间的话，
我们也经常会遇到这样很恼火的事情。
然后，我们团队从25 年开始就一直在尝试做这样的，呃，脏活累活。
嗯，然后我们构建了一些，呃，Knowledge Layer 的，呃，的产品，然后大家如果、如果、如果关注 Graph 和开源社区，
可能会注意到我们很活跃做了一些分享，
叫作“知识图谱”。
然后我们这个产品，呃，最后到进展到今天，呃，它已经，呃，变得还是比较复杂的。
然后，比较有意思的一点就是，如果我们对比，呃，我们所构建的这个 Memory System 和实际上人们在，呃，生物脑，
呃，科学上的研究，会发现，呃，很大程度上我们是有很好的一个对应关系的。
然后当然你会发现我们，呃，硅基跟碳基的这个系统，呃，它、它是有系统的对应，然后但它的，嗯，但是它所面临的挑战类似，
但是它们之间的比重是不太一样的，它们之间的，呃，面临的一些约束是不太一样的。
对，大家可以看，比如说那个 Working Memory 它其实是，就是我们人脑，呃，可能在一个时间内，
你同时做几件事情，很简短的一个上下文，非常、非常，呃，
最、最小、最快的那部分 cache 里保留的这个结构。那我们在系统里也有类似的设计。
具、
具、呃，这是其中的一个例子。
然后，
呃，那现在 memory 其实已经是一个非常非常商品化的，呃，agent memory 的话，
商品化的一个事情，然后大家已经有非常非常多的探索，然后我们做得非常非常早，然后如果大家感兴趣的话，可以看到我们，呃，
之前做过一个非常完整的关于 Memory Engineering 的工作，然后今天，呃，在我的这个 session 里，
我只有第一部分会讲这个，我就很快地略过。大家如果感兴趣的话，可以找到我们之前的一些分享和以前的 blog。
嗯，那我会，嗯，
我会介绍“记忆工程”。
就是五、五个，呃，方面吧。
第一个其实就是我们，呃，如果大家留意刚才那个图的话，就是我们，呃，在 memory 里边，我们会存比较 raw 的这种 trace 或者是，呃，
thread 的这个 trajectory，也会有一些中间态的处理的 memory，比如说 semantic memory 。
那我们
在存储语义记忆的时候……
时候，其实是一个非常重要的一个问题，就是我们到底哪些，呃，哪些东西值得被我们，呃，蒸馏，
distill 成为 semantic memory 。
然后实际上，呃，
简单来说的话，就是，呃，
你不太能真的知道你在6个月之后还有哪些被升华过、被、被，呃，蒸馏的知识值得被再、再记录。
所以对于我们的最、最终的实践，简单来说就是，我们，呃，我们在系统的，我们最早的版本的系统里就决定把所有的 trace trajectory，呃，
作为这个，呃， episodic memory 把它完全地存储。
然后我们在决定是否要，呃，记录的时候，做了很多有意思的这个尝试。
然后比如说我、我在，呃，三四月份的时候，我还分享过我们当时的一个方法是用一个小的模型，用很简单的客制的一个 prompt 去，呃，
做了一个，呃， try age 。
然后比较有意思的是，就是当我们有这个，呃，像 JVLAC 的工作的话，这个事情就变得更有意思。对，然后详细的话，大家可以看我们做过的一些公开的分享。
然后第二个就是，这个就比较、比较，
呃， straightforward ，就是，呃，本身我们的 memory 系统在一定程度上，
它是一个检索系统，也就是检索器。
然后，
呃，当然我们后、我后边会介绍一下，就是如果我们只做成 retrieve，呃，based 的话，会有很大的问题。
但当我们想，呃，构建一个真的，呃，能够、能够，呃， enable 你各种各样的 agent 场景的 memory 的时候，呃，这个工作也是蛮枯燥和复杂的。
呃，简单来说的话，就是我、我们要、我们要对 fast path 里边做很多很多，呃，面向我们，呃，
memory nature 的一些结构的设计和 retrieval 的一些 waiting 和一些策略的调优。
那后边我就是提到所谓的 RSI 的工作的时候，也会提到我们做这个调、调优的一些、一些工作。
呃，然后这个就是一个也是比较，呃，常见的问题，就是我们当我们在构建我们，呃，非常重要的这个，呃，
状态和、和 memory 的时候，呃，这个 temporal 这个 factor 是非常重要的。
那一般来说，这个 memory 系统里边是有至少两个，呃，维度的时间因素的，
一个就是你那个 memory 所涉及的那个 event 本身的时间，其次是这个 memory record 本身，
它被更改和，呃，和创建的时间。
这个因素在很多场景下，我们都可能在系统内部要做 intent 的识别和 filter 的这个填充，也可能直接暴露给，呃，
消费 memory 的 agent，它去 aware 去做相应的这个 leverage。
当然还有就我们前、前面提到 working memory 的机制，它也是能够我们维护了每一天，当时你 focus 的这个 working memory ，那这也是另一个时间维度。
呃，第四个是，呃，就是我们的，就是我们知道，呃，我们想要，呃，
或者说比如说我们用 opposite 点，
让我们的，呃， agent system 非常好地去维护你的状态，其实是一个在很大程度上是可以 work 的一个场景。
但是实际上，
呃，就是 memory 系统并不只是一个 storage 的问题。
呃，我们怎么样保证你所，呃，存储的这些信、信息是被充分，呃， correlated ，充分 maintained ，
保证它的健康性。
比如说你同样的一个话题，它在不同的 topic 和不同的时间点有很多的眼睛的脉络，那如果你把它们完完整整地全都存储好，
然后并没有 aware 这种脉络的关系的话，是很有很大的问题。
所以有的时候会造成你在消费这些相关的这个 memory 的时候，如果你没有完整地获得一个它的，呃，最新的版本，
或者是它一个完整的脉络，有的时候它对你还不如没有这样的，呃，这个记忆的这个系统的维护。
当然我觉得应该会有一些能够 relate，就有一些系统它的 memory 做得比较差的话，其实是不如没有的。
那还有一个，这个就是，呃，也 echo 到前面我说，就是我们，呃，无论是人脑还是我们硅基的这种，呃，大脑，
其实都有很多有意思的事情。
这个就是老生常谈，就是我们知道，无论对我们心智健康还是我们系统能够，呃，可用可维护，呃， decay of
你的知识非常重要。
是一个 feature，而不是，而不是一个，
呃，bug。
然后，呃，这里边我们做了很多有意思的尝试吧，然后其中我们其实是有用到，呃，一个叫，呃，
FRS ，呃，的一个、
一个算法，它其实是本来是帮助我们抽卡记，呃，记录，就是，呃，记忆单词的一个方式。
然后我们找到了一种方式能够收集我们在 leverage ，呃，memory 时候的一个 feedback ，
就做到一个有点像推荐系统一样的机制，然后去，
呃，辅助我们做这个 decay 的这个，呃，的一个计算。
然后有、有，其实我在另一，就是我们前面提到那个、那个分享有个完整版的分享。
对，然后最后，嗯，
呃，这个是我们就是大概我们系统现在里边长的样子，所以它最后会成为一个 super graph 。
我们可以看到有、
有很多的这个，呃，spectrum，
它是在我们所有的我们需要关心的这个上下文中，不同层面的事情。
然后它们其实在一整张 graph 中。
然后当你需要不同的情况的时候，你是可以从不同的维度去了解它。
比如我有、有一个层面没有画进来，我们就还有一个 identity graph ，
它能够获得你整个个人或者是 organization 里边所有的 agent card 和你的 human ，
它们之间的各种各样的关系，和以及和这些上下文之间的关系。
那，呃，你可以按照某一个切片去使用，也可以，呃，
把所有的抽象提供给 agent，让它在整个 super graph 中，
呃，自由地去探索。
然后这里边会有很多，由于它跟我们，呃，呃，
碳基的这个大脑的工作方式是一致的，所以实际上它是非常符合这个我们要维护知识的本质的。所以我们在这个上面是可以看到非常非常好的效果的。对。
嗯，哦，最后一点就是我们想提一下，就是这个想引出我们后边，嗯，RSI 的工作。
呃，我们浓缩了好几个事情在这一个一页上，就是首先就是，呃，如果大家在做 memory system 的话，你，呃，
我们会很自然地会拿一些 benchmark 的一些工作来，呃，帮助我们优化和 evaluate 我们自己的工作。
那但是，呃，在我们看来，这个
你要怎么……呃，不断演进？
你的记忆也是我们经常……
呃，跟别人分享的时候被问到的一个问题。
呃，那第一个问题就是，呃， benchmark 这件事情，我们是可以要充分利用的，但是我们不能把它当作全部。
呃，简单来说的话，就比如说大部分的所有的这种，呃，
哪怕是针对 agent 已经设计过的这种 memory 的 benchmark ，
它其实都是 retrieval based 的。
而实际上在 real world 的情况下，我们知道，嗯，很多你真的想要充分地利用你复杂的，呃，
拉满、拉满的设计和累积的这种 memory 系统的时候，你是在很多维度它都不是 retrieval based 的。
你需要精心地 structure 设计你的不同维度的上下文，
然后跟你的各种各样的 harmony harness 充分地有 integration ，
然后它们之间的那些交互和
消耗资源的那些……
ipeline ，呃，大部分其实都不是，呃， retrieval based 。
所以那个是非常，呃，非常 biased 的一个、一个工作。
但是如果你的 memory system 跑一个基本的 benchmark ，分、
分数如果很低的话，那你确实可以借鉴它，做一些看看哪里有一些滴水的果实丢掉了。
那接下来回到这个问题：你要如何……呃……
演进，呃，呃，评估。
your memory system ，然后我们在，呃，今年的你春天之前的，呃，十几个月，
我们的做法一直是我们维护了系统里边四五十个不同维度的
关于记忆整合……
idation 啊，什么 distillation 等，
呃，还有 knowledge, 呃， memory
实体图谱的扩展……
raction 等等不同、不同的任务的维度的 evaluation 。
然后我们其实是用比较笨的方法，用我们真实的数据和用户的反馈，我们自己每一点点地去构造不同的，呃，这个，
呃， benchmark ，然后我们自己去用几乎
很多环节都需要专家参与。
的方式，用比较启发式的方式去一点点优化。
当然，呃，我们、我们这个工作还是蛮有经验的，所以效果还是非常非常好的。
对，但是这件事情在，呃，今年四月份的时候开始变了，也开始就是产生了变化，就是蛮有意思的。
然后这就引出来我们第二部分的 topic ，就是，呃，我们蹭了一个，呃，一个 buzzword RSI，
但是这个是我们真的，呃，在我们日常的工作中，我们并不是 offer RSI 给我们的客户。
我们在我们日常每天的，呃，团队的工作中，自己走到了，呃，
RSI lack 的这样的一种，呃，范式。
然后，
呃，在我们看来就是 RSI 这类问题，呃，
它，呃，可以被 categorize 成，呃，几种。
那一个非常非常，呃，对我们来说最大的一个区别就是，呃，你是一个完全闭环的 full loop ，呃， ful
一个专家参与的闭环，呃……
这样的任务还是一个，呃，
半闭环的。
一会儿我会稍微介绍一下我们就是这个里边一些细节。
呃，这里边我就想，呃，给大家，呃，就比一下。
刚才那一、那、那一页我没有很，
就是很清楚地，呃，
展开，但是大家可以看到就是我提到了 Google 那个，呃， Alpha evolve 的那个，
就是在 Blog 上做了一些工作。
啊，这里就很有意思是比较一个我们亲身的经历，这个上面是一九年的时候，我当时，呃，
为了准备 MWC 做的一个在 Ohmstack 上做的一个优化的一个工作，当然用的是，
呃，上一代的、的，
呃，就是优化的方法，就是 BAS 优化是一个统计的一种方法，它是帮助我们把一个，呃，
复杂的系统作为黑盒，然后你在一个多维的空间中，以一个相对来说比较高效的，又不需要领域知识 evolve 的一种方法，能找到，呃，
一个很好的，呃，一个、一个、一个、一个、一个向量，然后能够反映你的这个系统的优化程度。
然后下边，呃，然后下边就是最、最近就是，呃，
这已经二五年，就是 Google 他们，
呃，就是做了完全类似的目标，他们是在他们内部的所有的 infra infrastructure 上做这个调优。
呃，但是这个区别就是他们由于他们所有中间的 trajectory ，呃，
甚至他们定义的，呃， environment 的优化和可观测性的优化，所有的工作，呃，都是 human readable 的。
所以这两个工作变得特别不一样。
啊，时间有限，哈，我没有控制好，后边我就快速地给大家过一下。
就基本上说，这是一个开源项目，然后我在四月份的时候，这是我一个个人的开源项目，我在做这个项目的时候，刚好是，呃，
Opus 4.8 和 GPT-5.4 的时候，我在，呃，构建这样一个，嗯，那个时候像，呃，呃，Warp 还没有开源，
我自己在一个，我自己加，呃，家、家庭旅行的时候构建了一个，呃，带有非常优雅的，带有 Copilot 的一个、一个，
呃， terminal 的 simulator 环境，
使得我让这个 terminal 的这个 assistant ，它可以充分地理解我所有的 pan, tabs ，然后，
以及如果内部有各种各样的 teamworks ，然后
通过 TeamWorks 建立 SSH 连接。
，然后里边再嵌套，呃，比如说 Cloud Code 这样 TUI ，我让我的这个 agent ，呃，
harness 能够完完全全地理解整个环境，然后做各种各样的任务。
然后我当时就是在我休假的期间，就，嗯，比较有意思就是我独、独自地发，就是走到了一个，呃，
自动化研究
的方法，因为后来 auto research 方法被发出来。
然后有意思的是，就这个工作我其实在之前的一个、一个，呃，大会上分享过，
然后九月份的时候 Anthropic 它发了一个，就是跟我这个工作方法完完全全一样的一个、一个、一个 Blog，
大家，呃，如果，呃，刚好没有看到可以去看一下。
然后时间有限的话，就是我就快速地过一下。
就是，呃，这个事情，啊，回到，呃，经过那个时间点之后，后来我们内部 memory system ，
就是因为 harness 和模型到了 GPT-5.4 那个时间点之后，
其实，呃， semi,
呃， closed loop 的这种，呃，
self-improvement 的这种，呃，复杂的系统优化的工作，它就完全是成为可能了。
然后从那之后，这大大地改变了我们做 memory system 的一个、一个方式。
然后时间有限，我就不完全去讲。
我就快速地讲第三部分，第三部分就是说，呃，就是在我们的，
呃，在我们团队的工作环境里，和我们一些比较，呃，
AI native 的我们的客户的工作中，就我们发现我们很大的工作的，呃，一部分形式是我们叫 dark
办公室，就是像“黑灯工厂”那样……
tory 一样没有人的，但是，
呃，是在我们这种，呃， agentic 的方式的环境下，就是你的，呃，晚上的十二个小时和周末的四十八个小时，
我们团队里面的工作的产出是非，还是依然是非常大的。
而这里边，
呃，这里边很多很多任务是 RSI lack 那种，而且是 semi ，就是我前面没有提到，
就是这种半闭环的研究……
SI lack 的工作，我们认为是目前最值得我们去研究，而且也是我们真实世界工作中，
嗯，最主要的一种范式。
就是，呃，而这种 semi-loop 的，呃，核心就在于它的 verification 的环节，是不能完全 decouple human 的。
然后我们可以一点点地让 human 的这个 in the loop 的程度趋向于小，但是你大概还是要，
嗯，batch 的方式去 steer 去，嗯，去 verify ，呃，去用你的 taste 和你的实际的 judgment 去、去做这个工作。
然后在我们看来和我们的探索中，
这里边最最，呃，一个非常非常重要的一个环节就是怎么能够让我们的团队的智慧帮助在这里边，呃，去
尽量解耦，
呃， expert 或者是让晚上这个工作能够尽量地 move forward 。
然后时间关系我就不展开说了，对，我们做了很多的工作，其中包括我们尝试，我们构建了一个 team harness 的，
呃， memory system 。
我们，我们在前面的这里边大家感兴趣可以去看，呃，我们定义一个叫 new corp 的，呃， dot ，
呃， CO 的一个 reference 的一个公司的工作方式，我们定义了四种 level 的，就是一个团队
上下文的延续性。
ity 的一个，就连，上下文连续性的级别。
我们给出了不同的参考的方式，我们自己的时间来看，L3 和 L4 就给我们带来了很多很多，呃， aha moment 。
然后在这个基础之上的话，这个是我今天第一次分享我们的探，我们的研究的工作，
我们跟 Cornell 大学的一个年轻的 researcher ，我们做了不少的实验。
我们第一个尝试就是说能不能把
团队，呃，团队……
呃， context 的这些，呃，团队的智慧，呃，一定程度上内化到你的参数模型中，然后我们试了不同不同、不同的，呃，
九个不同的场景，有的是能不能在人离开 loop 的时候往前推一点，有的是能不能帮助你更好地去，呃，
呃，找到应该对的 agent 或人等等等等。
然后我们也可能就是比较有意思的是，我们发现这里边只有九，我们做了不同的九个不同的实验，只有三个情况是有收益的。
而这三个实验的方向其实是，嗯，
其实是没有，就是我们后边做的一个方式。
就我们发现我们把 team harness 做相应的，呃， comply ，就是相应的编译，
使得它更好地被 harness 去 leverage 。
然后，呃，去跟 harness 做好结合，它的效果反而更好。
然后在很多其他的场景里，效果也更好。
对，时间关系我就不起、不展开。
对，呃，然后就上个月那个 CMU 他们做了一个，有一个 paper ，
就叫，呃， harness adapter ，这个名字起得非常好。
我、
我们发现我们的工作和他们的那个，但是他们不是 for ，呃， team context ，然后是一脉相承的，
非常有意思。
所以我们也用了同样的词，就有点像，呃， module adapter 一样。
我们，我们发现最好的方式是 keep context 以、以这个，嗯， har
通过业务适配器的方式加以利用。
嗯，对，然后时间关系就，嗯，不、不展开了，就是。
然后快速地介绍最后就是，嗯，上边那个 manifesto 是我们对 team,
team context 怎么、怎么去在团队， AI native 团队里怎么去 leverage 的一些，呃，
详细的介绍。
然后最上面是我们这个 slides 的这个 HTML 的版本。
然后最下面是我前面没有提到，我们为了更好地处理上下文，我们专门做了一个，呃， context native 的一个，呃，
这个数据库叫 HowDB，是开源的。
大家感兴趣就可以看一下。
然后前面我提到我们自己自发找到 RSI lack 工作方式的第一个项目，那个 con 也是开源的。
它所有中间的，呃，优化和收敛的方式的记录也都是开放的。对，然后大家可以在推特上找到我。嗯，感谢大家。

## English

Next, please welcome Gu Siwei, co-founder and CEO of Knowledge Labs, to talk about memory engineering.
Please give them a warm welcome.
Thank you.
Hi, everyone. I’m really excited to share the work we’ve been doing on context and the knowledge layer, and…
We’re Knowledge Labs.
Let me start with this question. It’s called…
Artemis is NASA’s recent program to return to the Moon.
If you’ve been following it, you may have noticed something interesting: returning to the Moon after 50 years presents a lot of challenges, and one of them is especially…
One particularly important area of work is the materials they’re using…
It’s a really interesting area, and they’ve put a tremendous amount of effort into it, but in fact…
They’d actually solved this problem completely 50 years ago. It’s just that, by now, the knowledge has been completely lost.
In an organization, we call this “organizational forgetting.”
And in the more familiar case of switching between different AI sessions or AI agents…
We often run into the same frustrating problem.
Since 2025, our team has been trying to do this kind of unglamorous, labor-intensive work.
We’ve built some Knowledge Layer products, and if you follow the graph and open-source communities…
You may have noticed that we’ve been quite active in sharing what we’ve learned.
叫 Knowledge Map 。
And as our product has evolved to where it is today, it’s become quite complex.
What’s interesting is that if we compare the memory system we’ve built with how memory works in the human brain…
Research suggests that the two correspond quite closely in many ways.
Of course, silicon-based and carbon-based systems have clear parallels, and they face similar challenges.
But the relative importance of those challenges differs, as do some of the constraints the two systems face.
Right. Take working memory, for example: it’s what the human brain can hold at any given moment…
When you’re doing several things at once, you’re working with a very short-lived context…
It’s the information held in the smallest, fastest part of the brain’s cache. We have a similar design in our system.
Specifically…
Specifically, that’s one example.
And then…
Well, memory has become highly commoditized—agent memory, that is…
It’s become something of a commodity, and people have explored it extensively. We started working on it very early, and if you’re interested, you can take a look at our…
We previously did a comprehensive piece of work on memory engineering, and today, in my session…
I’ll only cover this in the first part, so I’ll go through it quickly. If you’re interested, you can check out our earlier talks and blog posts.
So, I’ll…
Memory Engineering 我会介绍
There are, um, five aspects.
First, if you noticed the diagram earlier, we store fairly raw traces in memory, or…
…the trajectory of a thread. We also have some intermediate, processed forms of memory, such as semantic memory.
So, we…
在存 semantic memory 的
At that point, a crucial question is: what information is actually worth distilling?
…into semantic memory.
And in practice, um…
Simply put…
You can’t really know which insights, refined and distilled from what you’ve learned, will still be worth keeping six months from now.
So, in practice, we decided in the earliest version of our system to keep all the trace trajectories…
…storing them in full as episodic memory.
Then we tried a lot of interesting approaches to deciding what to record.
For example, back in March or April, I shared an approach we were using at the time: a small model with a simple custom prompt to…
We tried a triage approach.
And what’s interesting is that with work like JVLAC, this becomes even more interesting. For the details, you can check out some of the talks we’ve given publicly.
And the second point is a bit more…
Uh, straightforward: our memory system itself, to some extent…
它是个 retrieve retrieval system retriever。
And then…
Of course, I’ll explain later why a purely retrieval-based approach has major problems.
But building a memory system that can truly support all kinds of agent use cases is also pretty tedious and complex.
Simply put, we have to do a lot of work in the fast path that’s tailored to our…
…designing structures suited to the nature of memory, and tuning retrieval weights and strategies.
Later, when I talk about the RSI work, I’ll also cover some of the tuning we did.
And this is another fairly common issue: when we’re building this very important…
…state and memory, the temporal factor is extremely important.
Generally speaking, a memory system has at least two temporal dimensions.
One is when the event described by the memory happened; the other is when the memory record itself…
…was created and last modified.
In many cases, we may need to identify the user’s intent and apply filters within the system, or expose these options directly to…
…the agent using the memory, so it’s aware of these time factors and can make use of them accordingly.
And, of course, there’s the working memory mechanism we mentioned earlier. It lets us maintain a record of what you were focused on each day, which adds another temporal dimension.
The fourth point is that we know what we want to…
Or, for example, we could use the opposite approach.
Having our agent system keep track of your state effectively is actually an approach that can work quite well in many cases.
But in practice,
A memory system isn’t just about storage.
How do we ensure that the information we store is properly connected and kept up to date?
And how do we keep it healthy?
For example, the same subject can come up across different topics and at different times, creating many evolving threads of context. If you store every one of them in full,
But if the system isn’t aware of how those threads relate to each other, that’s a serious problem.
So sometimes, when you draw on those memories, if you don’t get the complete, up-to-date picture,
or the full context, the memory system can sometimes do more harm than good.
I think some people can probably relate: if a system handles memory poorly, you’re actually better off without it.
And there’s another point that echoes what I said earlier: whether we’re talking about the human brain or a silicon-based one,
There are actually a lot of interesting things going on in both.
This is a familiar point: whether we’re talking about our mental health or keeping a system usable and maintainable, the decay of…
your, uh, knowledge 是非常重要的，
is a feature, not a…
a bug.
And we’ve tried a lot of interesting things here. One of them involves something called…
FRS, a…
an algorithm originally designed for flashcards to help us remember vocabulary.
Then we found a way to collect feedback when we use memory.
That let us build something a bit like a recommendation system, and then…
use it to help us calculate the rate of memory decay.
And there’s actually a full version of the talk we mentioned earlier.
Right, and finally…
This is roughly what our system looks like now. Ultimately, it forms a supergraph.
We can see that there are…
There are a lot of spectra.
They represent different layers of the context we need to consider.
And they’re all part of a single graph.
Then, depending on what you need, you can explore it from different angles.
For example, there’s one layer I haven’t shown here: we also have an identity graph.
It can pull together all the agent cards and people associated with you or your organization.
It captures the various relationships among them, as well as how they relate to all this context.
So, you can use it as a particular slice, or you can…
Give the agent all these abstractions so it can work across the entire supergraph,
and explore freely.
And there’ll be a lot in here, because it ties in with our…
It works much like the human brain, so it’s well suited to the fundamental task of maintaining knowledge. And we’re seeing really strong results with it. Yeah.
And one last thing we’d like to mention, which leads into our work on RSI.
We’ve packed several ideas into this one slide. First, if you’re building a memory system, you…
Naturally, we draw on benchmark research to help us optimize and evaluate our own work.
But in our view, this…
how do you, 呃， evolve
your, uh, memory 也是我们经常，
One question we were asked when sharing this with others.
The first point is that we should make full use of benchmarks, but we can’t treat them as the whole picture.
Simply put, for example, most of these…
Even memory benchmarks specifically designed for agents…
They’re actually all retrieval-based.
But in the real world, we know that to really make full use of a sophisticated…
…fully developed, carefully designed memory system built up over time, a lot of what you need it to do isn’t retrieval-based.
You need to carefully structure the different dimensions of your context.
And integrate it deeply with all the different parts of your Harmony harness.
And the interactions between them and…
consuming 的那些 p
…the pipelines connecting them—most of that isn’t actually retrieval-based.
So that’s a very, um, very biased piece of work.
But if you run your memory system on a basic benchmark, the score…
If the score is low, you can use the benchmark to spot any low-hanging fruit you’ve missed.
那其次回到 how do you, uh,
evolve, 呃，呃， evaluate
…your memory system. And over the ten-plus months leading up to this spring…
Our approach has been to maintain forty or fifty different dimensions within the system.
关于 memory consol
…things like consolidation and distillation.
Um, and knowledge, um, memory…
的 entity graph 的 ext
…extraction and evaluations across a range of different tasks.
And we actually took a fairly painstaking approach: using real data and user feedback, we built different evaluations ourselves, bit by bit.
Um, benchmarks, and then we used almost…
是很多都是 expert in the loop
…a fairly heuristic approach to optimize it, step by step.
Of course, we had a lot of experience with this kind of work, so the results were very, very good.
Right, but things started to change around April this year, and it was quite interesting.
And that brings us to the second part of our talk. We’re borrowing a buzzword here: RSI.
But in our day-to-day work, we don’t actually offer RSI to our customers.
In our team’s day-to-day work, we found ourselves moving toward…
…a kind of RSI-like paradigm.
And then…
Well, as we see it, problems like RSI…
…can be divided into a few categories.
The biggest distinction for us is whether it’s a completely closed-loop system—a full loop…
ly closed loop 的，呃，一个
…type of task, or whether it’s, um…
…a partially closed-loop one.
I’ll go over some of the details in a moment.
Here, I’d just like to give you a quick comparison.
I didn’t really go over that last slide very carefully.
…very clearly, um…
I didn’t go into it in detail, but you can see that I mentioned Google’s AlphaEvolve…
…which they discussed in a blog post.
What’s interesting here is that we can compare it with something we experienced firsthand. The example at the top is from 2019, when I was, um…
…working on an optimization for Ohmstack in preparation for MWC. Of course, we used…
…um, the previous generation of…
Um, an optimization method called BAS optimization. It’s a statistical approach that helps us take a, um…
…treat a complex system as a black box and search a multidimensional space relatively efficiently, without needing domain knowledge, to find, um…
…a good set of parameter values that reflects how well the system is optimized.
And below that is something much more recent, um…
This was in 2025, when Google…
Um, they had essentially the same goal: tuning all of their internal infrastructure.
But the difference is that they have access to all the intermediate trajectories, um…
Even their work on optimizing the environment and its observability is human-readable.
So these two approaches end up being quite different.
Ah, we’re short on time—I didn’t pace this very well. I’ll go through the rest quickly.
Basically, this is an open-source project—a personal project of mine. When I was working on it back in April, it just so happened that, um…
Around the time of Opus 4.8 and GPT-5.4, I was building something like this. Back then, Warp hadn’t been open-sourced yet.
I built it myself during a family trip—a really elegant tool with a Copilot built in…
Um, a terminal simulator environment.
That let the assistant in the terminal fully understand all my panes and tabs, and then…
And if there were different kinds of teamwork going on within it, then…
SSH over ，呃， teamworks
And nested inside that, you could have a TUI like Claude Code. I made my agent, um…
The harness could fully understand the entire environment and carry out all kinds of tasks.
So I was on vacation at the time, and what’s interesting is that I independently arrived at a, um…
auto research
…method that was later published as the auto-research approach.
Interestingly, I’d actually shared this work at a conference before.
Then, in September, Anthropic published a blog post describing an approach that was exactly the same as mine.
If you haven’t seen it yet, you can check it out.
Since we’re short on time, I’ll go through it quickly.
So, coming back to this—after that point, we went on to develop our internal memory system…
Because by the time the harness and models had reached the GPT-5.4 stage,
Actually, um, semi-
Uh, this kind of closed-loop approach…
…this kind of self-improvement—optimizing a complex system—became entirely possible.
And from then on, it fundamentally changed how we built our memory system.
And since time is limited, I won’t go into all the details.
I’ll quickly move on to the third part, which is about, um, our…
Um, in our team’s work environment, and with some of our more, um…
In our work with AI-native customers, we’ve found that a large part of what we do takes the form of what we call “dark…”
office ，就是像 dark fac
…factory: there are no humans involved, but…
In this kind of agentic work environment, your twelve hours overnight and forty-eight hours on the weekend…
Our team still gets a great deal of work done during that time.
And within that…
A lot of these tasks are RSI-like, and they’re semi—something I didn’t mention earlier…
就是这种 semi-closed loop 的 R
We believe RSI-like work is the most worthwhile area to study right now, and it’s also a major part of our real-world work…
…the main way we work.
The key thing about this semi-loop approach is that you can’t take humans completely out of the verification step.
Then we can gradually reduce how much human involvement there is in the loop, but you’ll probably still need to…
…steer and verify the work in batches, using your own taste and practical judgment.
And in our view, based on what we’ve explored…
One really important piece is figuring out how to bring our team’s collective wisdom to bear here, to…
de 尽量地 de decouple ，
…bring in expert judgment and keep the work moving forward as much as possible.
I won’t go into detail because of time. But we’ve done a lot of work, including building a team harness…
…memory system.
If you’re interested, you can look back at the earlier section, where we defined something called “new corp dot”…
…a reference model for how a company called “New Corp Co.” operates. We defined four levels for how a team…
的 context continu
…four levels of continuity in a team’s context.
We offered several reference approaches, and in our own experience, levels L3 and L4 gave us a lot of aha moments.
And building on that, today is the first time I’m sharing our exploratory research.
We’ve done quite a few experiments with a young researcher at Cornell University.
Our first attempt was to see whether we could…
team, 呃， team,
…internalize some of that context and the team’s collective knowledge into the model’s parameters. We tried several different…
…nine different scenarios. Some explored whether we could make a bit more progress with a human out of the loop; others looked at whether we could help you better…
…find the right agent or person, and so on.
What was interesting was that, of the nine different experiments we ran, only three showed a benefit.
And the three experiments that showed a benefit were focused on, um…
Actually, no—that’s an approach we tried later.
We found that when we compiled the team harness accordingly…
…so the harness could make better use of it.
And when we integrated it more closely with the harness, it actually worked better.
And it performed better in many other scenarios too.
Right, in the interest of time, I won’t go into detail.
Right, and last month, a team at CMU published a paper…
It’s called “Harness Adapter”—a really apt name.
I…
We found that our work is closely related to theirs, though their work wasn’t designed for a team context.
Very interesting.
So we used the same term—it’s a bit like a module adapter.
We found that the best way is to keep the context in the har…
ness adapter 的方式被 leverage 。
Right, and in the interest of time, I won’t go into detail.
And to quickly wrap up, the manifesto above is our take on teams…
…some ideas on how to leverage team context in an AI-native team.
A detailed introduction.
And at the very top is the HTML version of these slides.
And at the very bottom is something I didn’t mention earlier: to handle context better, we built a context-native…
database ，叫 how db ，然后它是 open source 。
If you’re interested, feel free to take a look.
And the first project where we came up with the RSI-like way of working I mentioned earlier—that one is open source too.
All the records of how it was optimized and refined along the way are open as well. You can find me on Twitter. Thank you, everyone.

## 原文 Original

那下面我们有请古思维来给我们讲解一下 Memory Engineering 。它是 Knowledge Labs 的联合创始人兼 CEO。
请大家欢迎。
谢谢。
呃，大家好，非常开心跟大家分享我们，呃，做了很多跟上下文和，呃，Knowledge Layer 的工作，然后，
呃，我们是 Knowledge Labs 。
嗯，我先从这个，呃，这个问题说起，这个是叫，呃，
呃，Artemis 是、是那个 NASA 的一个最近的一个，又再一次登月的一个项目。
然后大家如果关注的话，会注意到一个有意思的事情，就是他们，呃，50 年之后再次登月中有很多挑战，其中有一个非常非常，呃，
重要的一个工作是他们在，呃，材料上的一个，呃，
呃，一个很、很有意思的一个工作，但是他们花了很多很多的 effort，但是实际上，
嗯，他们在50 年之、之前已经完完全全地，呃，解决过这个问题，只是他们，呃，现在完全、完全就是这件事情已经忘掉了。
那我们把这个事情如果在一个 organization 里边，我们叫，呃，组织遗忘，
那如果是我们日常大家很熟悉的你，呃，跳跃在不同的 AI session，不同的 AI agents 之间的话，
我们也经常会遇到这样很恼火的事情。
然后，我们团队从25 年开始就一直在尝试做这样的，呃，脏活累活。
嗯，然后我们构建了一些，呃，Knowledge Layer 的，呃，的产品，然后大家如果、如果、如果关注 Graph 和开源社区，
可能会注意到我们很活跃做了一些分享，
叫 Knowledge Map 。
然后我们这个产品，呃，最后到进展到今天，呃，它已经，呃，变得还是比较复杂的。
然后，比较有意思的一点就是，如果我们对比，呃，我们所构建的这个 Memory System 和实际上人们在，呃，生物脑，
呃，科学上的研究，会发现，呃，很大程度上我们是有很好的一个对应关系的。
然后当然你会发现我们，呃，硅基跟碳基的这个系统，呃，它、它是有系统的对应，然后但它的，嗯，但是它所面临的挑战类似，
但是它们之间的比重是不太一样的，它们之间的，呃，面临的一些约束是不太一样的。
对，大家可以看，比如说那个 Working Memory 它其实是，就是我们人脑，呃，可能在一个时间内，
你同时做几件事情，很简短的一个上下文，非常、非常，呃，
最、最小、最快的那部分 cache 里保留的这个结构。那我们在系统里也有类似的设计。
具、
具、呃，这是其中的一个例子。
然后，
呃，那现在 memory 其实已经是一个非常非常商品化的，呃，agent memory 的话，
商品化的一个事情，然后大家已经有非常非常多的探索，然后我们做得非常非常早，然后如果大家感兴趣的话，可以看到我们，呃，
之前做过一个非常完整的关于 Memory Engineering 的工作，然后今天，呃，在我的这个 session 里，
我只有第一部分会讲这个，我就很快地略过。大家如果感兴趣的话，可以找到我们之前的一些分享和以前的 blog。
嗯，那我会，嗯，
Memory Engineering 我会介绍
就是五、五个，呃，方面吧。
第一个其实就是我们，呃，如果大家留意刚才那个图的话，就是我们，呃，在 memory 里边，我们会存比较 raw 的这种 trace 或者是，呃，
thread 的这个 trajectory，也会有一些中间态的处理的 memory，比如说 semantic memory 。
那我们
在存 semantic memory 的
时候，其实是一个非常重要的一个问题，就是我们到底哪些，呃，哪些东西值得被我们，呃，蒸馏，
distill 成为 semantic memory 。
然后实际上，呃，
简单来说的话，就是，呃，
你不太能真的知道你在6个月之后还有哪些被升华过、被、被，呃，蒸馏的知识值得被再、再记录。
所以对于我们的最、最终的实践，简单来说就是，我们，呃，我们在系统的，我们最早的版本的系统里就决定把所有的 trace trajectory，呃，
作为这个，呃， episodic memory 把它完全地存储。
然后我们在决定是否要，呃，记录的时候，做了很多有意思的这个尝试。
然后比如说我、我在，呃，三四月份的时候，我还分享过我们当时的一个方法是用一个小的模型，用很简单的客制的一个 prompt 去，呃，
做了一个，呃， try age 。
然后比较有意思的是，就是当我们有这个，呃，像 JVLAC 的工作的话，这个事情就变得更有意思。对，然后详细的话，大家可以看我们做过的一些公开的分享。
然后第二个就是，这个就比较、比较，
呃， straightforward ，就是，呃，本身我们的 memory 系统在一定程度上，
它是个 retrieve retrieval system retriever。
然后，
呃，当然我们后、我后边会介绍一下，就是如果我们只做成 retrieve，呃，based 的话，会有很大的问题。
但当我们想，呃，构建一个真的，呃，能够、能够，呃， enable 你各种各样的 agent 场景的 memory 的时候，呃，这个工作也是蛮枯燥和复杂的。
呃，简单来说的话，就是我、我们要、我们要对 fast path 里边做很多很多，呃，面向我们，呃，
memory nature 的一些结构的设计和 retrieval 的一些 waiting 和一些策略的调优。
那后边我就是提到所谓的 RSI 的工作的时候，也会提到我们做这个调、调优的一些、一些工作。
呃，然后这个就是一个也是比较，呃，常见的问题，就是我们当我们在构建我们，呃，非常重要的这个，呃，
状态和、和 memory 的时候，呃，这个 temporal 这个 factor 是非常重要的。
那一般来说，这个 memory 系统里边是有至少两个，呃，维度的时间因素的，
一个就是你那个 memory 所涉及的那个 event 本身的时间，其次是这个 memory record 本身，
它被更改和，呃，和创建的时间。
这个因素在很多场景下，我们都可能在系统内部要做 intent 的识别和 filter 的这个填充，也可能直接暴露给，呃，
消费 memory 的 agent，它去 aware 去做相应的这个 leverage。
当然还有就我们前、前面提到 working memory 的机制，它也是能够我们维护了每一天，当时你 focus 的这个 working memory ，那这也是另一个时间维度。
呃，第四个是，呃，就是我们的，就是我们知道，呃，我们想要，呃，
或者说比如说我们用 opposite 点，
让我们的，呃， agent system 非常好地去维护你的状态，其实是一个在很大程度上是可以 work 的一个场景。
但是实际上，
呃，就是 memory 系统并不只是一个 storage 的问题。
呃，我们怎么样保证你所，呃，存储的这些信、信息是被充分，呃， correlated ，充分 maintained ，
保证它的健康性。
比如说你同样的一个话题，它在不同的 topic 和不同的时间点有很多的眼睛的脉络，那如果你把它们完完整整地全都存储好，
然后并没有 aware 这种脉络的关系的话，是很有很大的问题。
所以有的时候会造成你在消费这些相关的这个 memory 的时候，如果你没有完整地获得一个它的，呃，最新的版本，
或者是它一个完整的脉络，有的时候它对你还不如没有这样的，呃，这个记忆的这个系统的维护。
当然我觉得应该会有一些能够 relate，就有一些系统它的 memory 做得比较差的话，其实是不如没有的。
那还有一个，这个就是，呃，也 echo 到前面我说，就是我们，呃，无论是人脑还是我们硅基的这种，呃，大脑，
其实都有很多有意思的事情。
这个就是老生常谈，就是我们知道，无论对我们心智健康还是我们系统能够，呃，可用可维护，呃， decay of
your, uh, knowledge 是非常重要的，
是一个 feature，而不是，而不是一个，
呃，bug。
然后，呃，这里边我们做了很多有意思的尝试吧，然后其中我们其实是有用到，呃，一个叫，呃，
FRS ，呃，的一个、
一个算法，它其实是本来是帮助我们抽卡记，呃，记录，就是，呃，记忆单词的一个方式。
然后我们找到了一种方式能够收集我们在 leverage ，呃，memory 时候的一个 feedback ，
就做到一个有点像推荐系统一样的机制，然后去，
呃，辅助我们做这个 decay 的这个，呃，的一个计算。
然后有、有，其实我在另一，就是我们前面提到那个、那个分享有个完整版的分享。
对，然后最后，嗯，
呃，这个是我们就是大概我们系统现在里边长的样子，所以它最后会成为一个 super graph 。
我们可以看到有、
有很多的这个，呃，spectrum，
它是在我们所有的我们需要关心的这个上下文中，不同层面的事情。
然后它们其实在一整张 graph 中。
然后当你需要不同的情况的时候，你是可以从不同的维度去了解它。
比如我有、有一个层面没有画进来，我们就还有一个 identity graph ，
它能够获得你整个个人或者是 organization 里边所有的 agent card 和你的 human ，
它们之间的各种各样的关系，和以及和这些上下文之间的关系。
那，呃，你可以按照某一个切片去使用，也可以，呃，
把所有的抽象提供给 agent，让它在整个 super graph 中，
呃，自由地去探索。
然后这里边会有很多，由于它跟我们，呃，呃，
碳基的这个大脑的工作方式是一致的，所以实际上它是非常符合这个我们要维护知识的本质的。所以我们在这个上面是可以看到非常非常好的效果的。对。
嗯，哦，最后一点就是我们想提一下，就是这个想引出我们后边，嗯，RSI 的工作。
呃，我们浓缩了好几个事情在这一个一页上，就是首先就是，呃，如果大家在做 memory system 的话，你，呃，
我们会很自然地会拿一些 benchmark 的一些工作来，呃，帮助我们优化和 evaluate 我们自己的工作。
那但是，呃，在我们看来，这个
how do you, 呃， evolve
your, uh, memory 也是我们经常，
呃，跟别人分享的时候被问到的一个问题。
呃，那第一个问题就是，呃， benchmark 这件事情，我们是可以要充分利用的，但是我们不能把它当作全部。
呃，简单来说的话，就比如说大部分的所有的这种，呃，
哪怕是针对 agent 已经设计过的这种 memory 的 benchmark ，
它其实都是 retrieval based 的。
而实际上在 real world 的情况下，我们知道，嗯，很多你真的想要充分地利用你复杂的，呃，
拉满、拉满的设计和累积的这种 memory 系统的时候，你是在很多维度它都不是 retrieval based 的。
你需要精心地 structure 设计你的不同维度的上下文，
然后跟你的各种各样的 harmony harness 充分地有 integration ，
然后它们之间的那些交互和
consuming 的那些 p
ipeline ，呃，大部分其实都不是，呃， retrieval based 。
所以那个是非常，呃，非常 biased 的一个、一个工作。
但是如果你的 memory system 跑一个基本的 benchmark ，分、
分数如果很低的话，那你确实可以借鉴它，做一些看看哪里有一些滴水的果实丢掉了。
那其次回到 how do you, uh,
evolve, 呃，呃， evaluate
your memory system ，然后我们在，呃，今年的你春天之前的，呃，十几个月，
我们的做法一直是我们维护了系统里边四五十个不同维度的
关于 memory consol
idation 啊，什么 distillation 等，
呃，还有 knowledge, 呃， memory
的 entity graph 的 ext
raction 等等不同、不同的任务的维度的 evaluation 。
然后我们其实是用比较笨的方法，用我们真实的数据和用户的反馈，我们自己每一点点地去构造不同的，呃，这个，
呃， benchmark ，然后我们自己去用几乎
是很多都是 expert in the loop
的方式，用比较启发式的方式去一点点优化。
当然，呃，我们、我们这个工作还是蛮有经验的，所以效果还是非常非常好的。
对，但是这件事情在，呃，今年四月份的时候开始变了，也开始就是产生了变化，就是蛮有意思的。
然后这就引出来我们第二部分的 topic ，就是，呃，我们蹭了一个，呃，一个 buzzword RSI，
但是这个是我们真的，呃，在我们日常的工作中，我们并不是 offer RSI 给我们的客户。
我们在我们日常每天的，呃，团队的工作中，自己走到了，呃，
RSI lack 的这样的一种，呃，范式。
然后，
呃，在我们看来就是 RSI 这类问题，呃，
它，呃，可以被 categorize 成，呃，几种。
那一个非常非常，呃，对我们来说最大的一个区别就是，呃，你是一个完全闭环的 full loop ，呃， ful
ly closed loop 的，呃，一个
这样的任务还是一个，呃，
半闭环的。
一会儿我会稍微介绍一下我们就是这个里边一些细节。
呃，这里边我就想，呃，给大家，呃，就比一下。
刚才那一、那、那一页我没有很，
就是很清楚地，呃，
展开，但是大家可以看到就是我提到了 Google 那个，呃， Alpha evolve 的那个，
就是在 Blog 上做了一些工作。
啊，这里就很有意思是比较一个我们亲身的经历，这个上面是一九年的时候，我当时，呃，
为了准备 MWC 做的一个在 Ohmstack 上做的一个优化的一个工作，当然用的是，
呃，上一代的、的，
呃，就是优化的方法，就是 BAS 优化是一个统计的一种方法，它是帮助我们把一个，呃，
复杂的系统作为黑盒，然后你在一个多维的空间中，以一个相对来说比较高效的，又不需要领域知识 evolve 的一种方法，能找到，呃，
一个很好的，呃，一个、一个、一个、一个、一个向量，然后能够反映你的这个系统的优化程度。
然后下边，呃，然后下边就是最、最近就是，呃，
这已经二五年，就是 Google 他们，
呃，就是做了完全类似的目标，他们是在他们内部的所有的 infra infrastructure 上做这个调优。
呃，但是这个区别就是他们由于他们所有中间的 trajectory ，呃，
甚至他们定义的，呃， environment 的优化和可观测性的优化，所有的工作，呃，都是 human readable 的。
所以这两个工作变得特别不一样。
啊，时间有限，哈，我没有控制好，后边我就快速地给大家过一下。
就基本上说，这是一个开源项目，然后我在四月份的时候，这是我一个个人的开源项目，我在做这个项目的时候，刚好是，呃，
Opus 4.8 和 GPT-5.4 的时候，我在，呃，构建这样一个，嗯，那个时候像，呃，呃，Warp 还没有开源，
我自己在一个，我自己加，呃，家、家庭旅行的时候构建了一个，呃，带有非常优雅的，带有 Copilot 的一个、一个，
呃， terminal 的 simulator 环境，
使得我让这个 terminal 的这个 assistant ，它可以充分地理解我所有的 pan, tabs ，然后，
以及如果内部有各种各样的 teamworks ，然后
SSH over ，呃， teamworks
，然后里边再嵌套，呃，比如说 Cloud Code 这样 TUI ，我让我的这个 agent ，呃，
harness 能够完完全全地理解整个环境，然后做各种各样的任务。
然后我当时就是在我休假的期间，就，嗯，比较有意思就是我独、独自地发，就是走到了一个，呃，
auto research
的方法，因为后来 auto research 方法被发出来。
然后有意思的是，就这个工作我其实在之前的一个、一个，呃，大会上分享过，
然后九月份的时候 Anthropic 它发了一个，就是跟我这个工作方法完完全全一样的一个、一个、一个 Blog，
大家，呃，如果，呃，刚好没有看到可以去看一下。
然后时间有限的话，就是我就快速地过一下。
就是，呃，这个事情，啊，回到，呃，经过那个时间点之后，后来我们内部 memory system ，
就是因为 harness 和模型到了 GPT-5.4 那个时间点之后，
其实，呃， semi,
呃， closed loop 的这种，呃，
self-improvement 的这种，呃，复杂的系统优化的工作，它就完全是成为可能了。
然后从那之后，这大大地改变了我们做 memory system 的一个、一个方式。
然后时间有限，我就不完全去讲。
我就快速地讲第三部分，第三部分就是说，呃，就是在我们的，
呃，在我们团队的工作环境里，和我们一些比较，呃，
AI native 的我们的客户的工作中，就我们发现我们很大的工作的，呃，一部分形式是我们叫 dark
office ，就是像 dark fac
tory 一样没有人的，但是，
呃，是在我们这种，呃， agentic 的方式的环境下，就是你的，呃，晚上的十二个小时和周末的四十八个小时，
我们团队里面的工作的产出是非，还是依然是非常大的。
而这里边，
呃，这里边很多很多任务是 RSI lack 那种，而且是 semi ，就是我前面没有提到，
就是这种 semi-closed loop 的 R
SI lack 的工作，我们认为是目前最值得我们去研究，而且也是我们真实世界工作中，
嗯，最主要的一种范式。
就是，呃，而这种 semi-loop 的，呃，核心就在于它的 verification 的环节，是不能完全 decouple human 的。
然后我们可以一点点地让 human 的这个 in the loop 的程度趋向于小，但是你大概还是要，
嗯，batch 的方式去 steer 去，嗯，去 verify ，呃，去用你的 taste 和你的实际的 judgment 去、去做这个工作。
然后在我们看来和我们的探索中，
这里边最最，呃，一个非常非常重要的一个环节就是怎么能够让我们的团队的智慧帮助在这里边，呃，去
de 尽量地 de decouple ，
呃， expert 或者是让晚上这个工作能够尽量地 move forward 。
然后时间关系我就不展开说了，对，我们做了很多的工作，其中包括我们尝试，我们构建了一个 team harness 的，
呃， memory system 。
我们，我们在前面的这里边大家感兴趣可以去看，呃，我们定义一个叫 new corp 的，呃， dot ，
呃， CO 的一个 reference 的一个公司的工作方式，我们定义了四种 level 的，就是一个团队
的 context continu
ity 的一个，就连，上下文连续性的级别。
我们给出了不同的参考的方式，我们自己的时间来看，L3 和 L4 就给我们带来了很多很多，呃， aha moment 。
然后在这个基础之上的话，这个是我今天第一次分享我们的探，我们的研究的工作，
我们跟 Cornell 大学的一个年轻的 researcher ，我们做了不少的实验。
我们第一个尝试就是说能不能把
team, 呃， team,
呃， context 的这些，呃，团队的智慧，呃，一定程度上内化到你的参数模型中，然后我们试了不同不同、不同的，呃，
九个不同的场景，有的是能不能在人离开 loop 的时候往前推一点，有的是能不能帮助你更好地去，呃，
呃，找到应该对的 agent 或人等等等等。
然后我们也可能就是比较有意思的是，我们发现这里边只有九，我们做了不同的九个不同的实验，只有三个情况是有收益的。
而这三个实验的方向其实是，嗯，
其实是没有，就是我们后边做的一个方式。
就我们发现我们把 team harness 做相应的，呃， comply ，就是相应的编译，
使得它更好地被 harness 去 leverage 。
然后，呃，去跟 harness 做好结合，它的效果反而更好。
然后在很多其他的场景里，效果也更好。
对，时间关系我就不起、不展开。
对，呃，然后就上个月那个 CMU 他们做了一个，有一个 paper ，
就叫，呃， harness adapter ，这个名字起得非常好。
我、
我们发现我们的工作和他们的那个，但是他们不是 for ，呃， team context ，然后是一脉相承的，
非常有意思。
所以我们也用了同样的词，就有点像，呃， module adapter 一样。
我们，我们发现最好的方式是 keep context 以、以这个，嗯， har
ness adapter 的方式被 leverage 。
嗯，对，然后时间关系就，嗯，不、不展开了，就是。
然后快速地介绍最后就是，嗯，上边那个 manifesto 是我们对 team,
team context 怎么、怎么去在团队， AI native 团队里怎么去 leverage 的一些，呃，
详细的介绍。
然后最上面是我们这个 slides 的这个 HTML 的版本。
然后最下面是我前面没有提到，我们为了更好地处理上下文，我们专门做了一个，呃， context native 的一个，呃，
database ，叫 how db ，然后它是 open source 。
大家感兴趣就可以看一下。
然后前面我提到我们自己自发找到 RSI lack 工作方式的第一个项目，那个 con 也是开源的。
它所有中间的，呃，优化和收敛的方式的记录也都是开放的。对，然后大家可以在推特上找到我。嗯，感谢大家。
