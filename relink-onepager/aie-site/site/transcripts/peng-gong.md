# 写代码变快以后，移动端验收怎么办？
# Beyond Screenshots: Building Agent-Native Verification for Mobile Apps

讲者 Speaker：Peng Gong
时间 Time：2026-11-05 14:57–15:13（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

呃，我们接下来有请来自Meta Instagram的彭公老师，分享的内容是写代码变快后，移动端体验移动端验收怎么办。有请。
喂，hello。
好的，那我就在电脑上点一下。
好的。
好。
好的，大家下午好。
我是来自 Meta Instagram 团队的 Peng。
今天我将介绍，我们是如何在 Instagram 上实现智能体驱动的移动端验证的。
Edits 是一款视频剪辑应用。
你可以把它理解成类似剪映的应用，能在手机上提供视频剪辑功能。
那么，我们为什么要做这项工作呢？
这个能用吗？
那么，我们为什么需要用户界面呢？
我们为什么需要智能体驱动的移动端验证？
但现在智能体已经能操作手机了。
比如，智能体已经很擅长执行简单操作了。
比如，我们来看这个流程，其实就是打开显示设置。
智能体会查看屏幕、截取屏幕截图，找到有用的信息，然后点击、根据反馈作出反应，并决定下一步怎么做。
它在处理日常的简单操作方面已经做得很好了。
不过，在我们的场景中，IDS 是一款视频剪辑应用。
它有很多不同的状态。
它还涉及很多手势操作。
而智能体不太擅长手势操作，尤其是多指手势或组合手势。
比如，在这个例子里，假设我们想缩小或放大一个贴纸，智能体就会尝试判断：嗯，
该怎么操作。
另一个例子是拖放操作：通常需要长按某个界面元素，比如按住一秒钟，然后再拖动。
然后拖动它，移到指定位置再松开。
智能体很不擅长这类操作，因为它不知道怎么把这些动作串起来，而且每一步都需要保持同步。
这让它根本无法完成这些组合操作。
第三种情况是隐藏状态，这在所有移动应用中都存在。
比如，假设我们从 IDs 导出一个视频，点了“导出”按钮，但光看界面，我们根本无法判断视频是否真的导出成功。
视频到底有没有导出成功？导出的文件配置是不是正确，比如是否为 1080p、30 帧？有没有发生内部错误？这些都无法从界面上判断。
所以，基本上就是这样。
目前的界面验证方式，只能让智能体像普通用户一样操作应用。但要让它真正完成工程层面的工作，就需要给它提供工程视角。比如在这个例子中，我们想知道导出是否真的完成、文件是否为 1080p，以及有没有内部错误。仅凭界面很难判断这些问题。
但如果我们……
也就是说，我们要向智能体提供更多信息。除了界面，还可以提供无障碍控件树、组件的语义信息、应用状态，以及导出文件的配置。有了这些信息，智能体就能回答刚才那些问题：它可以查看应用状态，确认导出是否完成；还可以检查应用存储中的文件，验证视频是否真的是 1080p、30 帧。
至于有没有内部错误，它可以直接查看日志。
简单来说，让应用的内部状态可观测，就是给智能体提供一个工程师视角。这样，它就能更高效地操作应用，更像开发者，而不只是普通用户。

再举一个我们在实际场景中遇到的例子：把视频速度设为 2 倍速。对用户来说很简单，拖动滑块就行；但对智能体来说却出乎意料地难，因为它不知道滑块的位置与实际速度是怎么对应的。我们发现，它往往只能反复猜测，一会儿向左拖、一会儿向右拖，通常要调用工具大约十次，还会消耗大量 token、截取很多屏幕画面。最后也许能调对，但耗时太长，不利于实际验证。

怎么解决呢？我们为滑块提供语义信息。这段 Android Jetpack Compose 代码，就是告诉智能体滑块位置与速度值之间的映射关系。有了这些信息，它就知道该怎么拖动，原本可能需要九到十次工具调用，现在一两次就能完成。根据我们的评估，平均工具调用次数从 38 次降到了 9 次，token 消耗减少了 90% 以上。
接下来要讲的是语义化操作。构建语义化操作，是因为有时候光有可观测性还不够。比如回到刚才拖放的例子：假设我们要在这里长按，然后……
在这里滑动、拖拽，再放下。要把这些手势组合起来，对智能体来说非常困难。所以，即使提供了测试 ID 和无障碍控件树，帮助也不大。最后我们构建了一个命令行工具，比如用 `reorder clip` 命令，传入片段 ID 和目标位置的索引。智能体只需调用一次工具，就能直接完成片段重新排序。
它还可以通过命令行工具的返回结果，确认操作是否已经完成。
结合可发现性和语义化操作，我们构建了一个验证智能体。它由确定性流程和大语言模型两部分组成。

以移动应用验证为例，构建应用、安装、登录、准备测试素材，以及确认各项准入条件都正常，这些准备工作都是确定性的，不需要动用大语言模型、浪费 token。需要大语言模型的是理解任务要求：准备完成后，它会根据要求，使用我们构建的命令行工具和可发现性信息来操作应用。

比如任务要求是：“用两个 1080p 视频片段创建一个视频剪辑项目，并以 1080p、30 帧每秒导出。”智能体会将其转化为相应的命令行操作：创建项目、选择两个视频、设置导出参数并开始导出。每执行一步，它都会检查工具的返回结果，确保流程正常推进。

大语言模型执行完毕后，我们再运行确定性的清理流程，确保每次验证相互隔离、互不干扰。
所以。
接下来的几页，我会介绍有了验证智能体之后，能实现哪些能力。首先是内循环和外循环。

内循环指的是，编程智能体写代码时，可以调用验证智能体检查自己的产出和修改，发现问题后继续修复，直到达到目标。外循环则是指，在持续集成流程中，对每个符合条件的代码变更运行验证，确保提交的代码都经过测试。
以视频特效测试为例，我们的应用里有大量特效。过去受测试团队人力限制，每周只能测 15 种；现在有了验证智能体，我们可以用一个循环脚本逐一调用它，让它依次完成每项验证，再由校验器检查结果。这样，我们就能大幅压缩整个测试流程。
原本可能需要八周的测试，现在压缩到了大约三个小时。
另一个例子是做界面文案审核。我们想确保应用的印地语版本体验良好，因为大约 4% 的用户使用印地语。但我不懂印地语，也不知道该怎么检查，而大语言模型很擅长理解这类语言。

于是，我们让智能体尽可能完整地探索应用，逐一检查各个页面和操作流程，并对照英文与印地语界面。它连续运行了 70 个小时，截取了约 2,000 张屏幕截图，找出了 200 多个有证据支持的问题，并生成报告。我们的工程师和内容设计师随后审核、确认了这些发现。这项工作原本可能需要一个季度，现在缩短到了大约两周。
最后一个例子是能够自我改进的验证智能体。每次验证都会留下遥测数据、日志和其他输出，智能体可以回看这些记录，找出验证能力上的缺口。例如，在移动端验证中，可能缺少某个测试 ID 或某种语义操作。智能体能分析出这些问题，并建议补上。

我们还有另一个智能体每天扫描所有失败记录，提出改进验证智能体的代码修改和提交，再由人工审核。修改合并之后，它就会……
这些修改会持续改进验证智能体，形成一个飞轮。一个月内，我们的验证结果明确率从最初的约 10% 提升到了目前的约 55%；现在每天运行约 1,000 到 2,000 次验证。

好，最后两页。这段视频是 Claude Code 制作的，展示了引入智能体编程之前，我们的工作是什么样：基本上是线性的。起床后，先做调查、开会、写代码，午饭后测试、开会、修 Bug、一对一沟通，再继续写代码。问题在于，你一停下来，工作也就停了；项目进度受限于你亲自执行的速度。

有了移动端的智能体验证之后，人可以从执行环节中抽身，把具体执行工作交给智能体。人则可以……
现在，人负责验证结果、为智能体排除障碍并制定计划；智能体则持续执行任务、产出结果。由于整个流程形成了闭环，这还不只是……
运行一个。
但是对于……
时间原因必须得进行下一位了。
好的。
老师不好意思。
好的。
我就讲到这里。
非常非常感谢。
好的。

## English

Next, please welcome Peng Gong from Meta Instagram. He’ll talk about what happens to mobile testing and acceptance when coding gets faster. Please welcome him.
Hello? Hello.
Okay, so so I'll just tap on the computer.
Okay.
Okay.
Okay, so so good afternoon everyone.
So I'm I'm Peng from Meta Instagram IDs.
So into this talk, I'm going to cover the how we enable agentic mobile verification on IDs.
IDs is a video editing app.
You can sync it something like a cap cut, a video editing to support to provide a video editing capabilities on mobile apps.
And so why do we uh does this work?
Does this work?
So why why do we need to like UI?
Why do we need agentic mobile verification?
But but the agent is already able to operate on a phone nowadays.
So for example, agents are already very good at doing simple operations.
For example, it's uh let's see in this flow, it's basically just open the display settings.
The agent will do check the screen and doing the screenshot and find the useful stuff and tap and react and decide what to do next.
And it it's doing a very good job for daily uh simple operations.
However, for in our case, the IDs is a video editing app.
This has lots of states.
It's lots of gestures.
And agent is pretty bad at gestures, especially especially like the multi-finger gestures or a combination of gestures.
For example, in this case, let's say we are trying to zoom out or zoom in a sticker and agent will trying to figure out, okay,
how to do that.
And another case is trying to like doing a drag and drop here, which usually involve like a long price, a certain long price uh UI component maybe for one second.
And then drag it and then move and then drop to a certain position.
And it agent is quite bad at this because test it has no idea how to compose all those operations and in each step it needs to sync,
which make it impossible to do those combinations.
And the third case is a hidden state, which apply to all the mobile applications.
For example, let's say we exported we export a video from IDs and we tap the export button but from UI we really cannot tell if the export really happened.
Is the exported video really like the is the exporting finished and is a fail has a good configuration which is 1080p 30 fps and are there any internal errors we cannot tell that from the UI.
So basically.
Like current UI validation is giving the agent to have the agent operating the app like a user but to have it doing the actual engineering work we need to provide an engineering view to the agent so in this case for example we want to answer those questions does the export really finish is a fail 2080p and are there any internal errors is really hard to tell from the just this UI and.
But if we if.
Add more information basically we expose those information to agent for example on top of the UI we provide the accessibility tree the component semantics we expose the app states and also the configuration of the output fail and by exposing those information to agents and now agent is able to answer those question like it does it really finish it can check the app state status and is a fail 2080p 30 fps it can go to the app storage and doing a really doing a valid check here and.
Are there internal errors it can just check the login and.
So basically like by making the app observable we providing an engineer's view to the agent so agent can operate the app much more efficiently more like a developer instead of a normal user so here's another example that I take from our like real world example uh so basically in this case we are trying to set the speed over a certain value video to 2 2x and to set it to 2x we basically need to adjust the slider like for actual user is easy it's basically you drag this knob here and it is 2x but for agent is surprisingly difficult because it has no idea like how the slider percentage map to the actual speed value so in reality we found out the agent will keep guessing it will do those like left and right it might slide a bit left and light speed right left then right then left then right and doing like you are in our in our experience usually ends up with like maybe 10 around 10 two calls and it costs lots of tokens and screenshots it can get there but usually take a very long time make it like usually is for the actual for useful validation so how do we fix this we expose the semantics on this slider so this is this is a code snippet from the Android Jetpack compose but what it does is to provide a semantics of this slider basically telling the agent that if you scroll to this percentage and what it's mapping speed here and by exposing the semantics here the agent knows how to do the proper scrolling it can use one two call instead of maybe nine or ten and it directly like it is working out of the box and by our evaluation it's like save the two calls reduce the two calls by average of 38 to nine and reduce the tokens by over 90%.
And the next so the next thing here is semantic actions so when building the semantic actions it's like when the observability is not in itself is not enough for example let's go back to the drag and drop example here let's say we're trying to long press here and.
Slide and drag here and drop and it is so difficult for the agent to do a combination of those gestures so it doesn't help too much even we have the all those test ID and accessibility tree here so what we end up doing is to build a CLI here which is something like IDs reorder clip clip 20 which we give it the clip ID and the tag the destination index and by calling this CLI the agent will directly finish this reorder action in one two call.
And it can verify if the action has finished by the CLI response here and.
So combining the discoverability and the semantic actions we build our verification agent so the verification agent is a combination of the features and the LM so by features I mean the deterministic stuff for example when doing a mobile app verification we need to do some like free stuff for example we need to build the app we need to install login and prepare the test media and making sure all the gating is working and those setups we do not need LM because those are deterministic and we don't want to waste the tokens here and what what needs LM here is uh to understand the prompt once we finish the setup we have the LM interpret the prompt into the CLI and the discoverability stuff we just built for example the prompt here which is create a project a video editing project from 2 1080p clips and export it at 1080p 30 fps and the agents will the LM agent will interpret this and calling the call responding CLI actions like the create select two videos and set up the export configuration and start exporting and for each step the agent will actually check the response from each CLI to make sure that each step is proceeding correctly and once finished the LM execution we're doing we are doing the teardown stuff which is like which is also deterministic so to make sure that each verification run is isolated without interfering with each other and.
So.
Next step so in the so next in the next few slides we I'll cover like what does so after what unlocks what when we have the verification agent so the first is the inner and outer loop so by inner loop we mean like when writing code the coding agent can verify the we have the verification agent verify the output of the coding agent meaning that it can fix itself it can verify its changes so which can like keep coding until it reaches a certain goal and by outer loop we mean like for every eligible change where we are run the verification on continuous integration to make sure those codes being checked in is like is being tested and.
In this example is the testing the video effect and on video in IDs we have lots of video effects and because due to the limit bandwidth of the QA we can only test 15 video effects one week in the past but now with verification agent we can actually wrap the agent call in a for loop script and run each agent run each each verification one by one and having a validator verify the output and in this way we can compress the entire.
Testing from like previously maybe eight weeks into around three hours and.
Another example is doing a editing audit so in this case we want to make sure our app is working great in Hindi language so because we have like 4% of the user in uh Hindi user but I don't know Hindi and I don't know how to verify that but but large language model is particularly good at like understanding those language so in this case we just ask the agent to explore the exhaust the app and check each screen and doing this the same flow one by one and compare the English and Hindi UI side by side and in this way the agent is actually being able to run 70 hours continuously and making around 2,000 screenshots and have over 200 findings with evidence and generate a report and we have the report reviewed and verified by our engineers and the content designers and this basically comprised what's used to take maybe a quarter to around two weeks and.
The last example here is the self-improving verification agent because we have those all those verification runs and each verification run will lead it will have the telemetry it will have the logging and all the output here and the agent is being able to read its past telemetry and to understand what is missing for example on a mobile verification it might miss a certain test ID or maybe missing a certain semantic action and agent is actually good at analyze what is miss missing and suggest to add those and we have the another agent basically scanning all those failures every day and then proposing those diffs those commits to improve the agent and the human will review those those diffs and once those diff get landed it will.
Improve the verification agent creating this flywheel and in this way we were able to improve the conclusive very rates from around 10% in the beginning to currently at around 55% in one month and we are now running about 1,000 or 2 from 1,000 to 2,000 verifications every day so okay so last two slides so basically that this is a video created by cloud code is something like what we what our life look like before the agentic coding it's pretty sequential so basically get up we're doing some investigation and doing some meeting coding lunch testing meeting bug fixing one-on-one coding and the problem here is like if you stop and your work stopped and you're in the project is bounded by your execution you are in the execution and once we have mobile once we have the agentic verification the human is actually out of the loop and the execution part is being taken away and being dedicated to the agent so human is.
Now responsible for doing the verification and unblock the agent and doing the planning and the agent will keep doing those execution execution execution execution and getting all the result and because the loop is closed there's not only.
Running one.
But for.
We’re running short on time, so we need to move on to the next speaker.
Okay.
I’m sorry.
Okay.
So I'll finish here.
Thank you so very much.
Okay.

## 原文 Original

呃，我们接下来有请来自Meta Instagram的彭公老师，分享的内容是写代码变快后，移动端体验移动端验收怎么办。有请。
喂，hello。
Okay, so so I'll just tap on the computer.
Okay.
好。
Okay, so so good afternoon everyone.
So I'm I'm Peng from Meta Instagram IDs.
So into this talk, I'm going to cover the how we enable agentic mobile verification on IDs.
IDs is a video editing app.
You can sync it something like a cap cut, a video editing to support to provide a video editing capabilities on mobile apps.
And so why do we uh does this work?
Does this work?
So why why do we need to like UI?
Why do we need agentic mobile verification?
But but the agent is already able to operate on a phone nowadays.
So for example, agents are already very good at doing simple operations.
For example, it's uh let's see in this flow, it's basically just open the display settings.
The agent will do check the screen and doing the screenshot and find the useful stuff and tap and react and decide what to do next.
And it it's doing a very good job for daily uh simple operations.
However, for in our case, the IDs is a video editing app.
This has lots of states.
It's lots of gestures.
And agent is pretty bad at gestures, especially especially like the multi-finger gestures or a combination of gestures.
For example, in this case, let's say we are trying to zoom out or zoom in a sticker and agent will trying to figure out, okay,
how to do that.
And another case is trying to like doing a drag and drop here, which usually involve like a long price, a certain long price uh UI component maybe for one second.
And then drag it and then move and then drop to a certain position.
And it agent is quite bad at this because test it has no idea how to compose all those operations and in each step it needs to sync,
which make it impossible to do those combinations.
And the third case is a hidden state, which apply to all the mobile applications.
For example, let's say we exported we export a video from IDs and we tap the export button but from UI we really cannot tell if the export really happened.
Is the exported video really like the is the exporting finished and is a fail has a good configuration which is 1080p 30 fps and are there any internal errors we cannot tell that from the UI.
So basically.
Like current UI validation is giving the agent to have the agent operating the app like a user but to have it doing the actual engineering work we need to provide an engineering view to the agent so in this case for example we want to answer those questions does the export really finish is a fail 2080p and are there any internal errors is really hard to tell from the just this UI and.
But if we if.
Add more information basically we expose those information to agent for example on top of the UI we provide the accessibility tree the component semantics we expose the app states and also the configuration of the output fail and by exposing those information to agents and now agent is able to answer those question like it does it really finish it can check the app state status and is a fail 2080p 30 fps it can go to the app storage and doing a really doing a valid check here and.
Are there internal errors it can just check the login and.
So basically like by making the app observable we providing an engineer's view to the agent so agent can operate the app much more efficiently more like a developer instead of a normal user so here's another example that I take from our like real world example uh so basically in this case we are trying to set the speed over a certain value video to 2 2x and to set it to 2x we basically need to adjust the slider like for actual user is easy it's basically you drag this knob here and it is 2x but for agent is surprisingly difficult because it has no idea like how the slider percentage map to the actual speed value so in reality we found out the agent will keep guessing it will do those like left and right it might slide a bit left and light speed right left then right then left then right and doing like you are in our in our experience usually ends up with like maybe 10 around 10 two calls and it costs lots of tokens and screenshots it can get there but usually take a very long time make it like usually is for the actual for useful validation so how do we fix this we expose the semantics on this slider so this is this is a code snippet from the Android Jetpack compose but what it does is to provide a semantics of this slider basically telling the agent that if you scroll to this percentage and what it's mapping speed here and by exposing the semantics here the agent knows how to do the proper scrolling it can use one two call instead of maybe nine or ten and it directly like it is working out of the box and by our evaluation it's like save the two calls reduce the two calls by average of 38 to nine and reduce the tokens by over 90%.
And the next so the next thing here is semantic actions so when building the semantic actions it's like when the observability is not in itself is not enough for example let's go back to the drag and drop example here let's say we're trying to long press here and.
Slide and drag here and drop and it is so difficult for the agent to do a combination of those gestures so it doesn't help too much even we have the all those test ID and accessibility tree here so what we end up doing is to build a CLI here which is something like IDs reorder clip clip 20 which we give it the clip ID and the tag the destination index and by calling this CLI the agent will directly finish this reorder action in one two call.
And it can verify if the action has finished by the CLI response here and.
So combining the discoverability and the semantic actions we build our verification agent so the verification agent is a combination of the features and the LM so by features I mean the deterministic stuff for example when doing a mobile app verification we need to do some like free stuff for example we need to build the app we need to install login and prepare the test media and making sure all the gating is working and those setups we do not need LM because those are deterministic and we don't want to waste the tokens here and what what needs LM here is uh to understand the prompt once we finish the setup we have the LM interpret the prompt into the CLI and the discoverability stuff we just built for example the prompt here which is create a project a video editing project from 2 1080p clips and export it at 1080p 30 fps and the agents will the LM agent will interpret this and calling the call responding CLI actions like the create select two videos and set up the export configuration and start exporting and for each step the agent will actually check the response from each CLI to make sure that each step is proceeding correctly and once finished the LM execution we're doing we are doing the teardown stuff which is like which is also deterministic so to make sure that each verification run is isolated without interfering with each other and.
So.
Next step so in the so next in the next few slides we I'll cover like what does so after what unlocks what when we have the verification agent so the first is the inner and outer loop so by inner loop we mean like when writing code the coding agent can verify the we have the verification agent verify the output of the coding agent meaning that it can fix itself it can verify its changes so which can like keep coding until it reaches a certain goal and by outer loop we mean like for every eligible change where we are run the verification on continuous integration to make sure those codes being checked in is like is being tested and.
In this example is the testing the video effect and on video in IDs we have lots of video effects and because due to the limit bandwidth of the QA we can only test 15 video effects one week in the past but now with verification agent we can actually wrap the agent call in a for loop script and run each agent run each each verification one by one and having a validator verify the output and in this way we can compress the entire.
Testing from like previously maybe eight weeks into around three hours and.
Another example is doing a editing audit so in this case we want to make sure our app is working great in Hindi language so because we have like 4% of the user in uh Hindi user but I don't know Hindi and I don't know how to verify that but but large language model is particularly good at like understanding those language so in this case we just ask the agent to explore the exhaust the app and check each screen and doing this the same flow one by one and compare the English and Hindi UI side by side and in this way the agent is actually being able to run 70 hours continuously and making around 2,000 screenshots and have over 200 findings with evidence and generate a report and we have the report reviewed and verified by our engineers and the content designers and this basically comprised what's used to take maybe a quarter to around two weeks and.
The last example here is the self-improving verification agent because we have those all those verification runs and each verification run will lead it will have the telemetry it will have the logging and all the output here and the agent is being able to read its past telemetry and to understand what is missing for example on a mobile verification it might miss a certain test ID or maybe missing a certain semantic action and agent is actually good at analyze what is miss missing and suggest to add those and we have the another agent basically scanning all those failures every day and then proposing those diffs those commits to improve the agent and the human will review those those diffs and once those diff get landed it will.
Improve the verification agent creating this flywheel and in this way we were able to improve the conclusive very rates from around 10% in the beginning to currently at around 55% in one month and we are now running about 1,000 or 2 from 1,000 to 2,000 verifications every day so okay so last two slides so basically that this is a video created by cloud code is something like what we what our life look like before the agentic coding it's pretty sequential so basically get up we're doing some investigation and doing some meeting coding lunch testing meeting bug fixing one-on-one coding and the problem here is like if you stop and your work stopped and you're in the project is bounded by your execution you are in the execution and once we have mobile once we have the agentic verification the human is actually out of the loop and the execution part is being taken away and being dedicated to the agent so human is.
Now responsible for doing the verification and unblock the agent and doing the planning and the agent will keep doing those execution execution execution execution and getting all the result and because the loop is closed there's not only.
Running one.
But for.
时间原因必须得进行下一位了。
Okay.
老师不好意思。
Okay.
So I'll finish here.
非常非常感谢。
好的。
