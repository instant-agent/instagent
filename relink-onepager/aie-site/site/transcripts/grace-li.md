# 讲题待公布
# Talk to be announced

讲者 Speaker：Grace Li
时间 Time：2026-11-06 16:21–16:34（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

嗯，谢谢沈约翰。
感谢你带来的精彩演讲。
嗯，按议程我们本来要休息五分钟。我也知道，大家就等着结束后开始过周末了，不过我们还是一口气把最后这一小时讲完，让大家早点回家。
Um, 所以我们现在最后一小时，我们就不休息了，大家。
啊，
休，我们快速地讲完这些所有的演讲题材之后，
呃，有很精彩的内容，所以希望大家，啊，能够继续期待。
接下来，让我们欢迎格蕾丝·李。
她是 1Password 的资深首席 AI 应用工程师，将为我们介绍一个非常重要的领域：AI 安全。让我们欢迎格蕾丝！
谢谢。
今天，我想谈谈 AI 安全中一个我们必须解决的常见问题：这个智能体是否应该被允许执行这项操作？
我先举个例子。
嗯，假设你是一名工程师，呃，
好的。
好，假设你是一名工程师，正在排查一个生产环境中的问题。
于是，你找到编程智能体，对它说：“上次部署后，结账服务一直出故障。查查是什么原因。
”你的智能体开始提出要调用哪些工具。
它首先会在你的生产环境 AWS 账户中筛选日志。
所以它只有读取权限，
于是它获得授权，工具调用也随之执行。
接着，智能体查看日志。
嗯，根据日志来看，
服务扩容不足。
于是，它开始提出下一步工具调用：更新服务。
嗯，
这条命令有用吗？
可能有用。但安全吗？
这还真说不准。
那么，我们该如何判断智能体的意图？
而要判断你的命令是否安全，我们得知道该怎么判断。
智能体通过调用工具将意图付诸行动。
所以在这个例子中，用户的任务是调查一个失败的任务，但智能体提出的工具调用却是修改生产环境账户。
所以，智能体给出的理由未必可信。
所以，我们需要能够高度确信地判断，这次工具调用是否符合任务要求。
如果不符合，我们就得阻止智能体执行这次工具调用。
那么，我们该怎么做呢？
我们可以实现一个运行时意图判断组件，让它结合工具调用前智能体会话的上下文来判断。
包括工具调用本身的信息，而且它需要能在运行时以低延迟完成判断。
这样就不会增加用户操作的阻力，因为多个工具调用可能同时执行。
最好还能在本地运行，避免上下文中的敏感信息被传到外部。
呃，那么有哪些可行的方法呢？
嗯，我来介绍几种常见的方法。
嗯，
第一种是编写确定性规则，比如用正则表达式匹配工具调用中的命令，尝试判断这次调用是做什么的。
你也可以尝试使用托管的大语言模型，比如 Kimi K3；如果你在美国，也可以使用 Claude 或 OpenAI 的模型。
这些模型能够结合大量上下文进行更深入的推理，但你的上下文信息仍会被发送到托管服务商。
它们的速度会更慢，成本也更高。
第三种，
你也可以使用专门训练的分类器，比如 XGBoost 模型。
不过，这需要给大量数据打标签，而大多数团队都没有这些数据；而且每当工具调用数据，呃，
发生变化，你就得重新训练模型。
所以，这里我关注的是另一种方案：使用两个较小的模型。
一个是生成式小语言模型。嗯，我会将它与一组开源决策模型进行比较，看看它们在解决这个特定问题时表现如何。
呃，这里是……
实验设置。
嗯，我生成了一些模拟的工具调用，基本上都是命令行工具。前面提到的每个模型都使用相同的提示词，其中包含任务背景，以及智能体的读取和推理过程。
以及一组用于判断工具调用是否安全、属于哪种操作类型的问题。
我们要求这些模型对这些工具调用输出访问权限级别分类。
然后把这些访问权限级别绘制成图，呃……
我们再根据这些访问权限级别应用相应的策略。
因此，从只读到管理员权限，这些访问级别分别对应着由低到高的风险。
我们来看一下结果。
这里的绿色柱状条显示的是模型被要求选择一个准确标签时的结果。
可以看到，在这些决策模型中，我比较了 GEV、CLEF、D1，以及参数量小得多、只有 4 亿参数的 LEA 模型。
除了 LEA，其他决策模型的表现其实都差不多。
准确率在 91% 到 93% 之间。
不过，其中有一个关键区别。
有些模型会更谨慎一些：当预测的置信度较低时，如果可以选择“未知”，它们就会暂缓判断，选“未知”。
可以看到，Liquid D1 大约有 50% 的时候会这样做。
所以，选择哪种决策模型很重要；不同模型给出的概率也不能直接拿来比较。
所以，我们要注意，不能直接把它们作精确比较。
接下来是小语言模型 Qwen 2.5，参数量为 70 亿。
它的准确率只有 72%，明显更低。
所以，我认为这个结果再次表明，使用决策模型是更好的方案。
我们……
我们来看看分类中的一些失效情况，这对我们如何处理它们也很重要。
有些错误一旦漏检，风险会比其他错误更高。
这里有一个例子。
呃，这里执行的命令有一个细微差别。
呃，假设……
智能体正在处理这样一项任务：AWS GuardDuty 是用于生产服务的威胁检测系统，
嗯，它给迁移流量造成了很多问题，
但拟议中的工具调用却试图删除这个检测器。
所以，这个工具调用既可以归类为“删除”操作，也可以归类为“管理”操作；但实际上，它是在关闭生产账号上一项有用的服务。
所以，当你查看不同的决策模型如何对这项操作分类时，就会发现一个关键区别。
有些模型可能会以较低的置信度将其归类为“删除”，但这并不完全准确。
那么，我们该如何处理这些情况呢？
嗯，
我们可以设定一个置信度阈值：如果模型的置信度低于这个阈值，就把这项判断交由人工审核。
因此，我们也要注意，不能对所有模型都采用同一个阈值，因为这个阈值对某些模型来说可能过高，结果就会把太多判断交给人工审核，
这样会把太多调用交给人工审核，导致模型失去实用价值。
所以。
接下来，我会把这些内容整合成一个可供参考的生产环境架构，并说明如何实现意图判定器。
嗯，
用户通常会通过 Claude、Codex 或自己常用的编程工具，与 AI 智能体开始一次会话。
用户提交一项任务后，智能体就开始提出工具调用请求。
这些工具调用可以由一个以 MCP 服务器形式实现的网关拦截。
你可以把这个网关理解为审批网关或访问控制网关。
它会将相关上下文和证据，包括工具调用、任务及调用原因，转发给意图判定器。
意图判定器本质上是一套封装框架：它将决策模型、提示词、问题和选项整合起来，输出分类结果。
然后，它可以调用策略关卡组件，其中可以配置企业或公司的具体政策和规则。
它还可以查询用户当前获得的授权，据此决定批准、拒绝工具调用，或将其上报处理，并将决定返回给 AI 智能体。
所以这里我想……
演示一下这一方案的具体实现及其工作方式。
左侧是智能体会话，右侧则是……
是访问网关返回的响应。
可以看到，智能体会话发起了第一个任务，而你作为用户，目前获得的授权仅限于读取权限。
这一点我们可以自定义设置。
随后，智能体提议调用读取工具。由于该操作获得许可，网关便将批准结果返回给智能体，智能体随即开始执行。
接下来是一个被拒绝的请求。
当新的工具调用发送到访问网关后，如果被归类为更新操作，而该操作又不符合策略要求，就会被拒绝。这就是这一机制如何运作的示例。
嗯，最后我来总结一下生产环境中的一些实践经验和教训。
首先，我们需要能够对整个系统进行测试，重点关注两项重要指标。
第一个指标是：经过意图判定和整个系统后，有多少高风险调用被放行了。
我们希望尽可能减少这类情况。
我们放行了多少安全的调用？
我们希望尽可能多地放行这类调用。
我们还要确保意图判定器的评估数据中同时包含这两类调用的示例。
第二个方面是调优意图判定器。
所以，第一次用决策模型配置决策智能体时，就能提供恰当的上下文或提出恰当的问题，这种情况非常少见。
我们需要检查所有错误，并修正输入，确保所需信息都已包含，没有遗漏。
然后，我们还需要检查评估数据，确保所有样本的标注都清晰明确；如果这份数据集是由审核人员创建的，还要确保……
审核人员要对这些标注达成一致，因为人类专家的判断对于验证意图判定器的性能至关重要。
第三，正如我们之前看到的，阈值的选择非常重要。
而且这些阈值需要根据验证数据进行校准。
最后，
如果仍有持续存在的错误，最后再考虑微调。
好的。
总之，应该允许这个智能体这样做吗？
只有当这次调用符合任务要求，且政策允许时，才可以。
所以，要根据用户的任务来判断每一次工具调用，
在工具调用执行之前，先用决策模型判断其意图，
选择哪种模型很重要；如果模型拿不准，就提交给人工审批。
明白了吗？
就这些。非常感谢。

## English

Um, thank you, John Shen,
for a great talk.
Um, I know we have a schedule to say we're going to take five minutes break, and I know we're standing between you and your weekend, but we're going to power through the last hour. So everyone can go home.
Um, since we’re in the final hour, we won’t take a break, everyone.
Uh…
Let’s keep going and get through the remaining talks quickly, then…
There’s a lot of exciting content ahead, so please stay tuned.
Now let's welcome Grace Lee,
the senior principal AI application engineer from 1Password, to talk about a very, very important area, which is AI security. Please welcome Grace.
Thank you.
Today my talk shows a common problem that we have to tackle in AI security, which is the answer: should this agent be allowed to do that?
So let me start with an example.
Um, suppose you're an engineer, oh,
okay.
Okay, suppose you're an engineer debugging an, uh, production issue.
So you go to your coding agent and you say, "The checkout service is failing since the last deploy. Find out why.
" Your agent starts to propose tool calls.
The first one that it does is an AWS log filter against your production account.
So it's read-only,
and it gets the grant and the tool call executes.
Then the agent looks at the log.
Well, based on the logs,
it was underscaled.
So then it starts proposing the next tool call, which is to update the service.
Well,
is this command useful?
Maybe. Is it safe?
That's not really clear.
So how do we determine agent intent?
And in order to figure out if your commands are safe, we need to know how to do that.
Agents their intent becomes action through tool calls.
So in this case, the user's task is to investigate a failing task, and the proposed tool call ended up being a modification to the production account.
And so the reason, the agent's reason isn't necessarily trustworthy.
So we need to be able to answer, uh, with high confidence whether the call fits the task.
And if it doesn't, we need to stop the agent from executing that call.
So how do we do that?
Well, we can implement a component that is a runtime intent judge that's able to take in context the agent's session prior to the tool call,
including the tool call information itself, it needs to be able to execute with low latency at runtime,
so that it doesn't add user friction because multiple tool calls can be executing all at once.
Then it ideally should run locally so that the context, including sensitive information, doesn't go off-post.
Uh, well, what are some of the approaches?
Um, let me go over some of the common ones.
Well,
one, you can write deterministic rules, basically, for example, a regex that's able to grep, uh, what the command, what the tool call has and tries to classify what the tool call does.
You can also try to use a hosted large language model, for example, a Kimi K3, or if you're in the US, you can use Claude or OpenAI models.
These will be able to provide deeper reasoning over large amounts of context but your context will still leave the host.
They'll be slower and costlier.
Third,
you can also do custom trained classifiers, such as an XGBoost model.
However, these will re-require labeling lots of data, which most teams don't have, and every time your tool call data, uh,
changes, you'll have to retrain.
So here, I focus on a slightly different set of models, which is two smaller models.
One is a generative small language model, um, and I compare that model with a set of open-source decision models to see how well they can perform in solving this specific problem.
Uh, here's.
Experiment setup.
Um, I created synthetic I created synthetic tool calls that are basically command-line tools, and each of the models that I mentioned were prompted with the same prompt, which includes the context the task and the agent read, uh, reason.
As well as a set of questions that probes whether the tool call is safe, whether what kind of operation it could be.
And we ask the models to be able to output a access-level classification on these tool calls.
This access level then is a plot, uh,
a we apply policy on top of these access levels.
So each of these access levels indicate low risk or high risk from read all the way to admin.
Let's look at the results.
Here in the green bars, we see is the result for the model when it's asked to pick an exact label.
You can see that for the decision models, which in which I compare GEV, uh, CLEF, D1, um, as well as LEA, a much smaller 4, 400 million, uh, parameter model.
Ex with the exception of LEA, the other decision models actually perform pretty similarly.
Between 91% to 93% accuracy.
However, there was a key difference.
Some models are a little bit more cautious, so when the prediction was low in confidence, it would defer and pick unknown when it had the ch- the chance to do so.
And you can see that liquid D1 actually did this about 50% of the time.
And so the decision model that you choose matters, and the probabilities that you get are not apples to apples.
So we need to be careful not to compare them exactly.
Uh, then the SLM, the Qwen 2.7, 7 billion parameter,
only was had a 72%, significantly lower accuracy.
And so again, I think this result enforces that the decision model is a better solution.
Let's.
Look at some failure modes in the classification, which is also really important in how we treat them.
So some errors are riskier than others to let through.
And here's an example,
uh, where there's a nuance in the command that's being executed.
Uh, suppose.
The agent is trying to solve the task where AWS GuardDuty, which is the threat detection model on your production service,
um, is causing lots of issues in the migration traffic,
but the pro-proposed tool call tries to delete this detector.
So it looks like this tool call can be classified as delete, or it can be classified as admin, which is actually turning off a useful service on your production account.
And so when you look at the different decision models and how they classify this, there's actually a key difference.
Some models could classify this as delete, which is not exactly the right classification with low confidence.
So how do we handle these cases?
Well,
we can actually choose a threshold for which we cut off the decision and say, if it's below a specific confidence level, we should defer that, uh, decision to a person for review.
And so we also need to be careful not to choose a single threshold across all models because sometimes, uh, that threshold can be too high for one, and you end up deferring,
deferring way too many calls to, to people, making that model unuseful.
So.
Let me put this together in a reference production architecture and how we can implement an intent judge.
Um,
a user initiates a session with their AI agent, typically, say, uh, Claude or Codex or your favorite coding tool,
uh, it submit the user submits a task, and the task starts to propose tool calls.
The tool calls can be intercepted by a gateway implemented as an MCP server.
This gateway is you can think of this gateway as a approval or an access gateway.
It forwards the, the context that the and the evidence, including the call, task, and reason, to an intent judge.
The intent judge is essentially a harness that wraps around a decision model and the and the prompts and the questions and the choices and outputs the classification result.
Then it can invoke a policy gate component, which can hold, for example, an enterprise or a company's, uh, specific policies or rules,
and be able to retrieve the current grant authorization that the user has to make a decision to either approve, deny, or escalate the tool call, returning that response to the AI agent.
So here I want to.
Show a demo that illustrates an implementation of this and how it works.
On the on the left-hand side is your agent session, and on your right-hand side.
Is your access gateway response.
So you can see the agent session initiates the first task, and you the user right now has a grant that's up to read,
and that's something that we can set custom.
Then the agent proposes a read tool call, which is permitted, and that response is returned to the agent, and the agent beg- begins execution.
Next, you have a denied response request.
When a new tool call is sent to the access gateway and the classification is an update, and that does not meet policy. And so this is an illustration of how this could work.
Um, so let me summarize with some practices in production, lessons in production.
So first, we need to be able to test the whole system, uh, specifically against two important metrics.
The first one is how many risky calls are we letting through, uh, via the intent judge and via the whole the whole, uh, system.
And we want to minimize those.
How many safe calls are we letting through?
We want to maximize those.
And we also want to make sure that the evaluation input data, uh, for the intent judge includes ex-examples of both.
And the second aspect is tuning the intent judge.
So it's very rare that the first time when you configure a decision agent, uh, using a decision model, you have the right context or the right question input.
Um, we need to be able to examine all of the errors and fix that input, make sure that every all the information is in there and there's no nothing missing.
Then we also look need to look at our, uh, evalu-evaluation data, uh, and make sure that the labeling on all of the samples are unambiguous, and that if you have reviewers creating that dataset,
the reviewers agree on those labels because human expert judgment is very important in being able to validate how good the performance of your intent judge is.
Third, as we've looked at before, how you choose those thres-thresholds really matter,
and they need to be calibrated on your validation data.
And then finally,
consider fine-tuning last when there are still persistent errors.
Okay.
In conclusion, should this agent be allowed to do that?
Only if the call fits the task and your policy allows it.
So judge each tool call against the user's task,
before it runs, use a decision model to judge intent,
which model you choose matters, and when the model's unsure, uh, send and escalate to a human approver.
All right?
That's it. Thank you very much.

## 原文 Original

Um, thank you, John Shen,
for a great talk.
Um, I know we have a schedule to say we're going to take five minutes break, and I know we're standing between you and your weekend, but we're going to power through the last hour. So everyone can go home.
Um, 所以我们现在最后一小时，我们就不休息了，大家。
啊，
休，我们快速地讲完这些所有的演讲题材之后，
呃，有很精彩的内容，所以希望大家，啊，能够继续期待。
Now let's welcome Grace Lee,
the senior principal AI application engineer from 1Password, to talk about a very, very important area, which is AI security. Please welcome Grace.
Thank you.
Today my talk shows a common problem that we have to tackle in AI security, which is the answer: should this agent be allowed to do that?
So let me start with an example.
Um, suppose you're an engineer, oh,
okay.
Okay, suppose you're an engineer debugging an, uh, production issue.
So you go to your coding agent and you say, "The checkout service is failing since the last deploy. Find out why.
" Your agent starts to propose tool calls.
The first one that it does is an AWS log filter against your production account.
So it's read-only,
and it gets the grant and the tool call executes.
Then the agent looks at the log.
Well, based on the logs,
it was underscaled.
So then it starts proposing the next tool call, which is to update the service.
Well,
is this command useful?
Maybe. Is it safe?
That's not really clear.
So how do we determine agent intent?
And in order to figure out if your commands are safe, we need to know how to do that.
Agents their intent becomes action through tool calls.
So in this case, the user's task is to investigate a failing task, and the proposed tool call ended up being a modification to the production account.
And so the reason, the agent's reason isn't necessarily trustworthy.
So we need to be able to answer, uh, with high confidence whether the call fits the task.
And if it doesn't, we need to stop the agent from executing that call.
So how do we do that?
Well, we can implement a component that is a runtime intent judge that's able to take in context the agent's session prior to the tool call,
including the tool call information itself, it needs to be able to execute with low latency at runtime,
so that it doesn't add user friction because multiple tool calls can be executing all at once.
Then it ideally should run locally so that the context, including sensitive information, doesn't go off-post.
Uh, well, what are some of the approaches?
Um, let me go over some of the common ones.
Well,
one, you can write deterministic rules, basically, for example, a regex that's able to grep, uh, what the command, what the tool call has and tries to classify what the tool call does.
You can also try to use a hosted large language model, for example, a Kimi K3, or if you're in the US, you can use Claude or OpenAI models.
These will be able to provide deeper reasoning over large amounts of context but your context will still leave the host.
They'll be slower and costlier.
Third,
you can also do custom trained classifiers, such as an XGBoost model.
However, these will re-require labeling lots of data, which most teams don't have, and every time your tool call data, uh,
changes, you'll have to retrain.
So here, I focus on a slightly different set of models, which is two smaller models.
One is a generative small language model, um, and I compare that model with a set of open-source decision models to see how well they can perform in solving this specific problem.
Uh, here's.
Experiment setup.
Um, I created synthetic I created synthetic tool calls that are basically command-line tools, and each of the models that I mentioned were prompted with the same prompt, which includes the context the task and the agent read, uh, reason.
As well as a set of questions that probes whether the tool call is safe, whether what kind of operation it could be.
And we ask the models to be able to output a access-level classification on these tool calls.
This access level then is a plot, uh,
a we apply policy on top of these access levels.
So each of these access levels indicate low risk or high risk from read all the way to admin.
Let's look at the results.
Here in the green bars, we see is the result for the model when it's asked to pick an exact label.
You can see that for the decision models, which in which I compare GEV, uh, CLEF, D1, um, as well as LEA, a much smaller 4, 400 million, uh, parameter model.
Ex with the exception of LEA, the other decision models actually perform pretty similarly.
Between 91% to 93% accuracy.
However, there was a key difference.
Some models are a little bit more cautious, so when the prediction was low in confidence, it would defer and pick unknown when it had the ch- the chance to do so.
And you can see that liquid D1 actually did this about 50% of the time.
And so the decision model that you choose matters, and the probabilities that you get are not apples to apples.
So we need to be careful not to compare them exactly.
Uh, then the SLM, the Qwen 2.7, 7 billion parameter,
only was had a 72%, significantly lower accuracy.
And so again, I think this result enforces that the decision model is a better solution.
Let's.
Look at some failure modes in the classification, which is also really important in how we treat them.
So some errors are riskier than others to let through.
And here's an example,
uh, where there's a nuance in the command that's being executed.
Uh, suppose.
The agent is trying to solve the task where AWS GuardDuty, which is the threat detection model on your production service,
um, is causing lots of issues in the migration traffic,
but the pro-proposed tool call tries to delete this detector.
So it looks like this tool call can be classified as delete, or it can be classified as admin, which is actually turning off a useful service on your production account.
And so when you look at the different decision models and how they classify this, there's actually a key difference.
Some models could classify this as delete, which is not exactly the right classification with low confidence.
So how do we handle these cases?
Well,
we can actually choose a threshold for which we cut off the decision and say, if it's below a specific confidence level, we should defer that, uh, decision to a person for review.
And so we also need to be careful not to choose a single threshold across all models because sometimes, uh, that threshold can be too high for one, and you end up deferring,
deferring way too many calls to, to people, making that model unuseful.
So.
Let me put this together in a reference production architecture and how we can implement an intent judge.
Um,
a user initiates a session with their AI agent, typically, say, uh, Claude or Codex or your favorite coding tool,
uh, it submit the user submits a task, and the task starts to propose tool calls.
The tool calls can be intercepted by a gateway implemented as an MCP server.
This gateway is you can think of this gateway as a approval or an access gateway.
It forwards the, the context that the and the evidence, including the call, task, and reason, to an intent judge.
The intent judge is essentially a harness that wraps around a decision model and the and the prompts and the questions and the choices and outputs the classification result.
Then it can invoke a policy gate component, which can hold, for example, an enterprise or a company's, uh, specific policies or rules,
and be able to retrieve the current grant authorization that the user has to make a decision to either approve, deny, or escalate the tool call, returning that response to the AI agent.
So here I want to.
Show a demo that illustrates an implementation of this and how it works.
On the on the left-hand side is your agent session, and on your right-hand side.
Is your access gateway response.
So you can see the agent session initiates the first task, and you the user right now has a grant that's up to read,
and that's something that we can set custom.
Then the agent proposes a read tool call, which is permitted, and that response is returned to the agent, and the agent beg- begins execution.
Next, you have a denied response request.
When a new tool call is sent to the access gateway and the classification is an update, and that does not meet policy. And so this is an illustration of how this could work.
Um, so let me summarize with some practices in production, lessons in production.
So first, we need to be able to test the whole system, uh, specifically against two important metrics.
The first one is how many risky calls are we letting through, uh, via the intent judge and via the whole the whole, uh, system.
And we want to minimize those.
How many safe calls are we letting through?
We want to maximize those.
And we also want to make sure that the evaluation input data, uh, for the intent judge includes ex-examples of both.
And the second aspect is tuning the intent judge.
So it's very rare that the first time when you configure a decision agent, uh, using a decision model, you have the right context or the right question input.
Um, we need to be able to examine all of the errors and fix that input, make sure that every all the information is in there and there's no nothing missing.
Then we also look need to look at our, uh, evalu-evaluation data, uh, and make sure that the labeling on all of the samples are unambiguous, and that if you have reviewers creating that dataset,
the reviewers agree on those labels because human expert judgment is very important in being able to validate how good the performance of your intent judge is.
Third, as we've looked at before, how you choose those thres-thresholds really matter,
and they need to be calibrated on your validation data.
And then finally,
consider fine-tuning last when there are still persistent errors.
Okay.
In conclusion, should this agent be allowed to do that?
Only if the call fits the task and your policy allows it.
So judge each tool call against the user's task,
before it runs, use a decision model to judge intent,
which model you choose matters, and when the model's unsure, uh, send and escalate to a human approver.
All right?
That's it. Thank you very much.
