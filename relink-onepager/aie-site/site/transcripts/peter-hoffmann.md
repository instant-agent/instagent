# Harness是第一轮Reviewer
# The Harness Is the First Reviewer

讲者 Speaker：Peter Hoffmann
时间 Time：2026-11-05 15:56–16:20（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

啊，好，我们接下来有请Data for Life Asia的Peter Hoffman，他分享的内容是Harness是第一轮的reviewer，请有请，有请。
好的。
欢迎。
嗯，接下来我会讲讲我们是如何重建 Atlas 的。
Atlas 是一款由 Odyssey 开发的开源应用。Odyssey 是一家从事观察性健康数据研究的机构。
然后，嗯……
这次分享的重点不是应用本身，而是我们如何利用智能体来构建应用，并验证它的正确性。
所以，核心问题是：怎样才能在不逐行审查生成代码的情况下，验证它是否正确？
先简单介绍一下背景：Atlas 是什么？大家现在看到左边的是 Atlas 2.0 版本。
这是用 Knockout.js 开发的旧版 Atlas。
嗯，对，这个版本用了大约十年。
后来，我们用 Vue.js 从零开始重建了它。
我们不只是更换了技术栈。当时的一大挑战是，这款应用对新用户来说尤其……
很难上手。
因此，我们也希望改进视觉设计、用户操作流程和整体体验。
为了再深入了解一下 Atlas：研究人员会用它来解答研究问题。
也就是查阅健康档案，并据此建立患者队列。
也就是一组患者。
然后，研究人员就可以在 Atlas 的界面中以可视化的方式设置这些筛选条件。
Atlas 界面会将 JSON 数据发送到 Web API 后端，后端再将其转换为 SQL，查询数据库。
所以，每个……我是说，
如果有个 bug 导致 JSON 发生变化，就会直接筛选出错误的患者队列，研究问题也就无法得到可靠的分析。
嗯，我们在这里所做的是……
我们用 Vue 从头重建了 Atlas，也更新了 Web API 的技术栈。
嗯，我会重点讲讲 Atlas 界面的重写，因为我觉得这部分更有挑战性：它涉及用户界面，而不只是定义相对明确的后端。
嗯，接下来我们看看有哪些变化。
所以，重写过程中，我们大概提交了将近 300 个 PR，写了约 15 万行源代码。
还有 15 万行测试代码。
而且团队很小，基本上是我先开始重写，后来另一位工程师加入，和我一起完成。
所以到最后，代码量实在太大，根本没法逐行人工审查。
那么，这意味着什么呢？
所以，Atlas 2 其实并没有大量的测试代码。
因此，测试代码也需要同步编写。
Atlas 2 只有五个工具类测试。
所以，我们还得开发测试框架。
这项工作基本上是和产品本身的开发同步进行的。
当然，我们也用智能体来编写测试。
接下来我会讲讲，为了重写这个应用，我们构建了什么样的测试框架。
我认为这可以分成两部分，一部分是关于智能体的。
我们为智能体设定了操作指令、技能、权限和子智能体。
在这方面，我们主要使用了现有的开源软件，以及 Claude Code 和技能框架等工具。
但尤其是在验证方面，我认为还需要围绕代码搭建一套测试框架。
在这套框架里，一方面，我们用规格说明来定义需要修改的内容。
还有作为参照的旧版 Atlas 2 应用，我们可以拿它来对比新应用。
还有 CI 质量关卡，也就是各类测试和其他检查。
此外，还会通过截图进行视觉验证。
还有。
那么，这四个组件是如何协同工作的呢？
首先查看规格说明，明确自己要做什么。
然后把需求交给负责生成代码的智能体，其余三个组件则用来验证生成的代码。
其中一项是拿它和旧版 Atlas 2 应用对照，再通过测试检查代码是否正确，另外还要做……
视觉验证。
嗯，
对，最后再由人工进行最终检查。
接下来，我会稍微详细介绍这四道验证关卡。
至于规格说明，我觉得这没什么新鲜的。
以前，我们倾向于给智能体提供相当详细的背景信息，说明需要实现什么。
我觉得现在有了更新的大语言模型，关键更多在于清楚地定义要做什么、要达到什么目标，以及怎样才算真正完成……
也就是验收标准：怎样才算完成了这项任务。
既然我们，嗯，
我们重写了代码，整个界面也焕然一新。其实，这个过程在制定规格说明之前就已经开始了。
你需要先确定应用界面应该是什么样子。
为此，我们……
对，我们反复迭代，让大语言模型针对具体改动生成界面原型。
然后选定一个界面原型，再根据反馈进行一轮修改，进一步明确它的设计。
因为一方面，我觉得这样可以确保，嗯，也就是说，定义确实……
看看你想改的地方，最终呈现出来是不是你想要的样子。
另一方面，AI 也能提出一些改进易用性的想法，给你更多选择。
这样一来，你就有了规格说明和界面原型。
然后把这些交给 AI 智能体，让它们生成代码。
接下来就是验证实现的内容是否正确。
或者说，是否符合你的预期。
所以这里的第一步，就是把它和现有系统进行对比。
这是我们做过的一个例子。
嗯，我们当时其实有一个……
OSC 网络中有一千多个已发布的代码定义，而且都经过了验证。
于是我们把这些定义上传到前端，再导入、导出，确认它们依然正确。
而这基本上就是……
然后把它加载进来，做了一些修改。
通过这种方式，我们确认 Atlas 2 和 Atlas 3 得出的结果基本一致。
那我们为什么要这么做呢？
然后，
嗯，我们通过这样做发现了什么？
其实，最初是因为我们的转换器出了一个问题。
我的意思是，转换后的结果其实并不一致。
我们没有只解决这个具体问题，而是开始思考：怎样才能确保今后这些智能体……
能够自动检测出这类问题。
所以，通过运行这套检测，我们不仅发现了转换器中的其他问题，还发现前端表示数据结构的方式也有问题。
好，接下来的组件是测试框架。
这里基本上就是我们的 CI 检查关卡。
比如，你可以把它理解为类型检查。
代码规范检查、单元测试，还有端到端测试。
所以，
除此之外，由于测试也是智能体编写的，我们还研究了如何确保这些测试确实正确地检验了源代码。
因此，我们一方面设置了静态检查，因为我们发现智能体有时会“作弊”，编写出无论如何都会通过的测试。
另一方面，我们还做了变异测试。
那么，什么是变异测试呢？
变异测试是指，嗯，
你会实际修改源代码。
嗯，就是对源代码做些小改动，引入一些小错误，
然后检查引入这些错误后，测试是否会失败。
左边就是一个例子：我们有个组件的测试覆盖率接近 90%。
所以看起来，效果很不错。
但后来，我们又做了变异测试。
我们发现，实际上只有不到 15% 的代码改动被测试检测出来了。
所以我们利用这个结果，通过智能体进一步改进测试。现在，嗯，
现在整个代码仓库的代码覆盖率约为 98%，而且超过 70% 的变异测试也通过了。
好的，接下来是最后一个组件，
也就是视觉检查。
所以我想，在这里，一旦测试……
通过了，你会对结果的正确性有一定信心，但仍有一些问题可能检测不出来。
所以为了解决这个问题，我们让智能体实际操作整个应用、截取屏幕画面，再分析截图，检查画面是否符合预期。
那么，这具体是什么意思呢？
那么，哪些工作仍需由人来做，哪些可以交给自动化框架完成？
仍需由人来决定的是目标意图。
所以，你需要清楚地说明自己想做什么。
还有，什么情况下才算完成。
然后，你就可以做出选择。
尤其是用户界面代码，我觉得很大程度上也取决于审美品位。
并不是说某个选择是错的，另一个就是对的。
所以，比如说，我们也会用设计稿来辅助架构设计……
你可以让智能体提出几个方案，然后自己来选。
对。
用户体验是另一个方面。
我的意思是，这点我之前已经提过了。
我觉得，用户界面这方面有很多……嗯，是的……
审美和组件设计。
我觉得对我们来说也是如此：我们仍然会对源代码的结构施加一些影响。
我们注意到，在这方面，嗯……
智能体提出的某些建议可能不太经得起未来变化的考验，所以我们也做了一些调整。
我觉得，这套运行框架负责的是接口约定。
比如，代码规范检查、类型检查这些，都可以自动完成。
嗯，和旧系统相比，我觉得我们基本上可以进行这些保真度检查。
然后是测试，以及检查这些测试是否真正有意义。
这些都可以由运行框架来完成。
还有视觉效果的验证。
那么，我们的运行框架发现了哪些问题？它在哪些方面比较有效，又还有哪些不足？
所以，我的意思是，
现在我们基本上能检测出测试是否真的在检查东西，因为 AI 生成的测试有时并不会。
还有更重要的一点是变异测试：测试虽然仍然能运行、看起来也在起作用，但它到底是不是真的在……
它其实并没有完整地检验应用程序。
比如在 Vue.js 中，我们也有编译器宏。
所以，遇到这种情况，我们就无法进行变异测试。
所以，这至少是我们会特别指出的一点。
然后，
对于新代码，我们基本上会通过代码覆盖率报告来确保……
新代码总是会经过测试。
对，目前我们的测试框架还缺少的、现在仍然……
我是说，环境方面的假设还需要手动处理。
比如我们遇到过一些问题，是时区造成的；还有些情况下，不同浏览器会产生不同的结果。
目前，我们的持续集成（CI）基本上只在一种环境下进行了充分测试。
嗯，
然后。
我觉得还有很重要的一点：如果设置了这类质量门禁和测试，就必须确保它们在出现问题时能稳定地报错。
所以我们遇到过这样的情况：某个环节超时了，但测试框架没能自动发现。
然后，我觉得……
呃，基础设施本身也可能不太稳定。
所以有些情况下，嗯，是这样的……
比如在持续集成（CI）环境中无法访问某些网站，诸如此类。
因此，
基本上，嗯，会出现一些故障。
而测试框架不会自动解决这些问题。
嗯，我觉得其中大多数问题，只要再花些功夫，基本上也能让测试框架自动处理。
我觉得最后一部分可能是最重要的核心判断。
我们也遇到过一些计算结果出错的程序缺陷。
虽然我觉得，如果你问 AI“这个结果对吗？”
我觉得它能发现这个问题。
但我觉得，要制定一套通用规则，确保这类问题每次都能被可靠地发现，还是相当困难的。
嗯，
所以，这基本上就引出了……
毕竟这是个开源项目，我们也收到了不少反馈。
我们目前收到了163个问题反馈，还算能处理，但对两个人来说已经相当多了。
所以，为了处理这些反馈，我们也会用到智能体。
所以，基本上，嗯……
智能体基本上每天都会扫描代码仓库，看看有哪些新提交的问题。
它主要是在检查，呃，就是说……
它会查阅相关知识库，先起草回复；如果是小问题，还会直接创建一个 PR。
这样我们基本上只需要审核这些内容就行了，嗯……
审核回复或 PR，就能比较快地回应社区的反馈。
对，那么还有哪些地方需要改进呢？
嗯，我想我之前已经提到过一次。
就是说，如果设置了一些检查项和审核关卡，就得确保它们可靠，而且能够检测出问题。
如果……如果这些检查没有通过。
然后我觉得，在规范里最好能……
对，要明确什么才算完成，什么时候才算真正完整地实现了。
另外，还有一点就是环境。
就是说，不同时区，尤其是前端还要面对不同的浏览器，这些差异都需要处理。
另外，如果要做视觉验证、截取屏幕截图，也需要告诉智能体具体该怎么确认截图是正确的。
我是说，
怎么确认截图里的内容确实是对的。
所以，至少，我的意思是……
如果可以的话，最好做一个结果可重复的检查。
所以，如果能做个测试的话。
我觉得从长远来看，这总比让大语言模型自行判断结果对不对更可靠。
所以，嗯……
我觉得基本上有……我……
我觉得大语言模型已经发展得相当成熟了。对于某些类型的问题，让它生成代码，再对代码进行验证，其实相对容易。
所以，如果你已经有一个参考实现，输入也都是结构化的，而且还有大量的示例输入，那么，嗯……
还有一个很完善的测试框架，那我觉得，用大语言模型生成代码，再验证新实现与旧实现是否一致，这……嗯……
是完全可行的。
我觉得，真正更有挑战性的是从零开始开发一个全新的产品。
嗯，我是说，一个全新的解决方案。
我觉得，这时关键在于把握好细节的程度，明确说明这个解决方案应该是什么样子。
我觉得这就是……
这才是比较有挑战性的部分。
我觉得，如果让用户体验团队参与进来，也总会涉及一些主观审美判断。
我的意思是，我觉得并没有绝对的对错之分。
所以我觉得，很多时候，还是……更合适一些。
让人更多地参与决策。
还有一点是，如果某些行为只会在生产系统中出现，测试起来也会更困难。
这并不是说做不到，只是会更难，需要额外花些功夫来……
也就是围绕它搭建测试框架，并明确它的定义。
而且，嗯……
所以我认为，有三点很重要。
我的意思是，其中一点仍然是……
我的意思是，要把问题、想实现的功能和具体要求定义清楚。
细节程度要恰到好处。
然后，关于自动化测试，如果现有实现没有测试，你会从头编写测试吗？
我觉得大语言模型有时写出的测试没什么实际意义，也没有真正测到该测的东西。
所以某种程度上，这也包括检验测试本身是否有效。
另外，如果有现成的旧系统，我觉得拿它来做对照也会很有帮助。
而且，即使你没有……我的意思是，
如果你不是在重新实现一个现有应用，那么至少对于问题中的某些部分，
也值得看看有没有可供对照的参考实现，因为它可能已经非常详细地体现了我想实现的目标。
好的，非常感谢大家。我的分享就到这里。
这里有一个，呃……
好的，谢谢你，彼得。
接下来我们也是进行一个短暂的休息，然后我们会在，嗯，16:20准时开始后面最后的三场分享。
后面四场。
嗯，大家好，我们马上要开始下面继续继续精彩的分享了。
呃，大家可以就坐一下，谢谢。

## English

All right. Next, please welcome Peter Hoffman from Data for Life Asia. He’ll share his experience as a first-round reviewer for Harness. Peter, the floor is yours.
Okay.
Welcome.
Um, so I'm talking about how we rebuilt Atlas.
Atlas is an open source application which is developed by Odyssey, which is a, um, organization in the observational health, uh, data research.
And, um,
the talk is not about the application itself, but about how we used agents to build application and to verify the correctness of the application.
So basically to, to look into the problem of how do you actually verify the generated code without basically reviewing every single line of the code.
And, um, just to give a little bit of a background, what is Atlas, um, so on the left side you're seeing here the, um, the Atlas version two, um,
which is the old version of Atlas which was developed with knockout JS.
And, um, yeah, in the last, I mean, was used about a decade.
And, um, we basically rebuilt it from scratch in Vue.js.
Uh, and we not only basically exchange the text stack, but the idea was, I mean, one of the challenges was that the application was, uh, especially for new users,
hard to use.
And so we wanted to as well, um, yeah, change the visual design and as well the user flow and user experience.
And to just go one more level deeper of, of basically understanding Atlas, so basically the researcher he would like to, um, answer research questions.
So looking at health records and basically building a patient cohort.
So a group of patients.
And so he, he can then visually in the Atlas UI create these filters.
The Atlas UI is sending a JSON to the backends in the web API, and that's translated to SQL and queries the database.
So each, basically, I mean,
if there's basically a bug which is, um, yeah, changing the JSON, it immediately leans in the wrong patient cohort, and so the research question cannot be reliably analyzed.
Um, what we did here,
we, uh, yeah, rebuilt Atlas from scratch in Vue, and we as well renewed the text stack of web API.
Um, I will talk here especially about the rewrite of the Atlas UI, as I think that's, I think the more challenging part, as it involves the UI and not only basically, uh, yeah, well-defined backend.
Um, and so if you look at what changed.
So basically, um, when we rewrote it, it's, it's roughly, I mean, 300, I mean, nearly 300 PRs, 150 lines of, um, source code,
150, 1,000 lines of, um, test code.
And it was a small team, so it was basically I started the rewrite and one other engineer, um, joined me in doing the rewrite.
And so by that, it was basically yeah, at the end, too much basically code to really basically manually review every line.
And so what does it mean?
So, um, so in Atlas two, I mean, actually it didn't have basically a large test code.
So that basically as well needed to be developed.
Atlas two just had five utility tests.
So therefore we needed to develop the harness as well.
And that was basically done along basically building the actual product.
And of course we used basically the agents as well to write the tests.
And so I will now start talking about basically what is actually the harness we built for, um, yeah, rewriting the application.
So I think there are two parts to this. One is around the agent.
So we have the instructions of skills, permissions, and sub-agents.
Here we used mostly basically existing open source software and, and other software like cloud code and skill frameworks.
But and then it is, I mean, especially for verification, I think you need to basically have the harness around the code.
And there we have basically on one side, I mean, the specs to define what needs to be changed.
Basically the Oracle, which, I mean, that's basically the legacy application Atlas two, which you can basically compare our application to.
The gates, so that's the CI gates, these are tests and, um, and other checks.
And then as well a visual verification via screenshots.
And.
So, I mean, how do these four components play together?
So you first basically look into the specs, you define basically what you would like to do,
um, give that to the agent that is generating the code, and then the other three components are there to validate the code.
So one is basically, yeah, check it against the, um, the previous application Atlas two, to basically, um, yeah, have the tests to, to, yeah, check the correctness and as well to do a, um, uh,
visual validation.
Um,
yeah, before basically then the human, I mean, yeah, does the final check.
So now I go into the a little bit more detail regarding these four gates.
I mean, the specs, I mean, I think it's nothing, um, new.
So I think the past, I think you wanted to give agents, I mean, their quite detailed context, what needs to be implemented.
I think nowadays with, with, um, newer LLMs, I think it's mostly about really well-defining what needs to be done, what needs to be achieved, what is basically actually, um, yeah, considered done for the, I mean,
so basically an acceptance test. What is considered done for the task.
As we are, um,
did the rewrite and really changed the whole UI, it actually starts a little bit before the spec.
You, um, need to basically define how actually the application should look like.
So for that, we did, um,
yeah, iterations with basically letting the LLM create mockups for basically the specific, um, changes.
Then basically, I mean, yeah, selecting a mockup, maybe basically as well do another iteration where you basically define the mockup based on feedback.
Because on one side, I think you by that can basically make sure that actually, I mean, it's really basically um, the definition, I mean,
what you wanted to change is really basically looks like where you want.
And on the other side, it gives you basically possibility in the way the AI is basically as well um, bringing ideas in basically how the usability can be improved.
So then basically, I mean, you had now the specs, you had basically the mockups.
So then basically you give that to the agents to generate the code.
And now it's about, yeah, validating that actually what, what implemented is correct.
Or is what you wanted.
And so there basically, I mean, the first component there is, um, comparing it to the existing system.
So, I mean, this is one example what we did.
Um, so we had basically there's a,
um, over 1,000 published code definitions in the OSC network. And these are validated.
And so we took these uploaded them into the basically the front end and then imported it, exported it, ensured that basically it's, um, still correct.
And that's where basically um,
then loaded basically modified it in a way.
And by that basically, um, yeah, ensured that the Atlas two and Atlas three are basically coming to the same result.
So why did we do that?
And,
um, what did we find by doing that?
So actually, I mean, it started with that we had a bug in the converter.
I mean, that basically it was not the same.
And instead of basically just solving, um, that specific issue, we uh, thought about, okay, how can we ensure that in the future the agents are um,
detecting these kind of issues automatically.
And so, um, yeah, by running that, we basically discovered additional bugs in the converter, but as well basically additional um, problem in actually how uh, the how the basically structure was represented in the front end.
Okay, then the next component is the, the testing framework.
So here we have basically our CI gates in a way.
So you have um, you can think like a type checks,
linting, uh, and then unit test. End to end tests.
And so
I think in addition to that, because the agent as well wrote the tests, we as well looked into how do we actually ensure that the tests are actually testing the source code correctly.
So they had on one side some static checks where we noticed that the agents are sometimes in a way cheating and basically creating tests which are always true.
And on the other side, um, we did mutation testing.
And so what is mutation testing?
Mutation testing means that um,
you modify actually the source code.
Um, you make small modifications, you introduce small bugs,
and check um, whether the tests are failing if these bugs are introduced.
And so here is one example on the left side that for one component we had, we had a test coverage of nearly 90%.
So it looked like that's great.
But um, then we basically did the mutation testing.
We noticed that only, I mean, less than 15% actually of the modifications were caught by the tests.
And so we use that to again basically um, that's a, I mean, via the agents improve basically the testing and now, I mean,
the whole repository we have there, I mean, around 98% code coverage and as well above 70% of the mutation tests are succeeding.
Okay, then um, the last component,
that's like the visual check.
So I think here, um, I mean, once the tests are, I mean,
passing, I mean, you are somewhat confident that is correct, but there are still certain class of, of problems you might not catch.
And so for that, we basically let agents basically really go through the application, do screenshots, and then interpret the screenshots and check whether that's um, in the screenshot is actually what we expect.
And so what does it mean?
So what basically stays on the human side and what can be done by the harness?
So what stays human is the intent.
So you need to basically clearly specify what you would like to do.
And um, and yeah, what's basically, I mean, when is it considered done.
Then you have choices.
So I mean, especially if you look at UI code, I think it's a lot about as well about taste.
There's not something like which is wrong and something which is correct.
And so therefore, I mean, there we for example use the mockups as well I think for architectural um,
you can basically let the agents suggest options and then choose.
Yeah,
the user experience is another part.
I mean, I already mentioned this.
I mean, I think UI, I think has a lot of um, yeah,
taste and component.
I think for us it was as well the case that we still took some influence on the shape of the source code.
Where we noticed that um, yeah,
certain suggestions of the agent were basically maybe not that future proof and we um, yeah, influenced it.
I think what the harness owns is, is um, yeah, the contracts.
Like, I mean, the lints, uh, linting, type checks, all that can be automatically handled.
Um, this basically our comparison to the legacy system, I think we can basically do these fidelity checks.
Then, I mean, the testing and as well basically checking that the tests are actually meaningful.
That can be done by the harness.
And as well visual verification.
And so what did we, um, yeah, catch with our, I mean, were basically our harness more successful and which are basically still gaps we are having.
So, I mean,
we are having basically now, I mean, we detect basically if a test checks and which sometimes with AI happens.
And as well even more important, I mean, the mutation tests were basically the test is still basically, I mean, working is still doing something, but it's really doing, I mean,
it's not really um, completely checking the application.
I mean, in Vue.js, we have as well basically compiler macros.
So that's basically situations which we cannot do the mutation testing.
So that's at least something we highlight.
And then,
I mean, for new code, we basically, I mean, yeah, via code coverage reports basically ensure that um,
new code always um, gets tested.
Yeah, what our harness is still missing and still currently,
I mean, manual is um, environment assumptions.
So I mean, we had bugs where basically the time zone played a role or, I mean, different browsers have different results.
Currently, our CI was basically one environment which we are testing well.
Um,
then.
We have I think an important part is always, I mean, I think if you have these kind of gates and these kind of tests, you need to make sure they're reliably failing.
And so we had situations where something was time outing and that's not automatically noticed by the harness.
And then I think,
uh, as well the infrastructure can be unreliable.
So there are situations where um, yeah,
websites are not reachable in the CI or things like that.
And therefore,
basically, um, there are failures.
And the harness will not solve these automatically.
And um, I think most of these can be basically, I mean, with additional effort as well integrated in the harness.
I think the last part is probably the most important main judgment.
So we as well have basically bugs where the calculation was wrong.
And while I think the result, I mean, if you would ask the AI, is that result correct?
I think it would catch it.
I think it's quite hard to already basically reliably really define it in a general way that these kind of situations get always caught.
Um,
and so that basically leads us,
I mean, as it's an open source project, we as well get quite a bit of feedback.
So I mean, we basically got 163 issues which um, still manageable, but for two people already quite a lot.
So, um, and as well there to basically manage the feedback we use agents.
So basically the, um,
the agents are scanning basically daily the repository, what kind of new issues do we have.
It's basically checking, I mean, what's, um, I mean,
checking basically a certain knowledge base and then basically already drafting some reply or basically creating a PR if it's a small bug.
So that for us basically we just need to review basically those, um, yeah,
the reply or the PR and then by that can quite quickly react to feedback in the community.
Yeah, so, um, what's there still to improve?
Um, so I think once I already mentioned,
I mean, for just, yeah, if you have basically certain checks, certain gates, you need to make sure they're reliable and basically get detected.
If, um, if they fail.
Then I think in the spec, I think it's good to, um,
yeah, make it clear what's actually considered done, when is it really completely implemented.
And then, I mean, another point is the environment.
So, I mean, this with different time zones, I mean, especially for front and as well different browsers, I think there's a lot of variation you need to handle.
Then if you basically do, um, visual verification and, and take screenshots, I think you, um, yeah, you as well need to basically instruct the agent how to actually verify that that screenshot is correct.
I mean,
what's actually there correct.
And, um, so at least, I mean,
if you do, I mean, if you can basically do a deterministic check.
So if you can do a test.
I think that's always, I mean, more reliable over time than if you basically let the LLM decide is something correct and answer.
And so, um,
I think there are basically, I,
I think LLMs got quite far and I think for certain classes of problems, I think it's quite easy in a way to, to let, um, the LLM generate the code and, and verify it.
So if you have like a reference implementation already of all the input is, is structured and you have basically as well a lot of sample inputs, and in, um,
already a very good testing framework, then I think the, I mean, using LLMs to, to generate the code and validate that the new implementation matches the old implementation is, is, um,
quite manageable.
I think that gets more challenging is if you really basically start with a completely new product,
um, I mean, completely new solution.
There I think it's a lot about basically really um, on the right level of details specifying what, I mean, how the solution should look like.
I think that's the, the,
the quite challenging part.
I think if you involve your X and there's always basically as well, um, yeah, I mean, your X is just as well taste to a certain extent.
I mean, I think there's not like the right one and the wrong one.
And so by that, I think there are quite often it makes more sense as well to have a, yeah,
more the human as well involved in making a decisions.
And yeah, I think as well another thing is then, um, if, if certain behaviors only show up in a production system, that's as well makes it harder to test.
Doesn't mean that it's impossible to do this, but I think it just makes it more difficult and you need to basically put an additional effort to, um, yeah,
to basically build basically the harness surrounding it and defining it.
And, um,
so the, the three things I would say are important.
I mean, one is basically still,
I mean, defining well basically the problem, what you want to implement, defining the spec.
In the right level of detail.
Then, um, for the automated tests, um, I mean, if you do not have tests in an existing implementation, do you implement it from scratch?
I think LLMs tend to write tests sometimes which are not that meaningful and being tested not.
So that includes basically as well testing the tests in a way.
And if possible, I mean, if there is an existing, um, legacy application, then I think that helps a lot as well in comparing to the legacy system.
And even if you don't have basically, I mean,
if you're not reimplementing an existing application, basically for maybe parts of the problem,
it makes sense to look into is there a reference implementation I can compare to which is already specifying in a lot of detail. Um, yeah, what I would like to achieve.
Yeah, thank you very much. So that was my talk.
And here's a, uh.
Okay, thank you, Peter.
We’ll take a short break now and resume promptly at 4:20 p.m. for the final three presentations.
The next four presentations.
Hi, everyone. We’re about to continue with more great presentations.
Please take your seats. Thank you.

## 原文 Original

啊，好，我们接下来有请Data for Life Asia的Peter Hoffman，他分享的内容是Harness是第一轮的reviewer，请有请，有请。
Okay.
Welcome.
Um, so I'm talking about how we rebuilt Atlas.
Atlas is an open source application which is developed by Odyssey, which is a, um, organization in the observational health, uh, data research.
And, um,
the talk is not about the application itself, but about how we used agents to build application and to verify the correctness of the application.
So basically to, to look into the problem of how do you actually verify the generated code without basically reviewing every single line of the code.
And, um, just to give a little bit of a background, what is Atlas, um, so on the left side you're seeing here the, um, the Atlas version two, um,
which is the old version of Atlas which was developed with knockout JS.
And, um, yeah, in the last, I mean, was used about a decade.
And, um, we basically rebuilt it from scratch in Vue.js.
Uh, and we not only basically exchange the text stack, but the idea was, I mean, one of the challenges was that the application was, uh, especially for new users,
hard to use.
And so we wanted to as well, um, yeah, change the visual design and as well the user flow and user experience.
And to just go one more level deeper of, of basically understanding Atlas, so basically the researcher he would like to, um, answer research questions.
So looking at health records and basically building a patient cohort.
So a group of patients.
And so he, he can then visually in the Atlas UI create these filters.
The Atlas UI is sending a JSON to the backends in the web API, and that's translated to SQL and queries the database.
So each, basically, I mean,
if there's basically a bug which is, um, yeah, changing the JSON, it immediately leans in the wrong patient cohort, and so the research question cannot be reliably analyzed.
Um, what we did here,
we, uh, yeah, rebuilt Atlas from scratch in Vue, and we as well renewed the text stack of web API.
Um, I will talk here especially about the rewrite of the Atlas UI, as I think that's, I think the more challenging part, as it involves the UI and not only basically, uh, yeah, well-defined backend.
Um, and so if you look at what changed.
So basically, um, when we rewrote it, it's, it's roughly, I mean, 300, I mean, nearly 300 PRs, 150 lines of, um, source code,
150, 1,000 lines of, um, test code.
And it was a small team, so it was basically I started the rewrite and one other engineer, um, joined me in doing the rewrite.
And so by that, it was basically yeah, at the end, too much basically code to really basically manually review every line.
And so what does it mean?
So, um, so in Atlas two, I mean, actually it didn't have basically a large test code.
So that basically as well needed to be developed.
Atlas two just had five utility tests.
So therefore we needed to develop the harness as well.
And that was basically done along basically building the actual product.
And of course we used basically the agents as well to write the tests.
And so I will now start talking about basically what is actually the harness we built for, um, yeah, rewriting the application.
So I think there are two parts to this. One is around the agent.
So we have the instructions of skills, permissions, and sub-agents.
Here we used mostly basically existing open source software and, and other software like cloud code and skill frameworks.
But and then it is, I mean, especially for verification, I think you need to basically have the harness around the code.
And there we have basically on one side, I mean, the specs to define what needs to be changed.
Basically the Oracle, which, I mean, that's basically the legacy application Atlas two, which you can basically compare our application to.
The gates, so that's the CI gates, these are tests and, um, and other checks.
And then as well a visual verification via screenshots.
And.
So, I mean, how do these four components play together?
So you first basically look into the specs, you define basically what you would like to do,
um, give that to the agent that is generating the code, and then the other three components are there to validate the code.
So one is basically, yeah, check it against the, um, the previous application Atlas two, to basically, um, yeah, have the tests to, to, yeah, check the correctness and as well to do a, um, uh,
visual validation.
Um,
yeah, before basically then the human, I mean, yeah, does the final check.
So now I go into the a little bit more detail regarding these four gates.
I mean, the specs, I mean, I think it's nothing, um, new.
So I think the past, I think you wanted to give agents, I mean, their quite detailed context, what needs to be implemented.
I think nowadays with, with, um, newer LLMs, I think it's mostly about really well-defining what needs to be done, what needs to be achieved, what is basically actually, um, yeah, considered done for the, I mean,
so basically an acceptance test. What is considered done for the task.
As we are, um,
did the rewrite and really changed the whole UI, it actually starts a little bit before the spec.
You, um, need to basically define how actually the application should look like.
So for that, we did, um,
yeah, iterations with basically letting the LLM create mockups for basically the specific, um, changes.
Then basically, I mean, yeah, selecting a mockup, maybe basically as well do another iteration where you basically define the mockup based on feedback.
Because on one side, I think you by that can basically make sure that actually, I mean, it's really basically um, the definition, I mean,
what you wanted to change is really basically looks like where you want.
And on the other side, it gives you basically possibility in the way the AI is basically as well um, bringing ideas in basically how the usability can be improved.
So then basically, I mean, you had now the specs, you had basically the mockups.
So then basically you give that to the agents to generate the code.
And now it's about, yeah, validating that actually what, what implemented is correct.
Or is what you wanted.
And so there basically, I mean, the first component there is, um, comparing it to the existing system.
So, I mean, this is one example what we did.
Um, so we had basically there's a,
um, over 1,000 published code definitions in the OSC network. And these are validated.
And so we took these uploaded them into the basically the front end and then imported it, exported it, ensured that basically it's, um, still correct.
And that's where basically um,
then loaded basically modified it in a way.
And by that basically, um, yeah, ensured that the Atlas two and Atlas three are basically coming to the same result.
So why did we do that?
And,
um, what did we find by doing that?
So actually, I mean, it started with that we had a bug in the converter.
I mean, that basically it was not the same.
And instead of basically just solving, um, that specific issue, we uh, thought about, okay, how can we ensure that in the future the agents are um,
detecting these kind of issues automatically.
And so, um, yeah, by running that, we basically discovered additional bugs in the converter, but as well basically additional um, problem in actually how uh, the how the basically structure was represented in the front end.
Okay, then the next component is the, the testing framework.
So here we have basically our CI gates in a way.
So you have um, you can think like a type checks,
linting, uh, and then unit test. End to end tests.
And so
I think in addition to that, because the agent as well wrote the tests, we as well looked into how do we actually ensure that the tests are actually testing the source code correctly.
So they had on one side some static checks where we noticed that the agents are sometimes in a way cheating and basically creating tests which are always true.
And on the other side, um, we did mutation testing.
And so what is mutation testing?
Mutation testing means that um,
you modify actually the source code.
Um, you make small modifications, you introduce small bugs,
and check um, whether the tests are failing if these bugs are introduced.
And so here is one example on the left side that for one component we had, we had a test coverage of nearly 90%.
So it looked like that's great.
But um, then we basically did the mutation testing.
We noticed that only, I mean, less than 15% actually of the modifications were caught by the tests.
And so we use that to again basically um, that's a, I mean, via the agents improve basically the testing and now, I mean,
the whole repository we have there, I mean, around 98% code coverage and as well above 70% of the mutation tests are succeeding.
Okay, then um, the last component,
that's like the visual check.
So I think here, um, I mean, once the tests are, I mean,
passing, I mean, you are somewhat confident that is correct, but there are still certain class of, of problems you might not catch.
And so for that, we basically let agents basically really go through the application, do screenshots, and then interpret the screenshots and check whether that's um, in the screenshot is actually what we expect.
And so what does it mean?
So what basically stays on the human side and what can be done by the harness?
So what stays human is the intent.
So you need to basically clearly specify what you would like to do.
And um, and yeah, what's basically, I mean, when is it considered done.
Then you have choices.
So I mean, especially if you look at UI code, I think it's a lot about as well about taste.
There's not something like which is wrong and something which is correct.
And so therefore, I mean, there we for example use the mockups as well I think for architectural um,
you can basically let the agents suggest options and then choose.
Yeah,
the user experience is another part.
I mean, I already mentioned this.
I mean, I think UI, I think has a lot of um, yeah,
taste and component.
I think for us it was as well the case that we still took some influence on the shape of the source code.
Where we noticed that um, yeah,
certain suggestions of the agent were basically maybe not that future proof and we um, yeah, influenced it.
I think what the harness owns is, is um, yeah, the contracts.
Like, I mean, the lints, uh, linting, type checks, all that can be automatically handled.
Um, this basically our comparison to the legacy system, I think we can basically do these fidelity checks.
Then, I mean, the testing and as well basically checking that the tests are actually meaningful.
That can be done by the harness.
And as well visual verification.
And so what did we, um, yeah, catch with our, I mean, were basically our harness more successful and which are basically still gaps we are having.
So, I mean,
we are having basically now, I mean, we detect basically if a test checks and which sometimes with AI happens.
And as well even more important, I mean, the mutation tests were basically the test is still basically, I mean, working is still doing something, but it's really doing, I mean,
it's not really um, completely checking the application.
I mean, in Vue.js, we have as well basically compiler macros.
So that's basically situations which we cannot do the mutation testing.
So that's at least something we highlight.
And then,
I mean, for new code, we basically, I mean, yeah, via code coverage reports basically ensure that um,
new code always um, gets tested.
Yeah, what our harness is still missing and still currently,
I mean, manual is um, environment assumptions.
So I mean, we had bugs where basically the time zone played a role or, I mean, different browsers have different results.
Currently, our CI was basically one environment which we are testing well.
Um,
then.
We have I think an important part is always, I mean, I think if you have these kind of gates and these kind of tests, you need to make sure they're reliably failing.
And so we had situations where something was time outing and that's not automatically noticed by the harness.
And then I think,
uh, as well the infrastructure can be unreliable.
So there are situations where um, yeah,
websites are not reachable in the CI or things like that.
And therefore,
basically, um, there are failures.
And the harness will not solve these automatically.
And um, I think most of these can be basically, I mean, with additional effort as well integrated in the harness.
I think the last part is probably the most important main judgment.
So we as well have basically bugs where the calculation was wrong.
And while I think the result, I mean, if you would ask the AI, is that result correct?
I think it would catch it.
I think it's quite hard to already basically reliably really define it in a general way that these kind of situations get always caught.
Um,
and so that basically leads us,
I mean, as it's an open source project, we as well get quite a bit of feedback.
So I mean, we basically got 163 issues which um, still manageable, but for two people already quite a lot.
So, um, and as well there to basically manage the feedback we use agents.
So basically the, um,
the agents are scanning basically daily the repository, what kind of new issues do we have.
It's basically checking, I mean, what's, um, I mean,
checking basically a certain knowledge base and then basically already drafting some reply or basically creating a PR if it's a small bug.
So that for us basically we just need to review basically those, um, yeah,
the reply or the PR and then by that can quite quickly react to feedback in the community.
Yeah, so, um, what's there still to improve?
Um, so I think once I already mentioned,
I mean, for just, yeah, if you have basically certain checks, certain gates, you need to make sure they're reliable and basically get detected.
If, um, if they fail.
Then I think in the spec, I think it's good to, um,
yeah, make it clear what's actually considered done, when is it really completely implemented.
And then, I mean, another point is the environment.
So, I mean, this with different time zones, I mean, especially for front and as well different browsers, I think there's a lot of variation you need to handle.
Then if you basically do, um, visual verification and, and take screenshots, I think you, um, yeah, you as well need to basically instruct the agent how to actually verify that that screenshot is correct.
I mean,
what's actually there correct.
And, um, so at least, I mean,
if you do, I mean, if you can basically do a deterministic check.
So if you can do a test.
I think that's always, I mean, more reliable over time than if you basically let the LLM decide is something correct and answer.
And so, um,
I think there are basically, I,
I think LLMs got quite far and I think for certain classes of problems, I think it's quite easy in a way to, to let, um, the LLM generate the code and, and verify it.
So if you have like a reference implementation already of all the input is, is structured and you have basically as well a lot of sample inputs, and in, um,
already a very good testing framework, then I think the, I mean, using LLMs to, to generate the code and validate that the new implementation matches the old implementation is, is, um,
quite manageable.
I think that gets more challenging is if you really basically start with a completely new product,
um, I mean, completely new solution.
There I think it's a lot about basically really um, on the right level of details specifying what, I mean, how the solution should look like.
I think that's the, the,
the quite challenging part.
I think if you involve your X and there's always basically as well, um, yeah, I mean, your X is just as well taste to a certain extent.
I mean, I think there's not like the right one and the wrong one.
And so by that, I think there are quite often it makes more sense as well to have a, yeah,
more the human as well involved in making a decisions.
And yeah, I think as well another thing is then, um, if, if certain behaviors only show up in a production system, that's as well makes it harder to test.
Doesn't mean that it's impossible to do this, but I think it just makes it more difficult and you need to basically put an additional effort to, um, yeah,
to basically build basically the harness surrounding it and defining it.
And, um,
so the, the three things I would say are important.
I mean, one is basically still,
I mean, defining well basically the problem, what you want to implement, defining the spec.
In the right level of detail.
Then, um, for the automated tests, um, I mean, if you do not have tests in an existing implementation, do you implement it from scratch?
I think LLMs tend to write tests sometimes which are not that meaningful and being tested not.
So that includes basically as well testing the tests in a way.
And if possible, I mean, if there is an existing, um, legacy application, then I think that helps a lot as well in comparing to the legacy system.
And even if you don't have basically, I mean,
if you're not reimplementing an existing application, basically for maybe parts of the problem,
it makes sense to look into is there a reference implementation I can compare to which is already specifying in a lot of detail. Um, yeah, what I would like to achieve.
Yeah, thank you very much. So that was my talk.
And here's a, uh.
Okay, thank you, Peter.
接下来我们也是进行一个短暂的休息，然后我们会在，嗯，16:20准时开始后面最后的三场分享。
后面四场。
嗯，大家好，我们马上要开始下面继续继续精彩的分享了。
呃，大家可以就坐一下，谢谢。
