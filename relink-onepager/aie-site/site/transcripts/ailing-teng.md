# 从模型智能到Agent Harness：让Agent持续完成长程任务
# From Model Intelligence to Agent Harness: Enabling Long-Horizon Agents

讲者 Speaker：Ailing Teng
时间 Time：2026-11-05 13:41–14:03（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

然后呃the next呃let's welcome艾琳呃from Stepfarm and she's gonna give her a speech。
下一个分享的是来自杰越新城Stepfarm的艾琳，然后大家掌声欢迎。
谢谢。
大家下午好。
我是艾琳。
我是 Stepfarm 的总经理，负责模型产品平台和生态。接下来的演讲我会用中文进行，但幻灯片会保留英文。
呃大家下午好，我是小狼，这是我在社区的名字，我经常讲说我是在开源社区里长大的，所以呃我觉得这是我的来时路，
嗯呃我在接月呢负责模型的产品平台和生态，也包括一些marketing的工作，
所以刚才前续的呃嘉宾分享的这些议题我们都在实际的工作当中真正的经历到了，也是很有体很有感受，
呃今天呢主要来跟大家分享一些我们在最近这一年里在做的一些呃实验，我刚讲说我们的team有几个新的drop code，
呃其中一个是model product模型产品，
模型产品呢它负责定义下一代的模型，参与每一代的模型演进，这件事情非常的有趣，
我们还有一个新的drop code叫产品工程师product engineer，
我觉得这个drop code可能跟我们今天的整个会场相对来说更契合一些，呃那在过去的这十几年里呢，
我个人一直在cloud native的技术站里面做相关的工作，也在infra的领域做了很多的探索，
那我们其实结合了过去的所有的这些实践，今天会来分享一下呃我们的一个思考，
我们知道模型演进到今天它可能是by two weeks两周一个迭代，每两周都会有新的模型出现，会有新的技术的边界不断的被探索，
但模型的迭代呢我认为是有两类的，一类呢是呃代际性的，它到了next generation它可能突破了一些呃新的能力，
获得了一些具体的新的泛化，另外一类呢我认为它是迭代式的，功能式的，
像这一类的迭代和演进呢我认为它对于每一个产品的发布来说要更近一些，呃我们今天的分享会围绕着第二类我讲的模型迭代来说，
然后再叠加大家在这样子的模型的技术的演进基础上，
我们对架构的演进、工程的实践以及产品形态的一点思考，呃这里有一个很具体的我们从一个很具体的topic开始，
当我们把一项需要持续推进的工作交给agent的时候，怎么样让它能够记得目标，根据反馈去做调整，
最后交付一个我们可以信任的结果，呃我打一个比方，大家都知道今年年初的时候open cloud的技术站非常的火，
那么在open cloud这个技术站里面呢，大家初步的体验到了一个任务可以被执行，
它可以结合模型的能力去放大模型再推理再思考再规划这些维度上的能力，但是你让它真正的去完成一个任务端到端的执行，
同时交付任务的完成度，交付任务的质量，还有一定的效率，呃almost the efficiency的这一类的任务，
其实是不太好的，那演进到今天呢，呃我们不能说它到了一个非常完整的落地的状态，但是它已经有了长足的进步，
所以后续的所有的topic是我们在做的每一个维度上的具体的最佳实践，我觉得这是我们作为工程人想要分享给大家的最重要的东西。
呃首先我们来看一下这张图，我会从这三个相互配合的层次展开，
呃first of all it's models always models step five preview呢它提供理解任务推理和选择行动的模型能力，
呃step code呢会实现agent harness，它把目标上下文工具调用和结果的检查verify这些结合起来，
最后我们最近发布了studio，
studio呢它会提供一些托管的执行体验，会承载云端的harness和远远端的工具，
就这个事情呢我觉得在当前大家自己手里的技术站当中，基本是雷同的，可能大家每个人都会有自己薪水的models，
你会有自己啊在采用的一些harness，同时你自己可能也在研究一些agent runtime sandbox这一系列的工具，
从而达到一个你自己的完整态的agent的持续的构建，呃这件事情我觉得是面向下一步always on这样子的一个基础的范式。
呃首先介绍一下step five preview，呃这是我们在9月份发布的一款旗舰模型，
它我会重点讲一下它的四类的基础能力，呃比如说它的激活的参数，呃我们每一次呢每个token是激活27B，
因为长的任务呢会需要反复的推理和调用工具，所以单步的开销会不断累积，在模型能力和计算效率是要一起考虑的，那第二个呢是EM的上下文，
我相信EM的上下文大家已经看了非常非常多的PR了，那么EM的上下文究竟代表了一些什么，
我们在所有的实践当中呢发现呃它最大的应用场景是容纳代码，呃容纳一些长的文档，容纳一些任务的记录，
所以如果说你的需求它不在这三个范围域内的话，其实呃过长的上下文它不一定能够是最好的效果，
呃但是我们认为未来agent会持续的运行，持续的构建，它会一步一步的向更复杂的深水区去探索，
所以长的上下文未来一定会是一个标配，
但是也需要结合大家各自的这个任务的需求和你比如说有sub agent这样一系列的架构的探索去做相应的适适配，
呃第三个呢是原生的视觉，原生视觉这件事呢我觉得在模型的演进的路径当中有过很多次的讨论，
比如说一个模型的原生视觉和纯的语言模型，它是不是有一些这个待计划的差异啊，或者说是不是所有的这个呃任务它都需要一个原生的视觉能力，
呃我们现在的观察是大家在绝大部分的任务当中，比如说啊理解截图、设计稿，还有渲染一些结果，呃再去verify，尤其是在agent当中，
你需要去verify你的产出物是不是符合预期，所以一个基模的原生视觉能力是必要的，嗯这是我们当前的最佳实践，最后是工具调用，
工具调用的这个能力呢其实已经很啊很通用了，呃这个方向呢我觉得是更多让模型能够发起一些操作啊，读取返回的结果，
然后再去决定接下来怎么做，呃所以任务才会有了持续或者反馈的可能，
这些基础的任务就是我没有在呃bluffing说这款模型的一些什么亮点之类的，
我认为这几个engineering维度的基础能力是大家在做一个agent架构当中需要去呃考虑的一些基础的技术点，
嗯大家在每一个模型的评估当中可能都需要把这几个点纳入进去，呃这些能力其实是为我们的整个的架构打下的基础，
当然如果要装下更多的信息和长期的去记住整个任务的进度是两个层面的问题，这是为什么我今天在讲的from model intelligence to agent harness这样子的一个原因。
接下来我们来讲呃这里有一个大家熟悉的场景coding，我们从工作修改几行代码变成完成一个项目呢需要处理的复杂的关系，
会复杂度很高，呃我们做了一些专家评测，呃我们认为有七层的评测者呢认为模型可以自主完成复杂coding的能力，
呃这件事情在比较知名的呃long horizon的实验机构当中呢它也在不断的迭代他们的观察，
呃据我所知呢当前一个agent的执行时长已经可以到26个小时甚至到48个小时，
那agent的执行的模型的执行的时长long horizon的能力决定了什么呢，
决定了它今天能够处理什么样子的复杂任务，决定了它能够去探索的复杂的场景有多少，
所以我觉得这是在技术点上每一个基模公司都要不断的持续的去探索的一个方向，
呃我们在内部呢构建了step code bench，
呃我们之所以会构建一个自己的code bench的原因是呃这其实跟model product做产品有关，
大家知道呃在原先的模型的训练当中呢可能是基于数据迭代实验这样子的一个loop，
但是coding这样子一个具体的场景进来之后呢，我们就需要去学习真正的coding是什么，我们需要去学习coding engineer，
我们需要去知道这个呃代码文化，需要知道所有的技术站，
然后需要让模型去学习我们这个古早的手搓coding工程师的一系列的技能，同时它还要去熟练的掌握这些技能，
这个过程里呢我觉得就是对模型product跨领域的学习能力，以及你怎么样跟模型去沟通，
就教教会给它这些能力是很关键的，那我们在做这个的过程当中去做了自己的bench，
然后这个bench呢它覆盖的仓库领域语言以及任务都是我们去自定义的，所以大家经常讲说每一个模型都有自己的taste，
或者说每一个模型都有自己的这个人类水印，我觉得这也是在构建和迭代过程当中我们的一个选择，
呃我们最近有了一些呃比较直观的反馈，
社区的开发者讲说呃step fight preview这款模型它在bug的修复还有重构这两个非常非常具体的事情上表现非常好，
呃所以我回回到我们在做模型过程当中，我发现因为我们专注的去做了这件事情，做的很细致，所以它在最终的表现当中就有，
所以我觉得这个地方教会我的一课是什么呢，就是你有些事情你做了就有，你没有做就没有，它不是完完全全的所有的事情都是等待泛化的，
所以我说呃我今天的演讲可能更多的是基于我们对模型迭代这个思考的这个维度来开始的，
呃除了刚说的coding的这个通用的任务和coding这个方向的一些观察之外呢，
我们可以看到右侧其实还有一些我们生成的呃交互式的应用小游戏和3D游戏，把这些东西做出来呢其实是今年下半年吧，
就是年后呃大家都能看到的比较多的一些demo，那这些demo呢我觉得它更多的分享给大家什么呢，
就模型今天啊它从理解呃推理判断已经到了可以生成可以调用工具这样子的一个阶段，它技术其实很早就到了，
但为什么到现在才有比较好的直观体现呢，呃更多其实是它在一些具体的任务上面具备了一些判断力，
我在呃6月份的时候在呃我们公司的内部发起了一个叫做每预计划的project，
因为我当时认为呢下一代的模型是要具备一定的审美能力的，这个审美能力本身其实是一个呃选择，它是一个判断，
它更多的是verify这这一层的一个工作，所以在做这个工作之前呢，我们需要给它输入很多的基础的知识，domain knowledge，
呃我们在做这件事情的时候发现模型不具备某一个方面的domain knowledge呢，那它在这个维度的输出就是不稳定的，
呃那当前它可以做这些东西是因为它在这个阶段里学习到了这样子的一些技能，
诚然它的学习的覆盖面还不够多，所以在我们的下一代模型发布当中呢，这一类的任务会更多，这一类的任务的表现会更好，
就像我说的model product的这个产品工程师和产品经理其实有一个非常有趣的工作内容，叫做你需要去持续不断的学习跨领域的知识，
然后去探索跨领域的知识在AI的这个领域里面怎么样更好的去落地去呈现，
从而找到更多的边界的frontiers scenario去呈现在模型里，在模型训练出来之后呢，我觉得用户就可以通过它去体验到，
这是我们在做的一些具体的工作，呃刚讲的是模型，那么在模型跑起来之后呢，我们还会关心如果这项工作要持续几个小时，
agent能不能有效的去推进，那这是三个方向的尝试，我们先看左边，在单张的H100的kernel优化里面呢，
agent持续迭代会超过22小时，呃在后训练的数据流程的优化实验里面呢，它的准确率会从53.3%提升到60%，
这两者呢都是需要反复的执行，读取结果再调整方案的，就很多人可能说这个后训练怎么怎么怎么怎么着，但是在我们的实际的工作当中，
后训练还是a matters的，它是非常重要的一部分的工作，这里很有意思的地方是什么呢，
呃反馈会影响模型的后续的判断，如果一次的任务执行的修改它没有改善呢，
agent是需要分析原因的，然后再尝试另一条路，把前面获得的信息用到下一步当中去，
呃我们右侧有一个porkman的一个实验，在没有游戏专项的调油的情况下，它已经可以完成3,000多轮的探索，
累计到这个600万的token，呃它一个人大概完成了2/3的主线任务，这个还没有完成全部的探索，
但是这些实验让我们学习到了一些东西，呃让我们看到什么呢，
把模型的能力真实的用到工作流里，需要补充很多的工程环节，
呃这是我们一直在讲的engineering工程是很重要的一个呃观察，首先是目标和进度，呃当你的步骤多了以后呢，
agent会忘记早先的要求，或者它会重复失败的路径，
需要在当前的上下文之外去保存进展，其次呢是信息的选择，帮助模型从越来越多的日志啊输出里面去找到当下相关的内容，
第三是判断，判断是一个很主观的事情，但是在具体的任务场景里，判断又是很客观并且可以被evaluation的事情，
在代码生成以后呢，还有构建啊测试啊效果检查这一系列的工作，要明确的验收依据，
这是我说的domain knowledge以及工程师其实最重要的经验的部分，还有就是持续的执行，
让交给云端的工作呢，本地的这个客户端断开以后呢，仍然可以持续的推进，呃前面的三类其实它关系到任务怎么样可靠的往前走，
第四类呢关系到运行的环境，呃下面我会就着这些顺序来展开一下我们的一些实践。
首先我们来看目标和进度怎么样take，
一个直接的思路呢是把长期的状态保存下来，让系统可以随时的知道现在做到了哪里，接下来还需要做什么，
呃原图的左边呢是几类长期的记录，任务数呢它会保存目录和呃目标和步骤，计划的记录的进度和下一步，
会话会保留交互的历史，文件系统会保存代码日志和成果，它们共同提供了一份可以接着工作的呃记录，
所以每一步呢模型都会取回当前的目标相关的文件和最近的工具反馈，去组成右侧的工作的上下文，长期信息呢就可以被保留，
当前的判断也能够拿到，这一系列的工作是我们完成去去实验怎么样更好的让它cape目标，然后能够追踪进度的一些实践，
这是我们在step code当中实现的一些东西，当然这一步的这里面的探索我觉得还有很长足的迭代的空间，
接下来是长期的状态保存，呃这个状态保存好了以后呢，会有一个很实际的问题啊，
就是这么多的信息，当前这一步应该取哪些，呃这个决策是很关键的，这是上下文的工程要处理的一个关键的事情，
我们顺着图从左往右来看，
文件日志和截图，它作为一个原始的输出，经过中间的呃budget给，呃对长文本做分段或者截断，对图像做压缩，
然后组装成主agent当前需要的上下文和工作记忆，比如排查构建失败啊这种的需要一些报错位置相关代码和最近的一些操作，
那旧的日志可以保存在外部，呃然后需要追溯的时候再把它取回来，这样子呢既能聚焦眼前的问题，
也保留了回看原始证据的一些路径，呃多agent协作其实也是类似的思路啊，主线的上下文结论是优先的，subagent会返回结论，
完整的执行记录会沉淀到任务数和外部的状态里面，需要的时候它是一个按需检索的一个呃路子，这是我们核心的这个设计逻辑，
但是这个尺度呢其实是要随着任务去做调整的，如果判断确实需要完整的模块或者较长的一个历史，就应该完全的取回来，
呃我们希望上下文里的信息呢尽可能的服务于当前的判断，
这也是绝大部分的agent harness这一层非常关键的一些技术点，那有了合适的上下文之后呢，
agent就可以呃持续的行动，不过做完一次操作怎么样知道它离目标更近了，比如说我们对产出物的要求，
它是不是真正产出了一个交付物，以及这个交付物是不是距离我心里的预期更好了，这个地方是需要verify的，那verify在几个月之前呢，
它还是一个呃通用的技术点，一个具体的细节的任务，一个具体的这个呃分类型的任务，怎么样去做任务的verify，
那现在呢在agent harness当中，已经有了一些通用的能力的基础，在这个图里呢是一个loop，
这个loop呢是能够根据目标和现有的信息去选择行动，运行构建测试或者渲染这些工具，对照任务去呃检查结果，再更新状态，
然后获得新的信息，再进入下一轮的决策，这里有一个我们很重视的环节，就是尽量在执行前说清楚验收条件，呃比如说网页，
那编译只是一步，功能是不是符合需求，这个就是需要用户和黑和harness本身一起要把这件事情定义出来的，
我觉得这个也考验了harness构建的呃对这对产出物的一个要求和标准，我大概在10年前我们很讲究这个代码的呃品味，
呃代码的文化，以及代码的一致性，我觉得在harness产出里面也是一样的，我们像我们需要像约束一个集团的代码库，
一个集团的代码标一致性一样，去要求harness对它产出的代码有这样子的一个产出，好呃前面讲的是任务怎么样组织起来，
然后在harness的实际的环境结合怎么样去配合，这就是runtime了，
呃我最后这里分享一下我借用了一个手跟脑的这个比喻啊，上面的云端harness呢它更接近于脑，
负责组织计划和上下文选择工具啊检查结果，中间呢会去保存目标计划和会话历史，
想让下一轮能够接上前面的进度，然后下面是执行操作的手，呃你去访问本地资源或者文件的时候呢，可以使用本地的电脑，
适合在隔离的环境当中去运行的操作，然后可以交给远端的sandbox，这一块有很多的实践，我觉得大家有很多产品都可以去体验，
呃efficient在这块我就先不讲，我们在boost那边可以有具体的讨论，
那最后讲一下我们分享一下大家可以在哪里去体验我们的产品，首先是step code，
step code是我们一个open source的agent harness，大家可以在GitHub上面去查查看，
其次呢是studio，studio我们是在stepfund.com上面上线的一个体验站点，
有free free credit，大家可以去体验这个sandbox的云端体验，呃当然我们也会也计划桌面端会在11月发布啊，
下载入口我们会正式的去公布，当然也有一些one more thing的这个惊喜一下也要分享给大家，呃我的分享大致就是这些，
然后呃我们在持续的构建怎么样让frontier intelligence成为日常的生产力，
因为我一直相信每个人有了真正的生产力的sponsor之后呢，你个人可以做的事情你能够触达到的一些场景，你能够交付的产物，
你能够走到的地方，它会更远，所以我觉得这也是我们做这一系列工作以及stepfund的使命所在，帮助每个人达到10倍的无限可能，
谢谢。
好的，谢谢艾琳。

## English

Next, let’s welcome Ailin from Stepfarm to give her talk.
Next up is Ailin from Jieyue Xincheng’s Stepfarm. Please give her a warm welcome!
Thank you.
Good afternoon everyone,
I'm Eileen.
A general manager at Stepfarm and I lead the model product platform and ecosystem, uh and I'm gonna use Marin to do my next speech, so please but keep the slides in English.
Good afternoon, everyone. I’m Xiaolang—that’s the name I go by in the community. I often say I grew up in the open-source community, so this is where my journey began.
At Jieyue, I’m responsible for the model product platform and ecosystem, as well as some marketing work.
So the topics the earlier speakers discussed are things we’ve experienced firsthand in our work, and they really resonated with us.
Today, I’d like to share some of the experiments we’ve been working on over the past year. As I mentioned, our team has released a few new code drops.
One of them is model products.
Our model product team helps define the next generation of models and shapes how each generation evolves. It’s fascinating work.
We also have a new role called “product engineer.”
I think this role is probably more relevant to today’s event. Over the past decade or so...
I’ve spent much of my career working with cloud-native technologies and exploring infrastructure.
Today, I’ll draw on all that experience to share some of our thinking.
Models are now evolving on a roughly two-week cycle. Every two weeks, new models emerge and push the boundaries of what’s technically possible.
But I think there are two kinds of model updates. One is a generational leap: the next generation may unlock entirely new capabilities.
It may gain new abilities to generalize. The other kind, I think, is more incremental and focused on specific features.
I think this second kind of evolution is more closely tied to individual product releases. Today, I’ll focus on that kind of model iteration.
And on top of that, we’ll look at what everyone is building as model technology evolves.
We’ll share some thoughts on how architectures are evolving, engineering practices, and product design. Let’s start with a very specific topic.
When we give an agent a task that needs to be carried forward over time, how do we help it keep the goal in mind and adjust based on feedback?
And ultimately deliver a result we can trust. Let me give you an example: earlier this year, OpenClaw’s tech stack was all the rage.
With the OpenClaw tech stack, people got their first taste of an agent carrying out a task.
It can build on a model’s strengths, amplifying its ability to reason, think, and plan. But when you ask it to actually complete a task from end to end…
…while delivering a complete, high-quality result within a reasonable time—tasks where efficiency matters too.
It didn’t do those tasks very well. Today, we can’t say it’s fully ready for real-world use, but it has made significant progress.
So the topics that follow are the specific best practices we’ve developed across each of these areas. As engineers, I think that’s the most important thing we want to share with you.
First, let’s look at this diagram. I’ll walk through three layers that work together.
First, it’s all about the model—always the model. Step 5 Preview provides the ability to understand a task, reason through it, and decide what action to take.
Step Code provides the agent harness, bringing together the goal, context, tool calls, and verification of the results.
Finally, we recently launched Studio.
Studio provides a managed execution experience, hosting the agent harness and remote tools in the cloud.
I think most people’s tech stacks look pretty similar in this respect, though each of you may have your own preferred models.
You may have your own harness in use, and you might also be exploring tools like agent runtimes and sandboxes.
Together, these pieces let you keep building toward a complete agent of your own. I think that’s the foundational pattern for the next step: always-on agents.
First, let me introduce Step 5 Preview, the flagship model we released in September.
I’ll focus on four of its core capabilities. For example, in terms of active parameters, each token activates 27 billion parameters.
Long-running tasks require repeated reasoning and tool calls, so the cost of each step adds up. We need to consider model capability and computational efficiency together. The second is EM context.
I’m sure you’ve seen plenty of PR about EM context. But what does it actually mean?
In practice, we’ve found its biggest use is holding code, long documents, and task histories.
So if your needs don’t fall into those three categories, a very long context window may not actually give you the best results.
But we believe future agents will keep running and evolving, venturing step by step into more complex, uncharted territory.
So long context windows will definitely become standard in the future.
But you’ll also need to adapt it to your specific tasks and explore architectures such as sub-agents.
The third is native vision. I think it’s come up many times in discussions about how models are evolving.
For example, are there differences in planning between a model with native vision and a purely language-based model? And does every task really need native visual capabilities?
What we’re seeing now is that, for most tasks—such as understanding screenshots and design mockups, rendering results, and then verifying them, especially in agent workflows—
You need to verify that your output meets expectations, so native vision in the base model is essential. That’s our current best practice. Finally, there’s tool use.
Tool use is already quite common. The focus now is more on enabling models to take actions and read the results.
Then they can decide what to do next, allowing tasks to continue and respond to feedback.
These are just the basics—I’m not trying to hype up any particular strengths of this model.
I think these core engineering capabilities are some of the technical fundamentals to consider when building an agent architecture.
These are factors we should consider when evaluating any model. They lay the foundation for the overall architecture.
Of course, fitting more information into the context and remembering a task’s progress over the long term are two different challenges. That’s why I’m talking today about moving from model intelligence to an agent harness.
Next, let’s look at a familiar scenario: coding. Moving from changing a few lines of code to completing an entire project means dealing with much more complex relationships.
The complexity is much higher. We ran some expert evaluations, and 70% of the evaluators felt that the model could independently handle complex coding tasks.
Well-known research groups studying long-horizon tasks are also continually refining their observations on this.
As far as I know, an agent can now run for 26 hours, or even up to 48 hours.
So what does an agent’s long-horizon execution capability determine?
It determines what kinds of complex tasks an agent can handle today and how many complex scenarios it can explore.
So I think this is a technical area that every foundation model company needs to keep exploring.
Internally, we’ve built StepCodeBench.
We built our own coding benchmark because it’s closely tied to how we build products around the model.
As you know, model training used to follow a loop of iterating on data and running experiments.
But once we started focusing on coding as a specific use case, we had to understand what real-world coding looks like and learn how software engineers actually work.
We need to understand the culture of coding and the full technology stack.
Then we need to teach the model the full range of skills that old-school engineers use when writing code by hand—and make sure it masters them.
In this process, I think it comes down to the model product’s ability to learn across domains, and how you communicate with the model.
Teaching the model these skills is crucial. And as part of that process, we built our own benchmark.
We defined the repositories, domains, languages, and tasks covered by this benchmark ourselves. People often say that every model has its own taste.
Or, you could say every model bears a human imprint. I think that reflects the choices we make as we build and iterate on it.
Recently, we’ve gotten some pretty direct feedback.
Developers in the community have told us that the StepFight Preview model performs exceptionally well at two very specific tasks: fixing bugs and refactoring code.
So, coming back to how we built the model, I’ve found that because we focused on this and worked through the details carefully, it really shows in the final results.
So the lesson I took from this is that some capabilities only emerge if you deliberately work on them. If you don’t, they won’t be there. You can’t just expect everything to come from generalization.
So today, I’ll approach my talk mainly from the perspective of what we’ve learned through iterating on the model.
Beyond the general coding tasks and the observations about coding I just mentioned,
On the right, you can also see some interactive apps, mini-games, and 3D games we generated. We managed to build these in the second half of this year.
These are the kinds of demos you’ll probably see a lot more of after the New Year. What I want to share through them is this:
Models have moved beyond understanding, reasoning, and making judgments to generating content and using tools. Technically, they reached that stage quite a while ago.
So why are we only now seeing this demonstrated so clearly? It’s largely because models have developed better judgment on specific tasks.
In June, I launched an internal project at our company called the “Meiyu Plan.”
Because I believed the next generation of models would need some aesthetic sense. Aesthetic sense is, at its core, the ability to choose and make judgments.
It’s more about verification. So before a model can do that, we need to give it a lot of foundational knowledge—domain knowledge.
As we worked on this, we found that when a model lacks domain knowledge in a particular area, its output in that area is inconsistent.
So it can do these things now because it has learned the necessary skills at this stage.
Of course, it still hasn’t learned enough across all domains. In our next model release, it will handle more of these tasks—and handle them better.
As I said, product engineers and product managers working on model products have a fascinating part of their job: they need to keep learning across different fields.
And then explore how to put that cross-disciplinary knowledge into practice and present it effectively in AI.
That helps us identify more frontier scenarios and incorporate them into the model. Once it’s trained, users can experience them for themselves.
That’s some of the concrete work we’re doing. So far, I’ve been talking about the model itself. Once it’s up and running, we also need to think about what happens if a task takes several hours.
Can the agent keep making effective progress? We’re exploring this in three directions. Let’s start on the left, with kernel optimization on a single H100 GPU.
The agent keeps iterating for over 22 hours. In experiments optimizing the post-training data pipeline, accuracy improves from 53.3% to 60%.
Both require repeated runs: you check the results, then adjust your approach. People may have a lot to say about post-training, but in our actual work,
Post-training still matters. It’s a crucial part of the work. What’s interesting here is that…
The feedback affects the model’s subsequent decisions. If a change made during one run doesn’t lead to an improvement,
The agent needs to figure out why, try a different approach, and use what it learned to guide the next step.
On the right, we have a Pokémon experiment. Even without any game-specific tuning, the agent can already explore for more than 3,000 turns.
That adds up to six million tokens, and the agent has completed about two-thirds of the main storyline on its own. It hasn’t finished exploring the whole game yet.
But these experiments have taught us something. What have they shown us?
Putting a model’s capabilities to work in a real workflow requires a lot of additional engineering.
This reinforces a point we’ve been making: engineering is crucial. First, there’s the question of goals and progress. As the number of steps grows,
the agent may forget earlier instructions or repeat approaches that have already failed.
We need to save progress outside the current context. The second challenge is selecting information—helping the model find what’s relevant now amid a growing volume of logs and outputs.
Third is judgment. It may seem subjective, but in a specific task, it can be objective and evaluated.
After generating code, you still need to build it, test it, and check the results—all against clearly defined acceptance criteria.
This is what I mean by domain knowledge and the most valuable part of an engineer’s experience. And then there’s sustained execution.
The work handed off to the cloud needs to keep moving forward even after the local client disconnects. Those first three areas are really about how to keep a task progressing reliably.
The fourth area concerns the runtime environment. I’ll go through them in order and share some of the things we’ve done in practice.
First, let’s look at how to keep track of goals and progress.
One straightforward approach is to save the long-term state, so the system can always tell how far it’s gotten and what still needs to be done.
On the left side of the original diagram are several types of long-term records. The task document stores the directory, goals, and steps, while the plan tracks progress and what to do next.
The session preserves the interaction history, while the file system stores the code, logs, and outputs. Together, they provide a record that lets the work pick up where it left off.
So at each step, the model retrieves the current goals, relevant files, and recent tool feedback to build the working context shown on the right. That way, long-term information is preserved.
The system also has access to the latest assessment. These are some of the approaches we’ve been experimenting with to help it keep track of its goals and monitor progress.
These are some of the things we’ve implemented in Step Code. Of course, I think there’s still plenty of room to refine this approach.
Next is long-term state preservation. Once we’ve saved that state, a very practical question comes up.
With so much information available, which parts should we retrieve for the current step? That decision is critical—and it’s a core problem for context engineering to solve.
Let’s walk through the diagram from left to right.
Files, logs, and screenshots are the raw outputs. The budget layer in the middle then splits or truncates long text and compresses images.
These are then assembled into the context and working memory the main agent needs right now. For example, to investigate a build failure, it needs the error location, the relevant code, and the most recent actions.
Older logs can stay in external storage and be retrieved when we need to trace something back. That way, we can stay focused on the immediate problem.
While still keeping a way to revisit the original evidence. Multi-agent collaboration follows a similar principle: the main agent’s context prioritizes conclusions, and subagents report back with their findings.
The full execution history is stored in the task tree and external state, where it can be retrieved on demand. That’s the core principle behind our design.
But the level of detail should be adjusted to the task. If we determine that we need an entire module or a longer history, we should retrieve it in full.
We want the information in the context to be as useful as possible for the decision at hand.
This is also one of the key technical challenges in the agent harness layer. Once we have the right context,
The agent can then keep taking action. But after each step, how does it know whether it’s getting closer to the goal? For example, consider the requirements for its output.
Has it actually produced a deliverable? And is that deliverable closer to what I had in mind? That’s what we need to verify. Until a few months ago, verification…
It was still treated as a general technical challenge: how do you verify a specific task, especially one in a particular category?
Now, the agent harness has some general-purpose capabilities in place. This diagram shows a loop.
This loop uses the goal and available information to choose an action, runs tools such as build, test, or render, checks the result against the task requirements, and then updates the state.
It then takes in the new information and moves on to the next decision. One step we consider especially important is defining the acceptance criteria as clearly as possible before execution—for example, for a web page,
Compiling is only one step. Whether the functionality meets the requirements is something the user and the harness need to define together.
I think this also tests how the harness defines its requirements and standards for the deliverable. About ten years ago, we talked a lot about having good taste in code.
The culture around code, and consistency across the codebase—I think the same applies to what a harness produces. We need to set standards for it, just as we would for an organization’s codebase.
Just as we require consistency across an organization’s codebase, we should hold the code produced by the harness to the same standard. So far, I’ve talked about how tasks are organized.
The next question is how to make that work within the harness’s actual environment. That’s where the runtime comes in.
Finally, I’d like to share an analogy I’ve borrowed: hands and brain. The cloud-based harness at the top is more like the brain.
It organizes the plan and context, selects tools, and checks the results. It also stores the goals, plans, and conversation history.
That lets the next round pick up where the previous one left off. Below that are the “hands” that carry out the work. When you need to access local resources or files, you can use the local computer.
Operations that are best run in an isolated environment can be handed off to a remote sandbox. There’s a lot of practical work in this area, and plenty of products you can try for yourself.
I’ll skip the efficiency side for now. We can discuss it in more detail at the booth.
Finally, let me share where you can try our products. First up is Step Code.
Step Code is our open-source agent harness. You can find it on GitHub.
Next is Studio, a site where you can try it out at stepfund.com.
There are free credits, so you can try the cloud-based sandbox. We’re also planning to release a desktop version in November.
We’ll announce where to download it soon. We also have a “one more thing” surprise to share with you. That’s about all I have for today.
And we’re continuing to work on making frontier intelligence a tool for everyday productivity.
Because I’ve always believed that once everyone has a true productivity partner, what you can do, the situations you can tackle, and the work you can deliver...
You’ll be able to go further. And that’s why we do this work—and why StepFun exists: to help everyone unlock tenfold potential and limitless possibilities.
Thank you.
Alright thanks Eile

## 原文 Original

然后呃the next呃let's welcome艾琳呃from Stepfarm and she's gonna give her a speech。
下一个分享的是来自杰越新城Stepfarm的艾琳，然后大家掌声欢迎。
谢谢。
Good afternoon everyone,
I'm Eileen.
A general manager at Stepfarm and I lead the model product platform and ecosystem, uh and I'm gonna use Marin to do my next speech, so please but keep the slides in English.
呃大家下午好，我是小狼，这是我在社区的名字，我经常讲说我是在开源社区里长大的，所以呃我觉得这是我的来时路，
嗯呃我在接月呢负责模型的产品平台和生态，也包括一些marketing的工作，
所以刚才前续的呃嘉宾分享的这些议题我们都在实际的工作当中真正的经历到了，也是很有体很有感受，
呃今天呢主要来跟大家分享一些我们在最近这一年里在做的一些呃实验，我刚讲说我们的team有几个新的drop code，
呃其中一个是model product模型产品，
模型产品呢它负责定义下一代的模型，参与每一代的模型演进，这件事情非常的有趣，
我们还有一个新的drop code叫产品工程师product engineer，
我觉得这个drop code可能跟我们今天的整个会场相对来说更契合一些，呃那在过去的这十几年里呢，
我个人一直在cloud native的技术站里面做相关的工作，也在infra的领域做了很多的探索，
那我们其实结合了过去的所有的这些实践，今天会来分享一下呃我们的一个思考，
我们知道模型演进到今天它可能是by two weeks两周一个迭代，每两周都会有新的模型出现，会有新的技术的边界不断的被探索，
但模型的迭代呢我认为是有两类的，一类呢是呃代际性的，它到了next generation它可能突破了一些呃新的能力，
获得了一些具体的新的泛化，另外一类呢我认为它是迭代式的，功能式的，
像这一类的迭代和演进呢我认为它对于每一个产品的发布来说要更近一些，呃我们今天的分享会围绕着第二类我讲的模型迭代来说，
然后再叠加大家在这样子的模型的技术的演进基础上，
我们对架构的演进、工程的实践以及产品形态的一点思考，呃这里有一个很具体的我们从一个很具体的topic开始，
当我们把一项需要持续推进的工作交给agent的时候，怎么样让它能够记得目标，根据反馈去做调整，
最后交付一个我们可以信任的结果，呃我打一个比方，大家都知道今年年初的时候open cloud的技术站非常的火，
那么在open cloud这个技术站里面呢，大家初步的体验到了一个任务可以被执行，
它可以结合模型的能力去放大模型再推理再思考再规划这些维度上的能力，但是你让它真正的去完成一个任务端到端的执行，
同时交付任务的完成度，交付任务的质量，还有一定的效率，呃almost the efficiency的这一类的任务，
其实是不太好的，那演进到今天呢，呃我们不能说它到了一个非常完整的落地的状态，但是它已经有了长足的进步，
所以后续的所有的topic是我们在做的每一个维度上的具体的最佳实践，我觉得这是我们作为工程人想要分享给大家的最重要的东西。
呃首先我们来看一下这张图，我会从这三个相互配合的层次展开，
呃first of all it's models always models step five preview呢它提供理解任务推理和选择行动的模型能力，
呃step code呢会实现agent harness，它把目标上下文工具调用和结果的检查verify这些结合起来，
最后我们最近发布了studio，
studio呢它会提供一些托管的执行体验，会承载云端的harness和远远端的工具，
就这个事情呢我觉得在当前大家自己手里的技术站当中，基本是雷同的，可能大家每个人都会有自己薪水的models，
你会有自己啊在采用的一些harness，同时你自己可能也在研究一些agent runtime sandbox这一系列的工具，
从而达到一个你自己的完整态的agent的持续的构建，呃这件事情我觉得是面向下一步always on这样子的一个基础的范式。
呃首先介绍一下step five preview，呃这是我们在9月份发布的一款旗舰模型，
它我会重点讲一下它的四类的基础能力，呃比如说它的激活的参数，呃我们每一次呢每个token是激活27B，
因为长的任务呢会需要反复的推理和调用工具，所以单步的开销会不断累积，在模型能力和计算效率是要一起考虑的，那第二个呢是EM的上下文，
我相信EM的上下文大家已经看了非常非常多的PR了，那么EM的上下文究竟代表了一些什么，
我们在所有的实践当中呢发现呃它最大的应用场景是容纳代码，呃容纳一些长的文档，容纳一些任务的记录，
所以如果说你的需求它不在这三个范围域内的话，其实呃过长的上下文它不一定能够是最好的效果，
呃但是我们认为未来agent会持续的运行，持续的构建，它会一步一步的向更复杂的深水区去探索，
所以长的上下文未来一定会是一个标配，
但是也需要结合大家各自的这个任务的需求和你比如说有sub agent这样一系列的架构的探索去做相应的适适配，
呃第三个呢是原生的视觉，原生视觉这件事呢我觉得在模型的演进的路径当中有过很多次的讨论，
比如说一个模型的原生视觉和纯的语言模型，它是不是有一些这个待计划的差异啊，或者说是不是所有的这个呃任务它都需要一个原生的视觉能力，
呃我们现在的观察是大家在绝大部分的任务当中，比如说啊理解截图、设计稿，还有渲染一些结果，呃再去verify，尤其是在agent当中，
你需要去verify你的产出物是不是符合预期，所以一个基模的原生视觉能力是必要的，嗯这是我们当前的最佳实践，最后是工具调用，
工具调用的这个能力呢其实已经很啊很通用了，呃这个方向呢我觉得是更多让模型能够发起一些操作啊，读取返回的结果，
然后再去决定接下来怎么做，呃所以任务才会有了持续或者反馈的可能，
这些基础的任务就是我没有在呃bluffing说这款模型的一些什么亮点之类的，
我认为这几个engineering维度的基础能力是大家在做一个agent架构当中需要去呃考虑的一些基础的技术点，
嗯大家在每一个模型的评估当中可能都需要把这几个点纳入进去，呃这些能力其实是为我们的整个的架构打下的基础，
当然如果要装下更多的信息和长期的去记住整个任务的进度是两个层面的问题，这是为什么我今天在讲的from model intelligence to agent harness这样子的一个原因。
接下来我们来讲呃这里有一个大家熟悉的场景coding，我们从工作修改几行代码变成完成一个项目呢需要处理的复杂的关系，
会复杂度很高，呃我们做了一些专家评测，呃我们认为有七层的评测者呢认为模型可以自主完成复杂coding的能力，
呃这件事情在比较知名的呃long horizon的实验机构当中呢它也在不断的迭代他们的观察，
呃据我所知呢当前一个agent的执行时长已经可以到26个小时甚至到48个小时，
那agent的执行的模型的执行的时长long horizon的能力决定了什么呢，
决定了它今天能够处理什么样子的复杂任务，决定了它能够去探索的复杂的场景有多少，
所以我觉得这是在技术点上每一个基模公司都要不断的持续的去探索的一个方向，
呃我们在内部呢构建了step code bench，
呃我们之所以会构建一个自己的code bench的原因是呃这其实跟model product做产品有关，
大家知道呃在原先的模型的训练当中呢可能是基于数据迭代实验这样子的一个loop，
但是coding这样子一个具体的场景进来之后呢，我们就需要去学习真正的coding是什么，我们需要去学习coding engineer，
我们需要去知道这个呃代码文化，需要知道所有的技术站，
然后需要让模型去学习我们这个古早的手搓coding工程师的一系列的技能，同时它还要去熟练的掌握这些技能，
这个过程里呢我觉得就是对模型product跨领域的学习能力，以及你怎么样跟模型去沟通，
就教教会给它这些能力是很关键的，那我们在做这个的过程当中去做了自己的bench，
然后这个bench呢它覆盖的仓库领域语言以及任务都是我们去自定义的，所以大家经常讲说每一个模型都有自己的taste，
或者说每一个模型都有自己的这个人类水印，我觉得这也是在构建和迭代过程当中我们的一个选择，
呃我们最近有了一些呃比较直观的反馈，
社区的开发者讲说呃step fight preview这款模型它在bug的修复还有重构这两个非常非常具体的事情上表现非常好，
呃所以我回回到我们在做模型过程当中，我发现因为我们专注的去做了这件事情，做的很细致，所以它在最终的表现当中就有，
所以我觉得这个地方教会我的一课是什么呢，就是你有些事情你做了就有，你没有做就没有，它不是完完全全的所有的事情都是等待泛化的，
所以我说呃我今天的演讲可能更多的是基于我们对模型迭代这个思考的这个维度来开始的，
呃除了刚说的coding的这个通用的任务和coding这个方向的一些观察之外呢，
我们可以看到右侧其实还有一些我们生成的呃交互式的应用小游戏和3D游戏，把这些东西做出来呢其实是今年下半年吧，
就是年后呃大家都能看到的比较多的一些demo，那这些demo呢我觉得它更多的分享给大家什么呢，
就模型今天啊它从理解呃推理判断已经到了可以生成可以调用工具这样子的一个阶段，它技术其实很早就到了，
但为什么到现在才有比较好的直观体现呢，呃更多其实是它在一些具体的任务上面具备了一些判断力，
我在呃6月份的时候在呃我们公司的内部发起了一个叫做每预计划的project，
因为我当时认为呢下一代的模型是要具备一定的审美能力的，这个审美能力本身其实是一个呃选择，它是一个判断，
它更多的是verify这这一层的一个工作，所以在做这个工作之前呢，我们需要给它输入很多的基础的知识，domain knowledge，
呃我们在做这件事情的时候发现模型不具备某一个方面的domain knowledge呢，那它在这个维度的输出就是不稳定的，
呃那当前它可以做这些东西是因为它在这个阶段里学习到了这样子的一些技能，
诚然它的学习的覆盖面还不够多，所以在我们的下一代模型发布当中呢，这一类的任务会更多，这一类的任务的表现会更好，
就像我说的model product的这个产品工程师和产品经理其实有一个非常有趣的工作内容，叫做你需要去持续不断的学习跨领域的知识，
然后去探索跨领域的知识在AI的这个领域里面怎么样更好的去落地去呈现，
从而找到更多的边界的frontiers scenario去呈现在模型里，在模型训练出来之后呢，我觉得用户就可以通过它去体验到，
这是我们在做的一些具体的工作，呃刚讲的是模型，那么在模型跑起来之后呢，我们还会关心如果这项工作要持续几个小时，
agent能不能有效的去推进，那这是三个方向的尝试，我们先看左边，在单张的H100的kernel优化里面呢，
agent持续迭代会超过22小时，呃在后训练的数据流程的优化实验里面呢，它的准确率会从53.3%提升到60%，
这两者呢都是需要反复的执行，读取结果再调整方案的，就很多人可能说这个后训练怎么怎么怎么怎么着，但是在我们的实际的工作当中，
后训练还是a matters的，它是非常重要的一部分的工作，这里很有意思的地方是什么呢，
呃反馈会影响模型的后续的判断，如果一次的任务执行的修改它没有改善呢，
agent是需要分析原因的，然后再尝试另一条路，把前面获得的信息用到下一步当中去，
呃我们右侧有一个porkman的一个实验，在没有游戏专项的调油的情况下，它已经可以完成3,000多轮的探索，
累计到这个600万的token，呃它一个人大概完成了2/3的主线任务，这个还没有完成全部的探索，
但是这些实验让我们学习到了一些东西，呃让我们看到什么呢，
把模型的能力真实的用到工作流里，需要补充很多的工程环节，
呃这是我们一直在讲的engineering工程是很重要的一个呃观察，首先是目标和进度，呃当你的步骤多了以后呢，
agent会忘记早先的要求，或者它会重复失败的路径，
需要在当前的上下文之外去保存进展，其次呢是信息的选择，帮助模型从越来越多的日志啊输出里面去找到当下相关的内容，
第三是判断，判断是一个很主观的事情，但是在具体的任务场景里，判断又是很客观并且可以被evaluation的事情，
在代码生成以后呢，还有构建啊测试啊效果检查这一系列的工作，要明确的验收依据，
这是我说的domain knowledge以及工程师其实最重要的经验的部分，还有就是持续的执行，
让交给云端的工作呢，本地的这个客户端断开以后呢，仍然可以持续的推进，呃前面的三类其实它关系到任务怎么样可靠的往前走，
第四类呢关系到运行的环境，呃下面我会就着这些顺序来展开一下我们的一些实践。
首先我们来看目标和进度怎么样take，
一个直接的思路呢是把长期的状态保存下来，让系统可以随时的知道现在做到了哪里，接下来还需要做什么，
呃原图的左边呢是几类长期的记录，任务数呢它会保存目录和呃目标和步骤，计划的记录的进度和下一步，
会话会保留交互的历史，文件系统会保存代码日志和成果，它们共同提供了一份可以接着工作的呃记录，
所以每一步呢模型都会取回当前的目标相关的文件和最近的工具反馈，去组成右侧的工作的上下文，长期信息呢就可以被保留，
当前的判断也能够拿到，这一系列的工作是我们完成去去实验怎么样更好的让它cape目标，然后能够追踪进度的一些实践，
这是我们在step code当中实现的一些东西，当然这一步的这里面的探索我觉得还有很长足的迭代的空间，
接下来是长期的状态保存，呃这个状态保存好了以后呢，会有一个很实际的问题啊，
就是这么多的信息，当前这一步应该取哪些，呃这个决策是很关键的，这是上下文的工程要处理的一个关键的事情，
我们顺着图从左往右来看，
文件日志和截图，它作为一个原始的输出，经过中间的呃budget给，呃对长文本做分段或者截断，对图像做压缩，
然后组装成主agent当前需要的上下文和工作记忆，比如排查构建失败啊这种的需要一些报错位置相关代码和最近的一些操作，
那旧的日志可以保存在外部，呃然后需要追溯的时候再把它取回来，这样子呢既能聚焦眼前的问题，
也保留了回看原始证据的一些路径，呃多agent协作其实也是类似的思路啊，主线的上下文结论是优先的，subagent会返回结论，
完整的执行记录会沉淀到任务数和外部的状态里面，需要的时候它是一个按需检索的一个呃路子，这是我们核心的这个设计逻辑，
但是这个尺度呢其实是要随着任务去做调整的，如果判断确实需要完整的模块或者较长的一个历史，就应该完全的取回来，
呃我们希望上下文里的信息呢尽可能的服务于当前的判断，
这也是绝大部分的agent harness这一层非常关键的一些技术点，那有了合适的上下文之后呢，
agent就可以呃持续的行动，不过做完一次操作怎么样知道它离目标更近了，比如说我们对产出物的要求，
它是不是真正产出了一个交付物，以及这个交付物是不是距离我心里的预期更好了，这个地方是需要verify的，那verify在几个月之前呢，
它还是一个呃通用的技术点，一个具体的细节的任务，一个具体的这个呃分类型的任务，怎么样去做任务的verify，
那现在呢在agent harness当中，已经有了一些通用的能力的基础，在这个图里呢是一个loop，
这个loop呢是能够根据目标和现有的信息去选择行动，运行构建测试或者渲染这些工具，对照任务去呃检查结果，再更新状态，
然后获得新的信息，再进入下一轮的决策，这里有一个我们很重视的环节，就是尽量在执行前说清楚验收条件，呃比如说网页，
那编译只是一步，功能是不是符合需求，这个就是需要用户和黑和harness本身一起要把这件事情定义出来的，
我觉得这个也考验了harness构建的呃对这对产出物的一个要求和标准，我大概在10年前我们很讲究这个代码的呃品味，
呃代码的文化，以及代码的一致性，我觉得在harness产出里面也是一样的，我们像我们需要像约束一个集团的代码库，
一个集团的代码标一致性一样，去要求harness对它产出的代码有这样子的一个产出，好呃前面讲的是任务怎么样组织起来，
然后在harness的实际的环境结合怎么样去配合，这就是runtime了，
呃我最后这里分享一下我借用了一个手跟脑的这个比喻啊，上面的云端harness呢它更接近于脑，
负责组织计划和上下文选择工具啊检查结果，中间呢会去保存目标计划和会话历史，
想让下一轮能够接上前面的进度，然后下面是执行操作的手，呃你去访问本地资源或者文件的时候呢，可以使用本地的电脑，
适合在隔离的环境当中去运行的操作，然后可以交给远端的sandbox，这一块有很多的实践，我觉得大家有很多产品都可以去体验，
呃efficient在这块我就先不讲，我们在boost那边可以有具体的讨论，
那最后讲一下我们分享一下大家可以在哪里去体验我们的产品，首先是step code，
step code是我们一个open source的agent harness，大家可以在GitHub上面去查查看，
其次呢是studio，studio我们是在stepfund.com上面上线的一个体验站点，
有free free credit，大家可以去体验这个sandbox的云端体验，呃当然我们也会也计划桌面端会在11月发布啊，
下载入口我们会正式的去公布，当然也有一些one more thing的这个惊喜一下也要分享给大家，呃我的分享大致就是这些，
然后呃我们在持续的构建怎么样让frontier intelligence成为日常的生产力，
因为我一直相信每个人有了真正的生产力的sponsor之后呢，你个人可以做的事情你能够触达到的一些场景，你能够交付的产物，
你能够走到的地方，它会更远，所以我觉得这也是我们做这一系列工作以及stepfund的使命所在，帮助每个人达到10倍的无限可能，
谢谢。
Alright thanks Eile
