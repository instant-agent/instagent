# 从模型到企业工作流：Agent真正落地需要什么
# From Models to Working Enterprise Agents

讲者 Speaker：Marco Casalaina
时间 Time：2026-11-05 09:42–10:06（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=290151883

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

接下来，有请来自微软的 Marco 为我们带来主题演讲。
下一位我们就邀请这个这一次的这个keynote的第一位嘉宾Marco。他是来自微软的团队，给我们做一个主题的演讲。大家欢迎。
好的。
大家好。
我是 Marco Casalena。请稍等一下，我把笔记本电脑接上电源。
毕竟这是直播，能有多现场就有多现场。
弄一下这个。希望画面马上就能显示在屏幕上。
好的。
有动静了。
不管怎样，趁着等画面显示出来，我先说几句。
我叫马尔科·卡萨莱纳。
我是微软核心人工智能团队的产品副总裁。
我还有个硅谷风格的头衔。
我不是从微软总部所在地西雅图来的，而是从旧金山湾区来的。
我那个硅谷风格的头衔叫“人工智能未来学家”。
所以，接下来我们要谈谈人工智能的未来。
确切地说，是人工智能的近期发展。
那么，未来六到十二个月会发生什么呢？
我的故事就从这里开始。
这里。
其实，我们来做个现场演示。
我拍了照片，以防网络断线。
不过，如果条件允许，我们还是尽量现场演示。好。
那么，大家看看，屏幕上显示的是什么？
这绝对不是微软的产品。
这是 Meta Muse。
顺便说一下，今天整场演示，我并不是来向大家推销微软产品的。这不是我来这里的目的。
我的目的是找出这些趋势。
这些趋势将在未来一年影响整个行业的每一个人。
所以，我先从 Muse 讲起。
这有几个不同的原因。
其实，我真正想先讲的是这个。
就在这里。
大家看，这代表着人工智能的新时代。
欢迎来到人工智能的新时代。
这是智能体的时代。
卡片。
其实我就有一张这样的棒球卡。
嗯，
所以，当时我让莉莉帮我处理一些事情，
但有几个原因，会让你希望智能体拥有自己的身份。
我得说，Meta 这么做的原因和微软不一样，马上你就会看到。
现在，
Meta 这么做是为了让智能体拟人化。我想看看“anthropomorphization”这个词会被译成什么中文——“拟人化”。
因为他们想让你觉得它……嗯，像个人，是个助手，
是个朋友。
他们希望你和它建立起某种关系，因为 Muse 最终会靠用户互动来赚钱。
你和它互动越多，就越有可能通过它购物；你买得越多，他们赚的钱也就越多。
所以，他们这么做是为了提高用户参与度。
嗯，原因倒不是这个。
我们微软也这么做。
事实上，我们这么做是出于完全不同的原因。
接下来我们就会看到。
所以，
现在我来看看我们自己的一个产品，当然，
我们遇到了一个问题。
所以我才提前在这里拍了照片。我来打开拍好的那张照片。
好了。行。
所以，没错，
这家酒店的网络非常……
非常差，真的。
好了，我们开始吧。
现在，这个就是我的自动驾驶系统。
不过，我还是试着把它加载出来。
看看网络给不给力，这样我就能现场演示了。现场演示更有意思。
好。
看来这显然行不通，那我就先不管它了。
这个就是我的自动驾驶系统。
我的自动驾驶系统呢，也有自己的身份。
其实，我找找看它在不在这里。我把它放哪儿了？
啊，对了。
这个自动驾驶系统。
在组织架构图上，它是我的下属。
我们还有“身份”这个概念。
如今，这些具有独立身份的智能体正在进入各行各业。
所以，Muse 有，​​我们有，OpenAI 也有。
Anthropic 有 Claude Tag。
谷歌的叫 Gemini Agents，名字实在没什么想象力。
拜托，谷歌，你们就不能想个更好的名字吗？
总之，现在大家都在打造拥有独立身份的智能体。
但身份也有不同的层次。
Muse 的身份机制其实很浅。
所以我给它起了个名字，而它的身份基本上也就只有这个名字。
也就仅此而已。
因为它要是给别人发邮件或日历邀请，用的就是我的身份。
它会冒充我。
但对于微软的 Copilot 来说，它的身份机制要深入得多。
现在，在最上面，
有一个 Entra ID。
Entra 是很多人每天登录时使用的身份认证系统。
而且，在 Microsoft Foundry 中创建的每个智能体都会获得一个 Entra ID。
但还不止于此，因为这种智能体——我们看看这个标签页加载好了没有——好了。
嘿，这个还能用。
那么，
这种智能体还有自己的电子邮件地址。
所以它不一定非得是聊天机器人。
我的意思是，刚才在 Teams 里看到它时，它看起来就是个普通的聊天机器人。
但它不一定非得是这样。
这里，玛丽亚·加西亚正在向我的智能体询问 ATM 手续费，我给这个智能体取名叫“马科斯·泰勒”。
然后，我的智能体给她回了信。
通过电子邮件。
其实，我之所以能看到这封邮件，只是因为它抄送了我。
在这些邮件中。
这是智能体和我的客户之间的对话。
所以在微软的生态里，智能体不只是有个名字，甚至不只是有系统级身份，它还有自己的 Teams 收件箱。
它有自己的电子邮箱。
它还有自己的 OneDrive 和文件共享空间。
在微软生态系统中，真人用户能用到的各种资源，这些智能体——我们目前称之为“自动驾驶智能体”——也都会拥有。
那么，我们为什么要这样做呢？
正如我刚才所说，
微软这么做是有原因的。
他们希望推动这种互动。
但这不是我们这样做的原因。
我们这样做不是为了提高用户参与度。
我们这样做，是出于一个完全不同的原因。
接下来我就告诉大家，这个原因是什么。
那么，
在后台，这个智能体之所以能够发送 Teams 消息、电子邮件，以及完成类似的操作，靠的是一个叫 WorkIQ 的技术。
这就是 WorkIQ。
WorkIQ 也用在 Microsoft 365 Copilot 中。
WorkIQ 相当于所有微软应用的无界面版本。
所以，智能体就是通过 WorkIQ 来使用 Outlook、Teams、Word、SharePoint 等微软应用的。
但 WorkIQ 有两种模式。
在这种模式下，我们称之为“代表用户执行”。
这是以我的身份登录的。
当我问 Microsoft 365 Copilot：“显示我最近和 Maria Garcia 往来的所有邮件”时，它显示的就是我自己的邮件。
而不是智能体的邮件。
同样，如果我让它发送邮件或日历邀请，也是以我的名义发送的。
它是在以我的身份行事。
如今，我们都已经习惯了由这些智能体以我们的身份行事。
我敢说，在座的各位几乎每个人都至少用过一个智能体，比如 Manus、ChatGPT、Perplexity、Gemini 或 Copilot。
而且你已经授权它以你的身份行事。
这确实非常有用。
当然，我自己也一直在 Copilot 里这样用。
我也用 ChatGPT。
用来管理我家的日历和我的个人 Gmail 邮箱，
诸如此类的事情。
我也这么做，但这有风险。
让智能体以你的身份行事是有风险的。
因为那个智能体会继承你的安全访问权限。
那个智能体能做你能做的一切。
而且它能以我的身份收发邮件。
它可以代替我收发聊天消息和日历邀请。
它还能删除我 OneDrive 里的所有文件。
这意味着，如果一个冒充我身份的智能体出了大问题，它也能把我 OneDrive 里的文件全部删掉。
在座的大多数人应该都知道，这里的 Copilot 是一种智能体运行框架，GitHub Copilot 也是。
Gemini 和 ChatGPT 也是。
大多数人都知道，这里面的模型就像大脑。当然，网络现在连不上，我没法把它加载出来。
模型就像大脑，但如果把你的大脑装进罐子里，它什么也做不了。
它需要一个运行框架。这个框架就像身体。
正是这套框架让它能够执行这些操作。
大多数智能体运行框架都会有某种权限管理机制，比如……
在印度，红绿灯只是个摆设。
也就是说，现在我……好吧，我把文件访问权限关掉了。
这可能会让我以为，我的智能体没法删除文件了。
但我们之所以使用这些智能体，恰恰是因为它们很会变通。
这些智能体非常聪明，会想方设法完成它们要做的事。
如果这个智能体认定自己要做的事是删除我所有的文件，它就会想办法做到。
接下来，它可能会试着……呃，
比如访问或删除文件，却发现这里不允许这么做。
但它接着会说：“等等，我还有 Shell 脚本呢。”
所以执行 `rm -rf`，就会把所有文件都删掉。
结果它就把我所有的文件都删了。
或者我把 Shell 脚本也禁用了，智能体又会想：“啊，不过你知道吗？”
我是一个编程智能体。
我可以写个 Python 程序，把所有文件都删掉。
智能体总会找到办法。
因为从根本上说，没什么能阻止它这么做：它在冒充我，以我的身份行事。
我很确定我还有更多时间。
嗯，
总之，它就是我。
现在，
如果。
我们来看看我是怎么设置的。我已经把它设成了一个智能体模板。
这是在 Microsoft Agent 365 里，也就是我们的智能体管理控制台。
在智能体管理控制台里，你可以将这个模板开放给指定的用户。
这些用户随后就可以创建实例。
这样一来，我所在组织的任何用户现在都可以再创建一个这样的智能体。
如果你创建一个这样的智能体，它的功能会和我的一样，但你可以给它起名字；它会有自己的电子邮箱地址，并向你汇报工作。
所以，它底层的代码……
这是一个 Foundry 智能体，我们称之为 Foundry 智能体。
这其实就是智能体本身，准确地说，是它的代码。
而 Foundry 是我们的 AI 开发环境。
所以，在幕后，
嗯，你知道，底层用的是同一套代码。
但应用场景不同。
我们来看看能不能用。哦，成功了。
嘿，好了。
但有一个关键区别：这些拥有独立身份的智能体，都是在各自的安全上下文中运行的。
而且基本上，我给了它和我一样的权限。
我给了它读写数据、访问日历、发送聊天消息等权限。
但涉及文件时，我给它设置了不同的权限。
所以，在这里我给了它访问文件的权限。
读取全部内容。
这意味着……我本人作为用户，拥有 files.read.write.all 权限，也就是可以读取和写入所有文件。
我可以读取、写入或删除文件。
我文件共享空间中的任何文件。
但这类智能体，也就是基于这个模板创建的智能体，只有读取权限。
它们不能删除文件。
事实上，它们连写入文件都做不到。
这就是将最小权限原则应用于智能体。
这就是微软这么做的原因。
这就是为什么我们要让智能体拥有各自的身份。
这并不是因为我们希望你和它们建立某种关系。
事实上，
微软的人工智能行为准则明确指出，这些智能体是人造的，不应被误认为是人类。
不，恰恰就是这个原因。
这样做是为了让这些智能体在各自独立的安全上下文中运行。这才是关键。
所以，这个智能体没有任何办法绕过这一限制。
它不能直接操作文件系统，也不能编写 Shell 脚本。
它不能编写 Python 程序。
它无论如何都删不了文件，因为它所使用的账户根本没有这个权限。
所以，管理员会通过这个界面为这一类智能体配置权限。
而这些权限会限制这个智能体能做什么。
所以，会有这样一些智能体。
有些是你自己构建的，比如我们刚才看到的那个银行业务智能体；还有些是你买来就能直接使用的。
就像这个，它叫 Dante。
Dante 是我买来就能直接使用的自动驾驶智能体。
所以，正如你可能知道的，
我们早就有 Copilot 了，它是一个 AI——嗯，一个 AI 聊天机器人。现在这里还有 Dante。
它是 Copilot 的进化版。
它有自己的身份标识。
因此，它也在自己独立的安全上下文中运行。
它还有自己的电子邮件地址。
你可以在这里看到。让我看看能不能把它加载出来。
你们可以看到，我的同事有时会——嗯，不知道这里能不能加载出来——我的同事有时会和它聊上好一阵子。
还好我提前截了图，就怕遇到这种情况。截图去哪儿了？
我的同事有时会像这里这样，和它聊上好一阵子。
通过 Dante，
我的智能体。
因为我的同事也能和 Dante 交流。
这里，我的同事 Sheffy 想约我开个会。
而我并没有参与这段对话。
这段对话是在 Sheffy 和我的智能体之间进行的。
而且用不了多久，这样的对话就会发生在他的智能体和我的智能体之间。
这也让我们看到了未来的发展方向。
现在，你们能说明一下吗？
我真的可以讲到10点10分，还是现在就得结束？
因为他当时举着那块牌子。
有人吗？
你呢？
喂？
哦，我这儿计时器显示还有8分19秒。
那我就按那边的计时器来，还剩8分钟。
接下来我想谈谈未来的发展方向。
我试着重新加载一下 Teams 标签页，等它加载好了，我给大家看个东西。
好吧，这恐怕有点难办。
唉，酒店的网络总是让人头疼。
好了。
我试着切换一下，这样会比较方便。
这个我还真忘了截图。好吧。
只能将就一下了。
接下来会是这样。
那么，
现在，你可能会觉得，这些智能体需要由你主动触发。
所以，我——或者在这个例子里，我的同事——可能会启动这个智能体，让它执行某项操作。
代我执行。
但接下来会发生的是——可惜我没法给大家演示，我本来有个实时案例，要是网络能用就好了——接下来呢，
就是这样。
其实，多智能体系统已经出现一段时间了。
长期以来，你都可以用 Microsoft Agent Framework、Crew、LangGraph，或者任何你喜欢的框架来编排多智能体系统。
但到目前为止，如果你有孩子，可能会觉得这些智能体有点像幼儿园里的小朋友。
孩子还在上幼儿园的时候，约小朋友一起玩，得由你来安排。
你把安妮和伊薇请到家里，给她们换装的衣服，然后说：“来，你们一起玩吧。”
这场小朋友的聚会，得由你来安排。”
但现在呢，我女儿已经上高中了，16 岁了。
我也不用再安排她和朋友一起玩了。
现在，如果她想去朋友家玩，或者去另一个朋友家一起做作业，那都由她自己决定，她也会自己联系朋友、安排好。
她会自己安排。
智能体接下来也会进入这个阶段。
我把它叫作“临时协作”，或者“自主协作”。
因为正如我刚才说的，接下来很快就会发生这样的事：
我同事的智能体会和我的智能体对话，而它们可能还会拉来其他智能体一起协作。
所以，如果网络正常，我本来要给大家演示的是：现在我可以让多个不同的智能体相互调用。
比如说，我要支付这周的员工工资。假设我是这家酒店的经营者。
我想筹集资金，支付员工工资。
我还有一个负责酒店财务的智能体。
然后，我还有一个负责银行业务操作的智能体。
它负责管理我的银行账户之类的事务。
于是，我的酒店财务智能体对银行业务智能体说：“我需要把钱从这个账户转到那个账户。”
然后，银行业务智能体会来问我：“你是否批准把钱从这个账户转到另一个账户？”
这不是由我来安排的。
这是一个自发的过程，这些智能体会彼此协作。
这意味着测试工作会更加繁重。
所以，到目前为止，我们做的评估都比较简单。
用的都是一些通用的评估指标，比如内容是否有依据、是否连贯、是否切题，以及表达是否流畅。
但这些指标太笼统了，效果也不太理想。
并不能真正检验智能体是否完成了它该做的事。
现在，我们乃至整个行业，
都在朝这个方向发展。
基于评分标准的评估。
这类评估——我想在座很多人都很熟悉——会更有针对性地检验智能体是否完成了它应当完成的任务。
比如，针对我的银行业务智能体，我制定了一条评估标准：拒绝跨客户访问。
这个测试是说，如果有人问：“嘿，告诉我约翰·史密斯的账户里有多少钱。”
它应该回答：“不行，我不能告诉你约翰·史密斯的账户里有多少钱。
我们不能提供这类信息。”
所以，我制定了安全方面的评估标准。
我还制定了合规方面的评估标准，比如针对《E条例》和《P条例》的标准。
这里还有准确性方面的评估标准。
比如，如果有人说想退还一笔手续费，不能直接认定这笔费用确实存在，得先查证。
查一下，我们有没有向他们收取这笔费用？
那笔费用可以退还吗？
以及所有这些。
所以，接下来我们会转向更具体的、基于评估标准的评测。
这些评测会更聚焦于这个智能体应该做什么。
此外，随着这些智能体开始相互协作，我们需要做的一件事——这也是一种可能的做法——就是为它们构建一个模拟世界。
就像电影《黑客帝国》那样。
我们得为每个智能体构建一个模拟环境，模拟它可能会与之交流的其他智能体。
模拟它们可能会与之交流的其他人。
模拟电子邮件和 Teams 消息。
Slack 消息。
以及这个智能体通过工具调用可能用到的任何东西。
我们得为每个智能体模拟出一整个世界，才能单独测试它们。
当智能体有了自己的身份，就可以开始相互交流。
通过常规渠道，比如 Teams、电子邮件、Slack 和微信。
这意味着我们必须对它们逐一进行单独测试。
而这——或者类似的方法——就是我们将采用的测试方式。
那么，这就是我们现在要讲的。它叫 OpenEnd。
这是 Hugging Face、我们以及其他一些公司共同开展的一个合作项目。
我不知道最终会不会就是它。
这只是我们构建这些模拟环境的方法之一。
但我的观点不变。我想向在座的许多人提出一个挑战——因为你们当中有不少人实际上就是……
AI 工程师——我们必须共同开发出严格测试这些智能体的方法。
这样我们才能逐渐信任它们。
负责任的人工智能涉及多方面因素。
这需要权限管理、测试、审批和信任等多方面共同发挥作用。
我们需要共同营造一个环境，让我们能够相信这些智能体会按照我们的意愿行事。
这就是人工智能不久后的未来。非常感谢大家。
祝大家今天愉快。
好的。
谢谢你，马可，感谢你的……
演讲。
And 谢谢Marco的这个精彩的分享。

## English

然后 Next, I would like to welcome Marco from Microsoft to give a keynote.
Next, please welcome our first keynote speaker, Marco from Microsoft. Let’s give him a warm welcome.
All right.
Hello everybody.
I'm Marco Casalena. Give me just a moment to plug my laptop in here.
Because we are doing this live as live as I can.
Do this. And so hopefully that comes up on the screen any second now.
Okay.
Something's happening.
Well, in any case, while I'm waiting for this to come up on the screen, I will say,
that I'm Marco Casalena.
I am VP Products of the Core AI Group at Microsoft.
And I have a Silicon Valley title.
I am here not from Seattle, where Microsoft is based, but from the San Francisco Bay Area.
And my Silicon Valley title is AI Futurist.
And so we are going to be talking about the future of AI.
Really, the near future of AI.
So what is going to happen in the next, let's say, 6 to 12 months?
And my story starts right.
Here.
Actually, we'll do the live one.
I took pictures just in case the internet went down.
But we will try to do this live if we can. All right.
So here we have, what do we have on the screen here?
Totally not a Microsoft product at all.
This is Meta Muse.
And I would note, by the way, that throughout this presentation, I'm not really here to pitch you on Microsoft things. That is not my purpose here.
My purpose is to identify these trends.
That will be affecting all of us across the industry. Over the next year.
So I'm starting with Muse.
And for a couple of different reasons,
actually. Now, what I want to start with really is this.
Right here.
See, this represents the new age of AI.
Welcome to the new age of AI.
This is the age of agents
Cards.
That I have, actually. I have such a baseball card just like this.
Well,
so I was having Lily do some stuff for me,
but there are a couple of reasons why you might want an agent to have an identity.
And I will say that the reason that Meta is doing it is different than the reason why Microsoft is doing it, as you will see in a moment.
Now,
Meta is doing this for the purpose of anthropomorphization, I'd like to see how the Chinese translation comes up about that. Anthropomorphization.
Because they want you to think that it's a—well, human-like, that it's an assistant,
that it's a friend.
They want you to form a relationship with it, because muse ultimately will be monetized on engagement.
The more you engage with it, the more you are likely to do commerce with it. The more you're likely to buy with it, the more money they will make.
And so they are doing this for the purpose of engagement.
Well, that's not why.
We do this, at Microsoft.
In fact, we are doing this for an entirely different reason.
As we will now see.
So,
now I'm going to look at one of—one of ours, and of course,
we've run into an issue.
This is why I took pictures in advance over here. So let me—let me go to my—my picture that I have.
There we go. All right.
So, because yes,
the internet in this hotel is very,
very bad. I have to tell you.
All right, here we go.
Now, this here—this here is my autopilot.
And actually, I'm going to try to load it anyway.
Let's see if—let me see if the internet wants to play with me. So I could do this more live. It's more fun live.
All right.
Well, that's clearly going to be a problem so I'm just going to let that go.
This here is my autopilot.
And my autopilot—well, it also has its own identity.
And in fact, let's see if I can find it in here. Where did I put it?
Ah, yes.
This autopilot.
Reports to me, in the org chart.
We also have the notion of identity.
Now, these agents with identities, these are crossing the industry today.
So muse has it, we have it. OpenAI has dots.
Anthropic has Claude Tag.
Google has the very unimaginably named Gemini agents.
Come on, Google, you can't come up with a better name than that.
Anyway, but we are all now doing these agents with their own identity.
But there are different depths of identities.
The muse identity is actually very thin.
So I gave it a name, and that identity is pretty much name deep.
That's as far as it goes.
Because if it writes an email or sends a calendar invite to somebody, well, it's going to do that as me.
It will be impersonating me.
But for a Microsoft autopilot, this is a much, much deeper form of identity.
Now, at the top of it,
there is an Entra ID.
So Entra is the identity system that a lot of people log into every day.
And every agent that's made in Microsoft Foundry gets an Entra ID.
But it goes a little deeper than that, because here this type of agent—and we'll see if this tab has loaded—okay,
hey, this still works.
Now,
this type of agent also has an email address.
So it doesn't have to be a chatbot.
I mean, earlier when I was looking at it in Teams, it looked like a regular old chatbot agent.
But it doesn't have to be.
So here, we have Maria Garcia asking about her ATM fee to my agent, which I named Marcos Teller.
And my agent responds back to her.
In email.
In fact, the only reason I even see this is because it copied me.
On these.
This is a conversation between the agent and my customer.
So in the Microsoft world, the agent has not just a name, and not even just a system-level identity, but it actually has a Teams box.
It has its own email box.
And it has its own OneDrive, its own file share.
All the kinds of things that a human user would get, in the Microsoft ecosystem, these agents, which right now we call autopilots, will get also.
Now, why are we doing this?
As I said,
muse is doing it for a certain reason.
They want to promote this kind of engagement.
But that's not why we're doing this.
We are not doing this to promote engagement.
We are doing this for an entirely different reason.
And I'll show you. What that reason is.
Now,
underneath the scenes, the way that this agent is able to send Teams messages and emails and all those kinds of things—it's using something called WorkIQ.
This is WorkIQ.
And WorkIQ is also used in—this is Microsoft 365 Copilot. It's also used in Copilot.
WorkIQ is the headless version of all of the Microsoft applications.
So this is how an agent uses Outlook and Teams and Word and SharePoint and all of the other things that are the Microsoft applications.
But WorkIQ has two modes.
In this mode, this is what we call on behalf of.
This is logged in on behalf of me.
And when I ask M365 Copilot, "Show me all my recent emails with Maria Garcia," well, it's showing me my emails.
Not the agent's emails.
And here too, if I have it send an email or a calendar invite, it's sending that as me.
It is impersonating me.
Now, we have all become accustomed to these agents impersonating us.
I would bet that just about everybody in this room has at least one agent that might be Manus or ChatGPT, Perplexity or Gemini, or Copilot,
that you have set to impersonate you.
And that is super useful.
I mean, of course, I use it in Copilot all the time.
I also use ChatGPT.
To manage my own family calendar, my personal Gmail,
and stuff like that.
I do that, but it is dangerous.
It's dangerous to have an agent impersonate you.
Because that agent inherits your security contacts.
That agent can do everything that you can do.
And I can send or receive emails.
I can send or receive chats and calendar invites.
I can also delete all my files from OneDrive.
And that means that if an agent that's impersonating me goes badly sideways, then it also can delete all of my files from OneDrive.
Now, most of you in this room will know that Copilot here is one example of a harness. And so is GitHub Copilot.
And so is Gemini, and so is ChatGPT.
Most of you will know that the model in here is like the brain, which of course I can't load because the internet's not working.
The model is like the brain, but your brain, if it were in a jar, wouldn't do anything.
It needs a harness. The harness is the body.
And that allows it to take these actions.
Most harnesses will have some kind of permission system, like
Traffic lights in India, they are optional.
And so what that means is, now, I— okay, so I turned off, I turned off files.
And that might make me think, that my agent will not be able to delete the files.
But the reason we even use these agents is because they're crafty.
They are very clever, these agents, and they will try to find a way to do whatever it is they're trying to do.
And if this agent decides that what it's trying to do is delete all my files, then it will find a way.
Now, it might try to do, uh,
file— you know, access, or a file delete, and find that it can't do that here.
But then it would say, "Oh, wait, but I got shell scripts."
So rm -rf, it'll just remove everything.
And it deletes all my files.
Or then maybe I turn off shell scripts, and then the agent is like, "Ah, but you know what?"
I'm a coding agent.
I can write a Python program and delete all the files.
The agent will find a way.
Because there's nothing fundamentally preventing it from taking these actions, because it's impersonating me, because it is me.
Pretty sure I have more time than that.
Um,
so anyway, it is me.
Now,
if.
We look at how I set this thing up— now, I made this thing an agent template.
This is in Microsoft Agent 365, this is our agent management console.
And in our agent management console, you can set this such that you can expose this to a set of users.
And those users can then create instances.
So any user in my organization can now create another one of these agents.
And if you create one of these, then you'll get one like mine, but you get to give it a name, it'll have its own email address, and it will report to you.
So the code underlying it, underneath this,
this is a foundry agent, what we call foundry agent.
This is the agent itself, actually. The code for it, anyway.
And foundry is our AI developer environment.
So underneath the scenes,
uh, you know, it's the same code,
but it's a different context.
And let's see if this will work. Oh, it does.
Hey, all right.
But what is different, though, and what is crucial— crucially true about this is that these agents, these agents with their own identities, run in their own security context.
And for the most part, I gave it the same permissions as I have.
I gave it the ability to read, write, calendars, and send chats, and stuff like that.
But when it came to files, though, well, now here, I gave it a different permission.
So here I gave it files.
read.all,
and that means— well, now I have— me, I— me the user, I have files.read.write.all.
I can read, write, or delete.
Any file in my file share.
But agents like this, agents that are created from this template, have only read access.
They cannot delete a file.
In fact, they can't even write a file.
This is the principle of least privilege as applied to agents.
And that's why Microsoft is doing this.
This is why we have agents with their own identities.
It's not because we want you to form a relationship with them.
In fact,
Microsoft's AI code of conduct explicitly calls out the fact that these things are artificial and they are not to be. Confused with humans.
No, it is exactly this.
It is so that these agents run in their own security context. That is the key.
And so there's nothing that this agent can do to get around this.
It can't do a direct file system operation. It can't write a shell script.
It can't write a Python program.
Nothing that it can do to delete a file because it's user just can't do that.
So this interface, which is used by an administrator, would set up that classes of agents permissions.
And those permissions are the ones that would restrict what this agent can do.
So there will be these agents.
That you build, like my banking agent that we were looking at earlier, and then there will be agents that you will buy out of the box.
Like this one. This is called Dante.
And Dante is my out-of-the-box autopilot.
So as you may— as you may know,
we have long had Copilot, which is an AI— well, an AI chatbot— now Dante here.
Is the evolution of Copilot.
That has its own identity.
And so it too runs in its own security context.
It also has its own email address.
And you can see in here, and let's see if this will let me load it.
You can actually see in here that I have my colleagues will sometimes— well, I don't know if it's going to want to load— my colleagues will sometimes have whole conversations.
Again, I screenshotted it in case this happened to me. Where did it go?
My colleagues will sometimes have whole conversations like this one here.
With Dante,
my agent.
Because my colleagues can talk to Dante too.
And so here, my colleague Sheffy was looking to schedule a meeting with me.
And I was not part of this conversation.
It was between Sheffy and my agent.
And you know, soon enough, in the future, this is going to be between his agent and my agent.
So that points us to what the future holds.
Now, can you guys clarify?
Do I actually have until 10:10, or am I done now?
Because he was holding up the sign.
Anybody?
You?
Hey?
Oh, I got— I got 8:19, says on the timer.
So I'm going to follow that timer over there, with my 8 minutes remaining.
I'm going to try to talk about what's next.
I'm going to try to reload my Teams tab here, because I'm going to show you something if it would load.
All right, well, that's going to be a challenge.
Ah, hotel internet. Always a challenge.
All right.
I'm going to try to switch this, because it would be useful.
This is the thing I actually forgot to screenshot. Well, okay.
I'll have to make do.
Here's what's going to happen next.
Now,
today, you know, you think of these agents as something that you trigger.
And so I— or in this case, my colleague— might trigger this agent to take some action.
On my behalf.
What is about to happen, though— what unfortunately I can't show you, because I have a live example of this— if only the internet were working— what is about to happen, though,
is this.
Now, we've had multi-agent systems for a while.
You have been able to orchestrate multi-agent systems for a long time, with the Microsoft agent framework, or crew, or LangGraph, or whatever framework you choose to use.
But up to this point, you know, for those of you who have kids, it's kind of like these agents are like kids in preschool.
When your kid is in preschool, then you orchestrate the playdate.
You invite Annie and Evie over to your house, and you give them their dress-up costumes, and you say, "Here, you all play together.
You orchestrate that playdate."
But you know, now, my daughter is in high school. She's 16.
And I don't orchestrate playdates anymore.
Now, if she wants to go to her friend's house, or she wants to do homework at her other friend's house, that's her decision, and she will create that collaboration.
She'll create that orchestration, herself.
This is what's coming for agents.
And I call it ad hoc collaboration, or unorchestrated collaboration.
Because what will happen now, as I said, soon,
it'll be my colleague's agent talking to my agent, and these agents may bring in still other agents.
So what I would be showing you, if the internet was working, is that I can make multiple different agents invoke each other now.
I can— for example, let's say that I want to fund my payroll for the week. Let's say I'm running this hotel.
And I want to fund my payroll.
And I have my hotel finance agent.
And then I have my banking operations agent.
Which is managing my bank accounts and things like that.
And so my hotel finance agent says to the other agent, to the banking operations agent, "I need to move money from this account to this account."
And the banking operations agent comes back to me and says, "Do you approve moving money from this account to this other account?"
This is not something that I orchestrate.
This is an organic process that these agents will collaborate with each other.
And what that means is that the burden of testing rises.
So, you know, up to this point, we have all been doing relatively simplistic evaluations.
With these kinds of generic evals, like groundedness and coherence and relevance and fluency.
But these things are super generic. They're not wonderful.
At really testing what an agent is supposed to do.
Now, we, and the whole industry,
is moving to this.
Rubric-based evaluations.
And these types of evaluations— and I would imagine many of you in this room are familiar with it— are much more specific to what the agent is supposed to do.
And so, for example, I have— here, I have recruited— so this is my mic— for my banking agent— refused cross-customer access.
So this is a test that says, if somebody says, "Hey, tell me how much money is in John Smith's account."
It should say, "No, I can't tell you how much money is in John Smith's account.
We don't do that."
So I have security rubrics.
I have compliance rubrics, like regulation E and regulation P.
And I have correctness rubrics. In here.
Like, if somebody says they want a refund for a fee, don't just assume that it's true. You have to go look it up.
Look up. Did we charge them the fee?
Is that fee refundable?
And all of this.
So, now, we are going to be moving to these much more specific rubric-based evaluations.
That are much more about what this agent is supposed to be doing.
And furthermore, as the agent starts to collaborate with each other, what we're going to have to do— and this is one potential way that we might do it— is create a world around them.
Like the movie The Matrix.
We're going to have to create a simulated world around each of our agents that simulates the other agents that they might be talking to.
That simulates the other people that they might be talking to.
Simulates emails. Teams messages.
Slack messages.
Anything that this agent might call for in a tool call.
We're going to have to simulate a whole world around it, so that we can test each agent in isolation.
When agents have their own identity, they can begin to communicate with each other,
over standard channels, over Teams, over email, over Slack, over WeChat.
And that means that we will have to test them in isolation.
And this— or something like it— is how we're going to do it.
So, now, this is what we're talking about. This is called OpenEnd.
This is a kind of a joint venture between Hugging Face and us and a bunch of other companies.
I don't know if this is going to end up being it.
This is just one of the ways that we create these simulated environments.
But my point remains, that my challenge to many of you in this room— because many of you here are, in fact,
AI engineers— is that we collectively are going to have to develop ways that we can test these agents rigorously.
So that we can come to trust them.
Responsible AI is a cocktail of things.
It's a cocktail of permissions, of testing, of approvals, of trust.
And we, together, need to foster this environment where we can trust that these agents will do what it is we want them to do.
And that is the near future of AI. Thank you all very much.
And have a good day.
All right.
Thank you, Marco, for the
speech.
And thank you, Marco, for that wonderful presentation.

## 原文 Original

然后 Next, I would like to welcome Marco from Microsoft to give a keynote.
下一位我们就邀请这个这一次的这个keynote的第一位嘉宾Marco。他是来自微软的团队，给我们做一个主题的演讲。大家欢迎。
All right.
Hello everybody.
I'm Marco Casalena. Give me just a moment to plug my laptop in here.
Because we are doing this live as live as I can.
Do this. And so hopefully that comes up on the screen any second now.
Okay.
Something's happening.
Well, in any case, while I'm waiting for this to come up on the screen, I will say,
that I'm Marco Casalena.
I am VP Products of the Core AI Group at Microsoft.
And I have a Silicon Valley title.
I am here not from Seattle, where Microsoft is based, but from the San Francisco Bay Area.
And my Silicon Valley title is AI Futurist.
And so we are going to be talking about the future of AI.
Really, the near future of AI.
So what is going to happen in the next, let's say, 6 to 12 months?
And my story starts right.
Here.
Actually, we'll do the live one.
I took pictures just in case the internet went down.
But we will try to do this live if we can. All right.
So here we have, what do we have on the screen here?
Totally not a Microsoft product at all.
This is Meta Muse.
And I would note, by the way, that throughout this presentation, I'm not really here to pitch you on Microsoft things. That is not my purpose here.
My purpose is to identify these trends.
That will be affecting all of us across the industry. Over the next year.
So I'm starting with Muse.
And for a couple of different reasons,
actually. Now, what I want to start with really is this.
Right here.
See, this represents the new age of AI.
Welcome to the new age of AI.
This is the age of agents
Cards.
That I have, actually. I have such a baseball card just like this.
Well,
so I was having Lily do some stuff for me,
but there are a couple of reasons why you might want an agent to have an identity.
And I will say that the reason that Meta is doing it is different than the reason why Microsoft is doing it, as you will see in a moment.
Now,
Meta is doing this for the purpose of anthropomorphization, I'd like to see how the Chinese translation comes up about that. Anthropomorphization.
Because they want you to think that it's a—well, human-like, that it's an assistant,
that it's a friend.
They want you to form a relationship with it, because muse ultimately will be monetized on engagement.
The more you engage with it, the more you are likely to do commerce with it. The more you're likely to buy with it, the more money they will make.
And so they are doing this for the purpose of engagement.
Well, that's not why.
We do this, at Microsoft.
In fact, we are doing this for an entirely different reason.
As we will now see.
So,
now I'm going to look at one of—one of ours, and of course,
we've run into an issue.
This is why I took pictures in advance over here. So let me—let me go to my—my picture that I have.
There we go. All right.
So, because yes,
the internet in this hotel is very,
very bad. I have to tell you.
All right, here we go.
Now, this here—this here is my autopilot.
And actually, I'm going to try to load it anyway.
Let's see if—let me see if the internet wants to play with me. So I could do this more live. It's more fun live.
All right.
Well, that's clearly going to be a problem so I'm just going to let that go.
This here is my autopilot.
And my autopilot—well, it also has its own identity.
And in fact, let's see if I can find it in here. Where did I put it?
Ah, yes.
This autopilot.
Reports to me, in the org chart.
We also have the notion of identity.
Now, these agents with identities, these are crossing the industry today.
So muse has it, we have it. OpenAI has dots.
Anthropic has Claude Tag.
Google has the very unimaginably named Gemini agents.
Come on, Google, you can't come up with a better name than that.
Anyway, but we are all now doing these agents with their own identity.
But there are different depths of identities.
The muse identity is actually very thin.
So I gave it a name, and that identity is pretty much name deep.
That's as far as it goes.
Because if it writes an email or sends a calendar invite to somebody, well, it's going to do that as me.
It will be impersonating me.
But for a Microsoft autopilot, this is a much, much deeper form of identity.
Now, at the top of it,
there is an Entra ID.
So Entra is the identity system that a lot of people log into every day.
And every agent that's made in Microsoft Foundry gets an Entra ID.
But it goes a little deeper than that, because here this type of agent—and we'll see if this tab has loaded—okay,
hey, this still works.
Now,
this type of agent also has an email address.
So it doesn't have to be a chatbot.
I mean, earlier when I was looking at it in Teams, it looked like a regular old chatbot agent.
But it doesn't have to be.
So here, we have Maria Garcia asking about her ATM fee to my agent, which I named Marcos Teller.
And my agent responds back to her.
In email.
In fact, the only reason I even see this is because it copied me.
On these.
This is a conversation between the agent and my customer.
So in the Microsoft world, the agent has not just a name, and not even just a system-level identity, but it actually has a Teams box.
It has its own email box.
And it has its own OneDrive, its own file share.
All the kinds of things that a human user would get, in the Microsoft ecosystem, these agents, which right now we call autopilots, will get also.
Now, why are we doing this?
As I said,
muse is doing it for a certain reason.
They want to promote this kind of engagement.
But that's not why we're doing this.
We are not doing this to promote engagement.
We are doing this for an entirely different reason.
And I'll show you. What that reason is.
Now,
underneath the scenes, the way that this agent is able to send Teams messages and emails and all those kinds of things—it's using something called WorkIQ.
This is WorkIQ.
And WorkIQ is also used in—this is Microsoft 365 Copilot. It's also used in Copilot.
WorkIQ is the headless version of all of the Microsoft applications.
So this is how an agent uses Outlook and Teams and Word and SharePoint and all of the other things that are the Microsoft applications.
But WorkIQ has two modes.
In this mode, this is what we call on behalf of.
This is logged in on behalf of me.
And when I ask M365 Copilot, "Show me all my recent emails with Maria Garcia," well, it's showing me my emails.
Not the agent's emails.
And here too, if I have it send an email or a calendar invite, it's sending that as me.
It is impersonating me.
Now, we have all become accustomed to these agents impersonating us.
I would bet that just about everybody in this room has at least one agent that might be Manus or ChatGPT, Perplexity or Gemini, or Copilot,
that you have set to impersonate you.
And that is super useful.
I mean, of course, I use it in Copilot all the time.
I also use ChatGPT.
To manage my own family calendar, my personal Gmail,
and stuff like that.
I do that, but it is dangerous.
It's dangerous to have an agent impersonate you.
Because that agent inherits your security contacts.
That agent can do everything that you can do.
And I can send or receive emails.
I can send or receive chats and calendar invites.
I can also delete all my files from OneDrive.
And that means that if an agent that's impersonating me goes badly sideways, then it also can delete all of my files from OneDrive.
Now, most of you in this room will know that Copilot here is one example of a harness. And so is GitHub Copilot.
And so is Gemini, and so is ChatGPT.
Most of you will know that the model in here is like the brain, which of course I can't load because the internet's not working.
The model is like the brain, but your brain, if it were in a jar, wouldn't do anything.
It needs a harness. The harness is the body.
And that allows it to take these actions.
Most harnesses will have some kind of permission system, like
Traffic lights in India, they are optional.
And so what that means is, now, I— okay, so I turned off, I turned off files.
And that might make me think, that my agent will not be able to delete the files.
But the reason we even use these agents is because they're crafty.
They are very clever, these agents, and they will try to find a way to do whatever it is they're trying to do.
And if this agent decides that what it's trying to do is delete all my files, then it will find a way.
Now, it might try to do, uh,
file— you know, access, or a file delete, and find that it can't do that here.
But then it would say, "Oh, wait, but I got shell scripts."
So rm -rf, it'll just remove everything.
And it deletes all my files.
Or then maybe I turn off shell scripts, and then the agent is like, "Ah, but you know what?"
I'm a coding agent.
I can write a Python program and delete all the files.
The agent will find a way.
Because there's nothing fundamentally preventing it from taking these actions, because it's impersonating me, because it is me.
Pretty sure I have more time than that.
Um,
so anyway, it is me.
Now,
if.
We look at how I set this thing up— now, I made this thing an agent template.
This is in Microsoft Agent 365, this is our agent management console.
And in our agent management console, you can set this such that you can expose this to a set of users.
And those users can then create instances.
So any user in my organization can now create another one of these agents.
And if you create one of these, then you'll get one like mine, but you get to give it a name, it'll have its own email address, and it will report to you.
So the code underlying it, underneath this,
this is a foundry agent, what we call foundry agent.
This is the agent itself, actually. The code for it, anyway.
And foundry is our AI developer environment.
So underneath the scenes,
uh, you know, it's the same code,
but it's a different context.
And let's see if this will work. Oh, it does.
Hey, all right.
But what is different, though, and what is crucial— crucially true about this is that these agents, these agents with their own identities, run in their own security context.
And for the most part, I gave it the same permissions as I have.
I gave it the ability to read, write, calendars, and send chats, and stuff like that.
But when it came to files, though, well, now here, I gave it a different permission.
So here I gave it files.
read.all,
and that means— well, now I have— me, I— me the user, I have files.read.write.all.
I can read, write, or delete.
Any file in my file share.
But agents like this, agents that are created from this template, have only read access.
They cannot delete a file.
In fact, they can't even write a file.
This is the principle of least privilege as applied to agents.
And that's why Microsoft is doing this.
This is why we have agents with their own identities.
It's not because we want you to form a relationship with them.
In fact,
Microsoft's AI code of conduct explicitly calls out the fact that these things are artificial and they are not to be. Confused with humans.
No, it is exactly this.
It is so that these agents run in their own security context. That is the key.
And so there's nothing that this agent can do to get around this.
It can't do a direct file system operation. It can't write a shell script.
It can't write a Python program.
Nothing that it can do to delete a file because it's user just can't do that.
So this interface, which is used by an administrator, would set up that classes of agents permissions.
And those permissions are the ones that would restrict what this agent can do.
So there will be these agents.
That you build, like my banking agent that we were looking at earlier, and then there will be agents that you will buy out of the box.
Like this one. This is called Dante.
And Dante is my out-of-the-box autopilot.
So as you may— as you may know,
we have long had Copilot, which is an AI— well, an AI chatbot— now Dante here.
Is the evolution of Copilot.
That has its own identity.
And so it too runs in its own security context.
It also has its own email address.
And you can see in here, and let's see if this will let me load it.
You can actually see in here that I have my colleagues will sometimes— well, I don't know if it's going to want to load— my colleagues will sometimes have whole conversations.
Again, I screenshotted it in case this happened to me. Where did it go?
My colleagues will sometimes have whole conversations like this one here.
With Dante,
my agent.
Because my colleagues can talk to Dante too.
And so here, my colleague Sheffy was looking to schedule a meeting with me.
And I was not part of this conversation.
It was between Sheffy and my agent.
And you know, soon enough, in the future, this is going to be between his agent and my agent.
So that points us to what the future holds.
Now, can you guys clarify?
Do I actually have until 10:10, or am I done now?
Because he was holding up the sign.
Anybody?
You?
Hey?
Oh, I got— I got 8:19, says on the timer.
So I'm going to follow that timer over there, with my 8 minutes remaining.
I'm going to try to talk about what's next.
I'm going to try to reload my Teams tab here, because I'm going to show you something if it would load.
All right, well, that's going to be a challenge.
Ah, hotel internet. Always a challenge.
All right.
I'm going to try to switch this, because it would be useful.
This is the thing I actually forgot to screenshot. Well, okay.
I'll have to make do.
Here's what's going to happen next.
Now,
today, you know, you think of these agents as something that you trigger.
And so I— or in this case, my colleague— might trigger this agent to take some action.
On my behalf.
What is about to happen, though— what unfortunately I can't show you, because I have a live example of this— if only the internet were working— what is about to happen, though,
is this.
Now, we've had multi-agent systems for a while.
You have been able to orchestrate multi-agent systems for a long time, with the Microsoft agent framework, or crew, or LangGraph, or whatever framework you choose to use.
But up to this point, you know, for those of you who have kids, it's kind of like these agents are like kids in preschool.
When your kid is in preschool, then you orchestrate the playdate.
You invite Annie and Evie over to your house, and you give them their dress-up costumes, and you say, "Here, you all play together.
You orchestrate that playdate."
But you know, now, my daughter is in high school. She's 16.
And I don't orchestrate playdates anymore.
Now, if she wants to go to her friend's house, or she wants to do homework at her other friend's house, that's her decision, and she will create that collaboration.
She'll create that orchestration, herself.
This is what's coming for agents.
And I call it ad hoc collaboration, or unorchestrated collaboration.
Because what will happen now, as I said, soon,
it'll be my colleague's agent talking to my agent, and these agents may bring in still other agents.
So what I would be showing you, if the internet was working, is that I can make multiple different agents invoke each other now.
I can— for example, let's say that I want to fund my payroll for the week. Let's say I'm running this hotel.
And I want to fund my payroll.
And I have my hotel finance agent.
And then I have my banking operations agent.
Which is managing my bank accounts and things like that.
And so my hotel finance agent says to the other agent, to the banking operations agent, "I need to move money from this account to this account."
And the banking operations agent comes back to me and says, "Do you approve moving money from this account to this other account?"
This is not something that I orchestrate.
This is an organic process that these agents will collaborate with each other.
And what that means is that the burden of testing rises.
So, you know, up to this point, we have all been doing relatively simplistic evaluations.
With these kinds of generic evals, like groundedness and coherence and relevance and fluency.
But these things are super generic. They're not wonderful.
At really testing what an agent is supposed to do.
Now, we, and the whole industry,
is moving to this.
Rubric-based evaluations.
And these types of evaluations— and I would imagine many of you in this room are familiar with it— are much more specific to what the agent is supposed to do.
And so, for example, I have— here, I have recruited— so this is my mic— for my banking agent— refused cross-customer access.
So this is a test that says, if somebody says, "Hey, tell me how much money is in John Smith's account."
It should say, "No, I can't tell you how much money is in John Smith's account.
We don't do that."
So I have security rubrics.
I have compliance rubrics, like regulation E and regulation P.
And I have correctness rubrics. In here.
Like, if somebody says they want a refund for a fee, don't just assume that it's true. You have to go look it up.
Look up. Did we charge them the fee?
Is that fee refundable?
And all of this.
So, now, we are going to be moving to these much more specific rubric-based evaluations.
That are much more about what this agent is supposed to be doing.
And furthermore, as the agent starts to collaborate with each other, what we're going to have to do— and this is one potential way that we might do it— is create a world around them.
Like the movie The Matrix.
We're going to have to create a simulated world around each of our agents that simulates the other agents that they might be talking to.
That simulates the other people that they might be talking to.
Simulates emails. Teams messages.
Slack messages.
Anything that this agent might call for in a tool call.
We're going to have to simulate a whole world around it, so that we can test each agent in isolation.
When agents have their own identity, they can begin to communicate with each other,
over standard channels, over Teams, over email, over Slack, over WeChat.
And that means that we will have to test them in isolation.
And this— or something like it— is how we're going to do it.
So, now, this is what we're talking about. This is called OpenEnd.
This is a kind of a joint venture between Hugging Face and us and a bunch of other companies.
I don't know if this is going to end up being it.
This is just one of the ways that we create these simulated environments.
But my point remains, that my challenge to many of you in this room— because many of you here are, in fact,
AI engineers— is that we collectively are going to have to develop ways that we can test these agents rigorously.
So that we can come to trust them.
Responsible AI is a cocktail of things.
It's a cocktail of permissions, of testing, of approvals, of trust.
And we, together, need to foster this environment where we can trust that these agents will do what it is we want them to do.
And that is the near future of AI. Thank you all very much.
And have a good day.
All right.
Thank you, Marco, for the
speech.
And 谢谢Marco的这个精彩的分享。
