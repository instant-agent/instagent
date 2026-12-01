# 用YouMind构建适合个人成长的Personal Agent
# Building a Personal Agent for Growth with YouMind

讲者 Speaker：Baoping Wang (Yubo)
时间 Time：2026-11-05 13:46–14:06（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 注意：Transgull 在这场开始之后才开始转录，开头的部分没有记录。/ Transgull began after this talk had started: its opening is not in the transcript.

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

读出来就是从最开始的话，我觉得是整个让Personal Agent的一个开始吧。
对，然后今天要分享的话，就是到当下的话，就是从就是各种瞎，然后到各种那个办公的Agent，然后到现在像Muse，
然后还有那个Global Vault，就整个目前的Personal Agent的话，我觉得是就非常的如火如荼，
就各种那大厂，那模型厂商，然后创业者，其实那纷纷在入场。
然后今天要讲的话是我自己的一个实践，就是可能在寻找那另外一条路吧，就是谈用UMind如何构建一种那个不一样的一种那Personal Agent，然后对那每个人会有些帮助。
好，OK。
对，这个就是我关注到的，从25年11月，然后从瞎开始，
就整个那个今年就是在Personal Agent这一块的一些关键时间节点，然后Tom和那个Instant的，
其实是今年6月份和和8月份就已经有了，他们去连接邮箱，然后连接Slack，做一些就是像那机率这一块，
其实发展很快。
然后还有一一个点，其实是今年6月6月23号，是那个Claude Tag，就在这不知道有没有用，
其实它也是我觉得是一个看起来是企业级的一个一个Agent，但实际上它在就是那个人性上，就是它知道是什么时候跟你聊天，什么时候不跟你聊天，
就是目前那Claude Tag的话，是我自己有用过将近那两个月，是体感最好的。
其实它是让6月份就有了，然后再往下的话，就可能是最近大家在9月份和11期间有接触的，像那Global Vault，然后Muse，
然后包括像那俊元他们有在做那Today，然后还有一系列产品，包括就包括Minus有发表，有Q，还还有那个Dose，
就相信在座的应该就是投屏里面的这些PA有用过的，能够举个手吧。大概看一下有多少人有实际用过。
OK，比我想象中要少呀，虽然只有可能1/5的人有用过。对，这个但都大家都包应该都用过吧。
OK，用过豆包就算用过Agent，所以也没啥。
OK，我们就往下，就是我们看这些从从年底去年年底到现在，真的是全面那个下场，
非常非常多的那Personal Agent，然后都在做这些事情，就非这真的是那非常有意思。
然后我们去那掰开看，看它那工程的一些那个技术细节的话，我们发现那基础上基本上就大家都在做这几件事情。
第一块是那Memory，就是在做一些就是那个记忆，然后包括基于各种你的资料，你的记忆，尝试去那理解你，然后帮你去建那Profile，
然后往上的话，然后通过各种那连接器，就是能够把你的那个Gmail呀，还有就各种信息能够拿到，就是其实实际上感知你的话，
相当于是一个传感器，就通过各种方式，让那个Agent能够看见你看见的世界，能够读到读的你，
你要读过的资料。
然后然后再往上的话，就是这一件那PA里面，就是在整个那个主动性，会比会比那Coding Agent会更加主动，
就是再很多情况下会会有Schedule，然后你可以设各种地区任务，然后它会主动那个触达你。
所以在这块也是很好玩的，然后包括当然有一块是绕不开的，甚至在目前可能真的做好的也不多，就是目前全全线和那隐私这一块，
所以从工程技术上来看的话，其实整个那Personal Agent可以说能力上是差不多的，其实大家从从纯粹那工程上，
我觉得都是在做在做最这些事情吧。
核心区别是那场景，然后回到场景的话，我觉得这边比较有意思了，就是每个Personal Agent那主打的场景可能都会有些不一样，
像那Tom的话，像那Tom AI其实核心让它把那个Gmail给连接之后，
你发现真的是感觉Tom AI做了一个比Gmail还好的邮件客户端，真的把你的邮件管得很好。
对，然后像那Global Vault也是，就总之在这里面，大家如果有尝试过的，
基本上目前的Personal Agent都在帮你处理很多生活杂事，帮你在看邮件，然后做会议纪要，然后简报或者写周报之类的，
就总之很多很多事情都在做。
然后还有一些比较比较有趣的，比如说在关注你的身体健康，它会根据一些健康数据，然后给你提醒，
然后会非常多的就是一些那场景。
对，对，就上面这些场景看起来很多，那我觉得很有意思，就是之前跟一个朋友在聊天，
我们说这么多场景里面，真的去细掰的话，会发现可能就两类场景，一个是把我们日常不想干的事情，
通过那Agent去去我们干掉，就是这是在解决我们的烦恼。
比如说有些订阅，不知道有没有取消，通过Agent帮你去取消，其实那个这这个场景还是真的是一个烦恼。
一旦帮你解解决之后的话，是挺方便的，包括定像一些订票呀，然后就是邮件啊，就是就这是一块，帮你解决你不想干的事情，
是解决烦恼。
然后第二块的话，其实就是也是目前在那自媒体圈会比较比较流行，有了那Personal Agent之后，
就终于可以开始做内容自动化工厂，
然后让自己的各种碎片时间无缝那个利用起来，然后尝试去涨粉，去涨流量，
其实一定很多是满足内心里想被更多人关注的一个欲望。
甚至通过这种那流获取流量的方式，能够去挣钱。
所以那这是一个那欲望满足，但是无论是烦恼还是欲望，我觉得这都是很正常的一个一个需求吧，
其实能解决也都也都是那个很好的。
但是真的去想的话，
又发现那这两类其实更多是那向外的。
回到我们那内心里，我们真的有这么多烦恼吗？
这么真的有这么多那欲望吗？
是不是有个那Agent能够帮你去解决一些不太不太一样的东西？
我们来看那第一块，就是就是前面是那Muse的，是那个Art的王，他的一句话，通过那Muse让AI能够把一些让自己很烦的事情，
把它去那做到了，然后后续呢，你就能够把时间花在想做的事情上，
这是一个那Muse的一个美好那愿景。
但是实际上我们无论看中国还是海外，
就发现很多事情，
目前这个时代，第一个可能日常杂事，对于绝大部分人来说也没那么多，然后其实我们有很多时间，
但我们真正把这些时间真的真的会花在想做的事情上吧。
对，
可能不一定是我们的主观那个能东西，更多是各种环境，使得我们真正的时间去刷短剧了，去刷短视频了，或者去看那个TikTok了。
对，就整个其实哪怕有人把时间省下来，各种那Personal Agent发挥到极致，
真的能让我们把各种那烦恼的事情和那欲望都满足掉之后，我们真的会去干我们想做的事情吗？
这答案肯定是那否定的。
对，然后包括就是为什么我们很多时候，很多人无论熬夜到几点，包括我自己有段时间，可能哪怕一看一两点了，很困了，那这就是有点睡不着，
然后会打开手机，还要去可能刷刷短剧，或者看看那个X。为什么？
就是为什么人明明困了，还会想去在睡前花个半个小时一个小时，去刷各种媒体，其实这这这这里面，从心理学上来讲，
很大程度上是那补偿机制，就因为白天白天很多事情是身不由己，所以到了睡前，终于你就有了一些那自主权，所以你想去刷，
其实其实深夜刷手机是一种人的自由，是人在夺回自己那个选择权。
但是你看我们的Personal Agent能够帮我们夺回那主动权吗？
你想感觉是那做不到的。
所以就是怎么说呢，就是有没有那个Personal Agent，那个Personal Agent最重要的不是Agent，
是前面那个Person，是Person是人，人的主动性如何在这一届Personal Agent里面有没有人去关注，让更多人更加关注自己的那个主动性。
OK，就是所以回到这点，我觉得可能在座的像参加线下会议，一定程度上都不是说想着天天刷抖音的，而是一定在内心里，
除了烦恼和欲望之外，还是想学会，
比如说学会更好的创业，然后来来会场去教一些朋友，在内心里会有想做的事情，想去比如说无论是OPC还是创业，想把自己的那作品给做出来，
在内心里一定是有自己想做的。
但这跟小素描，我觉得是一定程度上是本质最本质最足的。
其实我们每个人都有这个能力，我们除了烦恼和欲望之外，我们的本心其实都是非常之好。
对，我们我们更需要的，可能需要一些东西，一些环境，
来把我们本心的这个东西给点燃。
对，然后点燃的方式之一的话，我我自己两三年的一个时间，我觉得就是创作，就是AI，我们叫在国内叫AI GC，是生成式内容，生成的话，
其实是让这种生成能力，是让我们在座的每一个人在内容创作这一块，可能都有了一种更更好的那个选择权。
我们之前在门户时代，在报纸时代，是看那个别人去编辑好，选择好的东西，然后到那搜索时代，内容极大丰富，
我们通过谷歌可以去搜索，然后到了到了金融头条，到到抖音，然后到了红果，我们其实一直被那个推荐给牵走，彼此带走。
其实消费侧，我们那被动消费，我们丧失选择权的消费，其实已经已经到了尽头。
所以我们一定程度上我个人会觉得，目前有个小趋势，有个那未来，就是我们可能在这个时代，更多的情况下，应该要从从那种消费侧逐步去走向那个创作侧。
对，然后整个UMA的要做的事情，就基于那上面的一一个一个想法，
就是更更多想做的，可能不是那Personal Agent，而而真正需要的，就是其实创造一种环境，
因为人是人是环境的反应器。
对，无论是微信，还是UMA的，还是任何一个产品，它都在营造一个环境。
所以UMA的想做的，就是你和AI和你的那个很多那个Agent一起，更好的去去创作。
而且这个创作更多是给自己看的，这边我分享一个数据，就是目前的UMA的大概已经有上千名，
是那个Max的那个付费用户，就一个月那付100刀的，然后在那Max用户群里面，每周每个月平均会做15个PPT。
对，我当时很好奇，当时以为UMA的在在进军那PPT界，在在和Gamma和那JazzBug在竞争。
对，我说完蛋了，因为那Gamma可能和JazzBug都还是有，就是资金雄厚度会比我多。
如果如果真的做PPT的话，可能那没机会。
但是我后来发现，这个用户访谈又发现，就是很很有意思，很多人在UMA的做PPT是做给自己看的，中间做15个PPT里面，
一个月平均两天做一个PPT，中间15个里面，只有一两个会给别人看。
所以所以在在这个里面，是就真的那很有意思。
就包括海外有个产品是谷歌有做那个Notebook LM，就它里面也有一个很很好玩的东西，很多人在上面做播客，做视频概览，
做PPT，做信息图，其实都是那给自己看，其实并不是给别人看的。
所以给自己看的需求，能够能够越级，就是在ToB ToC之外，还有ToM，能够让自己有所不一样，有所成长，其实也是一个很大的市场。
OK，然后整个UMA的从功能上，其实我觉得跟大家都差不多，就是那Memory啊，Scale啊，这些东西。
所以这个我觉得是几乎做从工程去解构的话，任何Personal Agent产品都差不多，大同小异。
但最终还是回到场景，回到场景上，目前UMA的核核心答案，能够两个场景，第一个场景的话，是那Create to Learn，
就是通过学习的方式去创作，是那费曼学习法，就是你得把东西给能够通过自己的方式讲出来，或者做成PPT，或者写成一篇那文章。
在在这个过程中，
你对一个主题，然后对自己的一个那好奇，你会那学的更多。
对，这之前之前有个朋友开玩笑说，说UMA的其实是全球第一个第一个那个费曼Agent。
对，
这个确实没有人做过，而且我感觉也确实很贴切，就是如果大家对费曼学习法有有听过的话，想实践的话，
UMA的应该是一个不错的工具。
然后这是第一块，是Create to Learn，然后第二块我觉得也很重要，因为纯粹乐，就是学习和创作，
创作和学习，如果不能正循环也不行。
如果在这种情况下，
还可以那Create to Learn，就就然后这个乐，当然包括去变现，通过就是各种方式去接商单，成为那自媒体，然后这是一种乐。
然后这个乐的话，
我觉得也包括你去营那个迎娶别人的那个连接和信任，比如说你之前从来没有发过小红书，
然后你通过UMA的第一次去那做出了一些好看的图文，然后你去发小红书，有了第一个点赞，有了第十个点赞，
第100个点赞，这种那个乐，就是你赢得的是一种你的那连接感和一种一种，当然就是其实是内心的喜悦，就像那个这一块，
我觉得去迎娶，通过AI工具去迎娶你内心的一个喜悦和成长，也是一种非常重要的，一个乐。
对，而且而且我们很多时候在这个时代，可能是不存在怀才不遇，但同时就是其实不存在怀才不遇，但是存在自己没有才华。
对，就是我们每个人可能有天赋，我们生下来在某些点上，可能都会或多或少会有一些那个天赋点啊，但这些天赋点要变成才华，
是需要经过刻意练习的。
然后这种刻意练习，可能真的有时候也要花个几万，可能不一定要到10万小时，但是几万小时是需要的。
这几万小时在AI时代，通过AI工具，可以把这个刻意练习的10万小时可以急剧的加剧，
可以迅速让你之前没有做过拍过影视，那个没有做过那个音乐，通过AI你是可以快速去那加快这个进程。
对，哎，
我天呐，这是目前UMA的打的两个核心场景，
就是一个是学习，一个是真的去把它去变现也好，去发自媒体也好，去做那个内容的，一些那正反馈。
对，然后我举一个具体的案例，然后目前投屏的这个Slides，其实就是昨天晚上和今天今天上午，我在那UMA的里面去去做的，
并且大家看这个投屏的话，是一个那真实的截屏，其实我就是打开UMA的，然后新建一个Session，
一个Task，跟他去说我要来AIE，要做那个分享，然后大概想讲什么，
然后大概他就把整个PPT给跑过来，就那跑出来了。
然后有了这个初稿之后，
然后你再产出的话，你就可以不断的去跟他去做交流，把这个PPT不断按照你的想法去做出你想要的样子，
然后整个PPT做完的过程，其实既是做PPT，更多其实是也是我自己的一个思路的那梳理，是一种那个学习和成长，是那这一块。
还挺有意思的，就是并且就每一轮那个下来之后，就他都会那更加懂我，因为把记忆和偏好在每一轮那交互里面，其实在UMA里面都沉下来了，
就比如说像因为这这个PPT改的比较多，他第一版的时候，他其实PPT里面有带那个页脚，因为目前这个是那个图图片法，
所以我会告诉他，在这个PPT里面，后续生成的页面就不要去带那个页脚，因为修改起来很麻烦，然后他就只要说一次，然后他就能记住，
然后然后更好玩的就是，在这个PPT里面，关于UMA的理解，其实他是把我过往一年多跟他的那个交互，那所有的一些资料，一些记忆，
他都记住了，就他可能比我还懂那个UMA的，但他懂的是UMA的过去和当下，但是我知道的是UMA的未来，
所以我跟他就会形成一种很好的那互补关系，就我会告诉他UMA的应该去往何方，然后他知道UMA的之前那经历过什么，所以他就会和我一起去把这个Slides给做出来。
OK，对，那这个也是是我们自己也是UMA的很多客户，非常常见的那四个阶段，因为UMA的做创作就写文章，做图片，做PPT，
做视频，基本上都会经历过这四个阶段。
第一个阶段就是跟用那个豆包一样，就是直接跟他说，说完之后然后这个这个Agent会给你一段一段那输出，然后这种情况下，
其实我觉得所有Agent都差不多，而且他的核心差异是来自于那模型跟产品本身是关系不大的，这这是直接写的阶段，
然后第二个阶段就会稍微往前一步，就是你会带着你的一些私有化资料给他，
你把一些文件，你的一些一些日记，你平时的琐事所想，平时的那录音，然后都给到他之后的话，然后在第二个阶段，
你就已已经是可以他帮你干活了，就能写周报之类的。
对，但这个还谈不上创作，是属于那第二阶段。
第三阶段的话，其实就是你可以把你的一些一些东西，
比如做PPT，做某种那类型的PPT，你可以直接做完之后，让他沉淀为一个那Scale，然后这个Scale的话，
他他就会不断去减少你的一些那个日常的一些事情，
然后就往前做。
然后最后的话，甚至目前你可以把PPT一键那个转成视频，你就可以实现，就那一鱼多吃，
就是让很多情况下可以尝试那个不一样的一些那个事情。
对，
然后最后三页的话，我觉得就想讲一下，就是目前看到的市面上的各种Person Agent，我觉得目前更多跟你订票呀，邮件呀，
找流量呀，反正干很多很多事情，但实际上都是在尝试减少你的烦恼，然后能够增加你的欲望。
但是但这都是向外求的，然后回到向内求的话，我觉得是我们我们希望学会一种新的能力，我们学会想心中有有的某件事情想做的更好，
在这个层面上，我觉得是UMA的如果有向内求的一些欲望，可以尝试下那UMA的。
对，然后还有一个也是我觉得也是跟少数朋友有提到过的，就是目前这个时代很多时候做产品都要想到谈谈成吃，
那很多都把人性往往都就是让人放弃选择权的方式，让人更贪更撑更吃的方式去走。
但是我觉得这个时代可能更有意思的事情，借助模型，借助那Person Agent是有机会让每个用户更加有那界定会，
其实界的话就是取舍，你知道那不做什么，这是非非常非常重要，生业了是不是不应该再刷手机了，然后定的话就让你培养那个专注度，
能够让你更专注的，能够把这事情给完成。
那会的话就是更加懂得怎么去选择。
OK，然后最后一页其实我觉得就是UMA的一个地位吧，就是可能今天是那Person Agent的一个场，
但是确实我觉得Person Agent可能交给那大层面去玩吧，那是对于创业者来说，也许做一个跟环境相关的，
人事环境的反应器，用户是环境的反应器，
做一个更好的创作型的Studio，可能会更有机会。OK，谢谢大家。
好，感谢郁博老师。

## English

Looking back, I think that was really the start of the whole Personal Agent journey.
Right. So today I’d like to talk about how we’ve gone from all sorts of early experiments, to workplace agents, and now to things like Muse.
And then there’s Global Vault. I think the whole Personal Agent space is really taking off right now.
All kinds of major tech companies, model providers, and startups are entering the space.
So today, I’ll share what I’ve been working on: exploring another path, using UMind to build a different kind of Personal Agent—one that could be helpful to everyone.
Okay.
Right. This is something I’ve been following since November 2025, starting with Xia.
These are some of the key milestones in the Personal Agent space this year, including Tom and Instant.
They actually had that back in June and August this year: connecting to email and Slack, and doing things like scheduling.
Things have moved really fast.
And another milestone was June 23 this year, when Claude launched Tasks. I’m not sure if anyone here has tried it.
It may look like an enterprise-grade agent, but what makes it feel human is that it knows when to talk to you—and when to leave you alone.
I’ve been using Claude Tasks for almost two months now, and so far, it’s given me the best experience.
It was actually available back in June. Moving down the timeline, there are the ones people may have come across more recently, between September and November, like Global Vault and Muse.
And Junyuan’s team has been working on Today, along with a whole series of products, including ones announced by Minus, like Q and Dose.
If you’ve used any of the personal agents shown on the screen, could you raise your hand? I’d like to get a sense of how many people have tried them.
Okay, fewer than I expected—maybe only about a fifth of you have tried them. But I assume everyone’s used Doubao, right?
Okay, if you’ve used Doubao, that counts as having used an agent, so that’s fine.
Okay, let’s move on. Looking at everything from the end of last year to now, it really feels like everyone has jumped in.
There are so many personal agents doing these things now, and it’s really fascinating.
When we break them down and look at the technical details, we find that, fundamentally, everyone is doing the same few things.
The first area is memory: using your data and past interactions to understand you and build a profile of you.
Then, on top of that, they use various connectors to access your Gmail and other information, so they can actually get a sense of who you are.
It’s essentially a sensor: it gives the agent different ways to see the world as you see it and read what you read.
The materials you’ve read.
And beyond that, personal agents are much more proactive than coding agents.
In many cases, they have scheduling features. You can set up recurring tasks, and the agent will proactively reach out to you.
That’s another interesting area. And, of course, there’s one issue we can’t avoid—one that few have really solved so far: security and privacy.
So, from an engineering perspective, personal agents are all fairly similar in what they can do. Purely on the technical side, everyone is...
I think everyone is working on pretty much the same things.
The key difference is the use case. And that’s where things get interesting: each personal agent may focus on a slightly different set of use cases.
For example, with Tom AI, the key is connecting it to Gmail first.
You realize Tom AI has built an email client that feels even better than Gmail. It really does a great job of managing your inbox.
Right, and Global Vault is similar. Anyway, if any of you have tried these...
Right now, personal agents mainly help with everyday tasks: managing your email, taking meeting notes, and putting together briefings or weekly reports.
In short, they’re doing all sorts of things.
And there are some more interesting uses, too. For example, an agent can keep track of your health data and send you reminders based on it.
And there are many more use cases like that.
Right, right. There seem to be a lot of use cases here. Something interesting came up when I was talking to a friend recently.
We were saying that if you really break down all these use cases, they probably fall into two categories. One is taking care of the everyday tasks we don’t want to do.
We use an agent to take those tasks off our hands—that’s one way it solves our everyday frustrations.
For example, you might have subscriptions you’re not sure you’ve canceled. Having an agent check and cancel them for you would solve a real headache.
Once an agent takes care of those things, it’s really convenient—booking tickets, handling email, and so on. That’s one category: doing the things you don’t want to do.
It’s about taking care of hassles.
The second category is something that’s also quite popular in the creator community right now: once you have a personal agent…
…you can finally build an automated content creation pipeline.
It lets you make the most of every spare moment and try to grow your following and traffic.
A lot of it really comes down to the desire to be noticed by more people.
You can even make money by generating traffic this way.
So that’s about fulfilling a desire. But whether it’s solving a hassle or satisfying a desire, I think both are perfectly normal needs.
And if these agents can meet those needs, that’s a good thing.
But if you really think about it,
You realize that both of these are actually more outward-facing.
But if we look inward, do we really have that many worries?
Do we really have that many desires?
Could an agent help you with something a little different?
Let’s look at the first point. It’s a quote from Art Wang of Muse: with Muse, AI can take care of some of the things that really bother you.
Once it takes care of those things, you can spend your time on what you actually want to do.
That’s the vision behind Muse.
But in reality, whether we look at China or the rest of the world,
we find that a lot of things...
These days, most people don’t have that many everyday chores to deal with, and we actually have quite a lot of free time.
But do we actually spend that time doing what we really want to do?
Right.
Maybe it’s not entirely a conscious choice. Our surroundings play a bigger role, and we end up spending that time watching short dramas, scrolling through short videos, or browsing TikTok.
Right. Even if personal agents did everything they could to save people time,
If they really could take care of all our hassles and satisfy all our desires, would we actually go and do what we truly want to do?
The answer is definitely no.
Right. And that’s part of why so many of us stay up late. I went through a period when, even at one or two in the morning, I’d be exhausted but still couldn’t quite fall asleep.
Then I’d pick up my phone and scroll through short dramas or check X. Why?
Why do we still spend half an hour or an hour scrolling through social media before bed when we’re clearly tired? Psychologically speaking, there’s something going on here.
To a large extent, it’s a way of compensating. So much of your day is out of your control that, when bedtime comes, you finally have a bit of freedom to choose what you do. So you want to scroll.
Scrolling on your phone late at night is, in a way, an act of freedom—a way to reclaim your sense of choice.
But can our personal agents really help us reclaim that sense of control?
It doesn’t seem like they can.
So, how should I put it? Whether or not you have a personal agent, the most important part isn’t the “agent.”
It’s the “person” part—the human being. Is anyone in this wave of personal agents paying attention to human agency and helping people become more aware of their own power to choose?
Okay, so coming back to that point, I think those of us here at an in-person event probably don’t want to spend all day scrolling through Douyin. Deep down, we must all...
Beyond our worries and desires, we still want to learn how to…
For example, you might want to learn how to build a better business, or come to an event like this to share what you know with friends. Deep down, there’s something you want to do—whether it’s starting a one-person company or a larger venture, you want to bring your own work to life.
Deep down, there’s something you want to do.
But I think this is, in a sense, the most fundamental thing.
The truth is, we all have this capacity. Beneath our worries and desires, we’re fundamentally good at heart.
Right. What we may need more than anything is the right kind of support and environment.
To ignite that spark within us.
Right. And one way to ignite that spark, I’ve come to feel over the past two or three years, is through creating with AI. In China, we call it AIGC—AI-generated content, or generative content.
It gives everyone here a much wider range of options when it comes to creating content.
In the days of newspapers and web portals, we read what others had edited and selected for us. Then came the age of search, when content became vastly more abundant.
We could search for things on Google, but then came news feeds, Douyin, and later Hongguo. Ever since, recommendation algorithms have been leading us from one thing to the next.
On the consumption side, passive consumption—where we’ve lost the power to choose—has reached its limit.
So personally, I see an emerging trend—and perhaps a glimpse of the future: in this era, we may need to move gradually from consuming content to creating it.
Right. And everything UMA is trying to do is built on that idea.
What we really want to build may not be a personal agent, but an environment that makes creation possible.
Because people respond to their environment.
Right. Whether it’s WeChat, UMA, or any other product, each one creates an environment.
So what UMA aims to do is help you create better work together with AI and your many agents.
And a lot of that creation is just for yourself. Here’s one data point: UMA currently has over a thousand users...
They’re Max subscribers paying $100 a month, and on average, each of them makes 15 presentations a month.
Right. I was curious at the time—I thought UMA was getting into the presentation business and competing with Gamma and JazzBug.
Right, I thought, “We’re in trouble,” because Gamma and JazzBug probably have much deeper pockets than we do.
If we were really trying to compete on presentations, we probably wouldn’t stand a chance.
But then, through user interviews, I discovered something interesting: many people make presentations in UMA just for themselves. Of the 15 presentations they make...
They make about one presentation every two days, but out of those 15 in a month, they only share one or two with other people.
So that’s what makes this really interesting.
Google has a product called NotebookLM, and there’s something really interesting happening there too: lots of people use it to create podcasts and video overviews.
They make presentations and infographics mainly for themselves, not to show other people.
So there’s a real demand for things people make for themselves. Beyond B2B and B2C, there’s also “To Me”—helping people grow and become a better version of themselves. That’s a huge market too.
Okay, in terms of features, I think UMA is pretty similar to everyone else—memory, scale, and things like that.
So I think if you break it down from an engineering perspective, pretty much every personal agent product is built along similar lines.
But ultimately, it comes back to use cases. Right now, UMA focuses on two core scenarios. The first is “Create to Learn.”
It’s about creating as a way to learn—the Feynman technique. You need to explain something in your own words, whether that’s by making a presentation or writing an article.
In this process,
As you explore a topic you’re curious about, you end up learning more.
Right. A friend once joked that UMA was the world’s first Feynman agent.
Right.
No one’s really done this before, and I think the description fits. If you’ve heard of the Feynman technique and want to put it into practice,
UMA should be a great tool for that.
So that’s the first area: Create to Learn. The second is also important, because learning and creating can simply be fun.
Creating and learning need to reinforce each other in a positive cycle.
If that’s the case,
There’s also Create to Learn, where the fun can include making money—taking on brand deals through different channels and becoming a content creator. That’s one kind of reward.
And as for the fun part,
I think it also includes building connections and trust with others. For example, if you’ve never posted on Xiaohongshu before,
Then you use UMA to create some great-looking posts for the first time and share them on Xiaohongshu. You get your first like, then your tenth.
Then your hundredth like. The joy comes from feeling connected to others—and, of course, from that sense of happiness inside. That’s another part of it.
I think using AI tools to discover your inner joy and grow as a person is another really important kind of fulfillment.
Right. These days, it may not be that talented people go unrecognized. The real issue may be that we don’t actually have the talent we think we do.
Right. We may all be born with some natural gifts in certain areas, but turning those gifts into real talent takes work.
It takes deliberate practice.
And that kind of deliberate practice can take tens of thousands of hours—maybe not 100,000, but still tens of thousands.
In the age of AI, AI tools can dramatically speed up the tens of thousands of hours of deliberate practice it takes to develop a skill.
Even if you’ve never made a film or created music before, AI can help you learn and progress much faster.
Right, yeah.
Oh my gosh, these are the two main use cases UMA is focusing on right now.
One is learning; the other is putting what you’ve learned to use—whether that means monetizing it, posting on social media, or creating content and getting positive feedback.
Right. Let me give you a concrete example: the slides on screen are ones I made in UMA last night and this morning.
And if you look at the screen, this is an actual screenshot. I just opened UMA and started a new session.
I created a task and told it I was going to give a talk at AIE, along with a rough outline of what I wanted to cover.
And then it basically generated the entire slide deck for me.
Then, once I had the first draft,
You can keep talking to it and refining the slides until they look the way you want.
So making the slides wasn’t just about creating a deck. More importantly, it helped me organize my thoughts. It was a process of learning and growth for me.
It’s pretty interesting. With each round of interaction, UMA gets to know me better because it retains what it learns about my preferences.
For example, I revised this slide deck quite a bit. In the first version, it had footers on the slides, because the slides were generated as images.
So I told it not to include footers on any new slides, because they’re a hassle to edit. I only had to say it once, and it remembered.
And what’s even more interesting is that, for the part of the presentation about UMA, it drew on all the materials and memories from more than a year of our interactions.
It remembered all of that. It may even understand UMA better than I do—but it understands UMA’s past and present, while I know where UMA is headed.
So we complement each other really well. I tell it where UMA should go, and it knows what UMA has been through. Together, we create the slides.
Right. These are also four stages we see very often with UMA users. They use UMA to create content—writing articles, making images, and putting together presentations.
And making videos. They generally go through all four of these stages.
The first stage is like using Doubao: you tell it what you want, and the agent gives you a response in chunks. In that case,
I think all agents are pretty similar at this stage. The main difference comes from the underlying model, not so much the product itself. This is the direct-writing stage.
The second stage takes it a step further: you give it some of your own private materials to work with.
You give it files, journal entries, everyday thoughts, and recordings. Once it has all that, you move into the second stage.
At that point, it can start doing work for you, like writing your weekly reports.
Right, but I wouldn’t call that creating yet. It’s still the second stage.
In the third stage, you can take some of your own material…
For example, if you make a certain type of PowerPoint deck, you can turn the process into a reusable skill. Then that skill…
It’ll keep taking more of your routine tasks off your plate.
And then you keep building on it.
And ultimately, you can even turn a PowerPoint deck into a video with one click, getting multiple uses out of the same content.
That lets you try different things in a lot of situations.
Right.
And for the last three slides, I’d like to talk about the various personal agents on the market. So far, they seem to focus more on things like booking tickets and handling email…
…finding traffic, and all sorts of other things. But really, they’re all trying to take hassles off your plate and make it easier to pursue what you want.
But all of that is about looking outward. If we turn inward, I think what we really want is to develop a new ability: to take something we care about and learn to do it better.
In that sense, if you’re interested in looking inward, I think UMA is worth trying.
Right. And there’s one more thing I’ve mentioned to a few friends: these days, when you build a product, you often have to think about making it “Tantan-style”—bite-sized and easy to consume.
A lot of products appeal to human nature by nudging people to give up control and keep consuming more and more.
But I think what’s more interesting now is that, with AI models and personal agents, we may have a chance to give every user more agency.
“Jie” is about making choices—knowing what not to do. That’s incredibly important: should you stop scrolling on your phone? And “ding” is about developing your ability to focus.
It helps you stay focused and get the job done.
And “hui” is about knowing how to make better choices.
Okay, and the last slide is really about where UMA fits in. Today, we may be at the dawn of the personal agent era.
But honestly, I think personal agents may be something for the big players to tackle. For entrepreneurs, perhaps the opportunity is to build something that works with the user’s environment.
A person responds to their environment; the user is a product of their environment.
There may be a bigger opportunity in building a better studio for creators. Okay, thank you, everyone.
All right, thank you, Professor Yu.

## 原文 Original

读出来就是从最开始的话，我觉得是整个让Personal Agent的一个开始吧。
对，然后今天要分享的话，就是到当下的话，就是从就是各种瞎，然后到各种那个办公的Agent，然后到现在像Muse，
然后还有那个Global Vault，就整个目前的Personal Agent的话，我觉得是就非常的如火如荼，
就各种那大厂，那模型厂商，然后创业者，其实那纷纷在入场。
然后今天要讲的话是我自己的一个实践，就是可能在寻找那另外一条路吧，就是谈用UMind如何构建一种那个不一样的一种那Personal Agent，然后对那每个人会有些帮助。
好，OK。
对，这个就是我关注到的，从25年11月，然后从瞎开始，
就整个那个今年就是在Personal Agent这一块的一些关键时间节点，然后Tom和那个Instant的，
其实是今年6月份和和8月份就已经有了，他们去连接邮箱，然后连接Slack，做一些就是像那机率这一块，
其实发展很快。
然后还有一一个点，其实是今年6月6月23号，是那个Claude Tag，就在这不知道有没有用，
其实它也是我觉得是一个看起来是企业级的一个一个Agent，但实际上它在就是那个人性上，就是它知道是什么时候跟你聊天，什么时候不跟你聊天，
就是目前那Claude Tag的话，是我自己有用过将近那两个月，是体感最好的。
其实它是让6月份就有了，然后再往下的话，就可能是最近大家在9月份和11期间有接触的，像那Global Vault，然后Muse，
然后包括像那俊元他们有在做那Today，然后还有一系列产品，包括就包括Minus有发表，有Q，还还有那个Dose，
就相信在座的应该就是投屏里面的这些PA有用过的，能够举个手吧。大概看一下有多少人有实际用过。
OK，比我想象中要少呀，虽然只有可能1/5的人有用过。对，这个但都大家都包应该都用过吧。
OK，用过豆包就算用过Agent，所以也没啥。
OK，我们就往下，就是我们看这些从从年底去年年底到现在，真的是全面那个下场，
非常非常多的那Personal Agent，然后都在做这些事情，就非这真的是那非常有意思。
然后我们去那掰开看，看它那工程的一些那个技术细节的话，我们发现那基础上基本上就大家都在做这几件事情。
第一块是那Memory，就是在做一些就是那个记忆，然后包括基于各种你的资料，你的记忆，尝试去那理解你，然后帮你去建那Profile，
然后往上的话，然后通过各种那连接器，就是能够把你的那个Gmail呀，还有就各种信息能够拿到，就是其实实际上感知你的话，
相当于是一个传感器，就通过各种方式，让那个Agent能够看见你看见的世界，能够读到读的你，
你要读过的资料。
然后然后再往上的话，就是这一件那PA里面，就是在整个那个主动性，会比会比那Coding Agent会更加主动，
就是再很多情况下会会有Schedule，然后你可以设各种地区任务，然后它会主动那个触达你。
所以在这块也是很好玩的，然后包括当然有一块是绕不开的，甚至在目前可能真的做好的也不多，就是目前全全线和那隐私这一块，
所以从工程技术上来看的话，其实整个那Personal Agent可以说能力上是差不多的，其实大家从从纯粹那工程上，
我觉得都是在做在做最这些事情吧。
核心区别是那场景，然后回到场景的话，我觉得这边比较有意思了，就是每个Personal Agent那主打的场景可能都会有些不一样，
像那Tom的话，像那Tom AI其实核心让它把那个Gmail给连接之后，
你发现真的是感觉Tom AI做了一个比Gmail还好的邮件客户端，真的把你的邮件管得很好。
对，然后像那Global Vault也是，就总之在这里面，大家如果有尝试过的，
基本上目前的Personal Agent都在帮你处理很多生活杂事，帮你在看邮件，然后做会议纪要，然后简报或者写周报之类的，
就总之很多很多事情都在做。
然后还有一些比较比较有趣的，比如说在关注你的身体健康，它会根据一些健康数据，然后给你提醒，
然后会非常多的就是一些那场景。
对，对，就上面这些场景看起来很多，那我觉得很有意思，就是之前跟一个朋友在聊天，
我们说这么多场景里面，真的去细掰的话，会发现可能就两类场景，一个是把我们日常不想干的事情，
通过那Agent去去我们干掉，就是这是在解决我们的烦恼。
比如说有些订阅，不知道有没有取消，通过Agent帮你去取消，其实那个这这个场景还是真的是一个烦恼。
一旦帮你解解决之后的话，是挺方便的，包括定像一些订票呀，然后就是邮件啊，就是就这是一块，帮你解决你不想干的事情，
是解决烦恼。
然后第二块的话，其实就是也是目前在那自媒体圈会比较比较流行，有了那Personal Agent之后，
就终于可以开始做内容自动化工厂，
然后让自己的各种碎片时间无缝那个利用起来，然后尝试去涨粉，去涨流量，
其实一定很多是满足内心里想被更多人关注的一个欲望。
甚至通过这种那流获取流量的方式，能够去挣钱。
所以那这是一个那欲望满足，但是无论是烦恼还是欲望，我觉得这都是很正常的一个一个需求吧，
其实能解决也都也都是那个很好的。
但是真的去想的话，
又发现那这两类其实更多是那向外的。
回到我们那内心里，我们真的有这么多烦恼吗？
这么真的有这么多那欲望吗？
是不是有个那Agent能够帮你去解决一些不太不太一样的东西？
我们来看那第一块，就是就是前面是那Muse的，是那个Art的王，他的一句话，通过那Muse让AI能够把一些让自己很烦的事情，
把它去那做到了，然后后续呢，你就能够把时间花在想做的事情上，
这是一个那Muse的一个美好那愿景。
但是实际上我们无论看中国还是海外，
就发现很多事情，
目前这个时代，第一个可能日常杂事，对于绝大部分人来说也没那么多，然后其实我们有很多时间，
但我们真正把这些时间真的真的会花在想做的事情上吧。
对，
可能不一定是我们的主观那个能东西，更多是各种环境，使得我们真正的时间去刷短剧了，去刷短视频了，或者去看那个TikTok了。
对，就整个其实哪怕有人把时间省下来，各种那Personal Agent发挥到极致，
真的能让我们把各种那烦恼的事情和那欲望都满足掉之后，我们真的会去干我们想做的事情吗？
这答案肯定是那否定的。
对，然后包括就是为什么我们很多时候，很多人无论熬夜到几点，包括我自己有段时间，可能哪怕一看一两点了，很困了，那这就是有点睡不着，
然后会打开手机，还要去可能刷刷短剧，或者看看那个X。为什么？
就是为什么人明明困了，还会想去在睡前花个半个小时一个小时，去刷各种媒体，其实这这这这里面，从心理学上来讲，
很大程度上是那补偿机制，就因为白天白天很多事情是身不由己，所以到了睡前，终于你就有了一些那自主权，所以你想去刷，
其实其实深夜刷手机是一种人的自由，是人在夺回自己那个选择权。
但是你看我们的Personal Agent能够帮我们夺回那主动权吗？
你想感觉是那做不到的。
所以就是怎么说呢，就是有没有那个Personal Agent，那个Personal Agent最重要的不是Agent，
是前面那个Person，是Person是人，人的主动性如何在这一届Personal Agent里面有没有人去关注，让更多人更加关注自己的那个主动性。
OK，就是所以回到这点，我觉得可能在座的像参加线下会议，一定程度上都不是说想着天天刷抖音的，而是一定在内心里，
除了烦恼和欲望之外，还是想学会，
比如说学会更好的创业，然后来来会场去教一些朋友，在内心里会有想做的事情，想去比如说无论是OPC还是创业，想把自己的那作品给做出来，
在内心里一定是有自己想做的。
但这跟小素描，我觉得是一定程度上是本质最本质最足的。
其实我们每个人都有这个能力，我们除了烦恼和欲望之外，我们的本心其实都是非常之好。
对，我们我们更需要的，可能需要一些东西，一些环境，
来把我们本心的这个东西给点燃。
对，然后点燃的方式之一的话，我我自己两三年的一个时间，我觉得就是创作，就是AI，我们叫在国内叫AI GC，是生成式内容，生成的话，
其实是让这种生成能力，是让我们在座的每一个人在内容创作这一块，可能都有了一种更更好的那个选择权。
我们之前在门户时代，在报纸时代，是看那个别人去编辑好，选择好的东西，然后到那搜索时代，内容极大丰富，
我们通过谷歌可以去搜索，然后到了到了金融头条，到到抖音，然后到了红果，我们其实一直被那个推荐给牵走，彼此带走。
其实消费侧，我们那被动消费，我们丧失选择权的消费，其实已经已经到了尽头。
所以我们一定程度上我个人会觉得，目前有个小趋势，有个那未来，就是我们可能在这个时代，更多的情况下，应该要从从那种消费侧逐步去走向那个创作侧。
对，然后整个UMA的要做的事情，就基于那上面的一一个一个想法，
就是更更多想做的，可能不是那Personal Agent，而而真正需要的，就是其实创造一种环境，
因为人是人是环境的反应器。
对，无论是微信，还是UMA的，还是任何一个产品，它都在营造一个环境。
所以UMA的想做的，就是你和AI和你的那个很多那个Agent一起，更好的去去创作。
而且这个创作更多是给自己看的，这边我分享一个数据，就是目前的UMA的大概已经有上千名，
是那个Max的那个付费用户，就一个月那付100刀的，然后在那Max用户群里面，每周每个月平均会做15个PPT。
对，我当时很好奇，当时以为UMA的在在进军那PPT界，在在和Gamma和那JazzBug在竞争。
对，我说完蛋了，因为那Gamma可能和JazzBug都还是有，就是资金雄厚度会比我多。
如果如果真的做PPT的话，可能那没机会。
但是我后来发现，这个用户访谈又发现，就是很很有意思，很多人在UMA的做PPT是做给自己看的，中间做15个PPT里面，
一个月平均两天做一个PPT，中间15个里面，只有一两个会给别人看。
所以所以在在这个里面，是就真的那很有意思。
就包括海外有个产品是谷歌有做那个Notebook LM，就它里面也有一个很很好玩的东西，很多人在上面做播客，做视频概览，
做PPT，做信息图，其实都是那给自己看，其实并不是给别人看的。
所以给自己看的需求，能够能够越级，就是在ToB ToC之外，还有ToM，能够让自己有所不一样，有所成长，其实也是一个很大的市场。
OK，然后整个UMA的从功能上，其实我觉得跟大家都差不多，就是那Memory啊，Scale啊，这些东西。
所以这个我觉得是几乎做从工程去解构的话，任何Personal Agent产品都差不多，大同小异。
但最终还是回到场景，回到场景上，目前UMA的核核心答案，能够两个场景，第一个场景的话，是那Create to Learn，
就是通过学习的方式去创作，是那费曼学习法，就是你得把东西给能够通过自己的方式讲出来，或者做成PPT，或者写成一篇那文章。
在在这个过程中，
你对一个主题，然后对自己的一个那好奇，你会那学的更多。
对，这之前之前有个朋友开玩笑说，说UMA的其实是全球第一个第一个那个费曼Agent。
对，
这个确实没有人做过，而且我感觉也确实很贴切，就是如果大家对费曼学习法有有听过的话，想实践的话，
UMA的应该是一个不错的工具。
然后这是第一块，是Create to Learn，然后第二块我觉得也很重要，因为纯粹乐，就是学习和创作，
创作和学习，如果不能正循环也不行。
如果在这种情况下，
还可以那Create to Learn，就就然后这个乐，当然包括去变现，通过就是各种方式去接商单，成为那自媒体，然后这是一种乐。
然后这个乐的话，
我觉得也包括你去营那个迎娶别人的那个连接和信任，比如说你之前从来没有发过小红书，
然后你通过UMA的第一次去那做出了一些好看的图文，然后你去发小红书，有了第一个点赞，有了第十个点赞，
第100个点赞，这种那个乐，就是你赢得的是一种你的那连接感和一种一种，当然就是其实是内心的喜悦，就像那个这一块，
我觉得去迎娶，通过AI工具去迎娶你内心的一个喜悦和成长，也是一种非常重要的，一个乐。
对，而且而且我们很多时候在这个时代，可能是不存在怀才不遇，但同时就是其实不存在怀才不遇，但是存在自己没有才华。
对，就是我们每个人可能有天赋，我们生下来在某些点上，可能都会或多或少会有一些那个天赋点啊，但这些天赋点要变成才华，
是需要经过刻意练习的。
然后这种刻意练习，可能真的有时候也要花个几万，可能不一定要到10万小时，但是几万小时是需要的。
这几万小时在AI时代，通过AI工具，可以把这个刻意练习的10万小时可以急剧的加剧，
可以迅速让你之前没有做过拍过影视，那个没有做过那个音乐，通过AI你是可以快速去那加快这个进程。
对，哎，
我天呐，这是目前UMA的打的两个核心场景，
就是一个是学习，一个是真的去把它去变现也好，去发自媒体也好，去做那个内容的，一些那正反馈。
对，然后我举一个具体的案例，然后目前投屏的这个Slides，其实就是昨天晚上和今天今天上午，我在那UMA的里面去去做的，
并且大家看这个投屏的话，是一个那真实的截屏，其实我就是打开UMA的，然后新建一个Session，
一个Task，跟他去说我要来AIE，要做那个分享，然后大概想讲什么，
然后大概他就把整个PPT给跑过来，就那跑出来了。
然后有了这个初稿之后，
然后你再产出的话，你就可以不断的去跟他去做交流，把这个PPT不断按照你的想法去做出你想要的样子，
然后整个PPT做完的过程，其实既是做PPT，更多其实是也是我自己的一个思路的那梳理，是一种那个学习和成长，是那这一块。
还挺有意思的，就是并且就每一轮那个下来之后，就他都会那更加懂我，因为把记忆和偏好在每一轮那交互里面，其实在UMA里面都沉下来了，
就比如说像因为这这个PPT改的比较多，他第一版的时候，他其实PPT里面有带那个页脚，因为目前这个是那个图图片法，
所以我会告诉他，在这个PPT里面，后续生成的页面就不要去带那个页脚，因为修改起来很麻烦，然后他就只要说一次，然后他就能记住，
然后然后更好玩的就是，在这个PPT里面，关于UMA的理解，其实他是把我过往一年多跟他的那个交互，那所有的一些资料，一些记忆，
他都记住了，就他可能比我还懂那个UMA的，但他懂的是UMA的过去和当下，但是我知道的是UMA的未来，
所以我跟他就会形成一种很好的那互补关系，就我会告诉他UMA的应该去往何方，然后他知道UMA的之前那经历过什么，所以他就会和我一起去把这个Slides给做出来。
OK，对，那这个也是是我们自己也是UMA的很多客户，非常常见的那四个阶段，因为UMA的做创作就写文章，做图片，做PPT，
做视频，基本上都会经历过这四个阶段。
第一个阶段就是跟用那个豆包一样，就是直接跟他说，说完之后然后这个这个Agent会给你一段一段那输出，然后这种情况下，
其实我觉得所有Agent都差不多，而且他的核心差异是来自于那模型跟产品本身是关系不大的，这这是直接写的阶段，
然后第二个阶段就会稍微往前一步，就是你会带着你的一些私有化资料给他，
你把一些文件，你的一些一些日记，你平时的琐事所想，平时的那录音，然后都给到他之后的话，然后在第二个阶段，
你就已已经是可以他帮你干活了，就能写周报之类的。
对，但这个还谈不上创作，是属于那第二阶段。
第三阶段的话，其实就是你可以把你的一些一些东西，
比如做PPT，做某种那类型的PPT，你可以直接做完之后，让他沉淀为一个那Scale，然后这个Scale的话，
他他就会不断去减少你的一些那个日常的一些事情，
然后就往前做。
然后最后的话，甚至目前你可以把PPT一键那个转成视频，你就可以实现，就那一鱼多吃，
就是让很多情况下可以尝试那个不一样的一些那个事情。
对，
然后最后三页的话，我觉得就想讲一下，就是目前看到的市面上的各种Person Agent，我觉得目前更多跟你订票呀，邮件呀，
找流量呀，反正干很多很多事情，但实际上都是在尝试减少你的烦恼，然后能够增加你的欲望。
但是但这都是向外求的，然后回到向内求的话，我觉得是我们我们希望学会一种新的能力，我们学会想心中有有的某件事情想做的更好，
在这个层面上，我觉得是UMA的如果有向内求的一些欲望，可以尝试下那UMA的。
对，然后还有一个也是我觉得也是跟少数朋友有提到过的，就是目前这个时代很多时候做产品都要想到谈谈成吃，
那很多都把人性往往都就是让人放弃选择权的方式，让人更贪更撑更吃的方式去走。
但是我觉得这个时代可能更有意思的事情，借助模型，借助那Person Agent是有机会让每个用户更加有那界定会，
其实界的话就是取舍，你知道那不做什么，这是非非常非常重要，生业了是不是不应该再刷手机了，然后定的话就让你培养那个专注度，
能够让你更专注的，能够把这事情给完成。
那会的话就是更加懂得怎么去选择。
OK，然后最后一页其实我觉得就是UMA的一个地位吧，就是可能今天是那Person Agent的一个场，
但是确实我觉得Person Agent可能交给那大层面去玩吧，那是对于创业者来说，也许做一个跟环境相关的，
人事环境的反应器，用户是环境的反应器，
做一个更好的创作型的Studio，可能会更有机会。OK，谢谢大家。
好，感谢郁博老师。
