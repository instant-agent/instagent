# 你的代码仓库，你的评测基准。
# Your Repo. Your Benchmark.

讲者 Speaker：Roman Shirochenko
时间 Time：2026-11-05 15:35–15:43（实际 actual）· AIE Shanghai · 分会场 Breakout Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1901713953

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

接下来的嘉宾是Roman Shirojingo，来自Booking Holdings的Agoda。
他分享的内容是Your Report，Your Benchmark，呃，有请。
大家好，我叫罗曼。
我在 Booking Holdings 旗下的 Agoda 担任工程经理。
现在有个问题：你们能听到我说话吗？
问题在于：我们这个大型组织每年要处理超过 10 万个合并请求（MR），这会占用开发人员大量时间。
我们该如何复用它？
今天我想讨论两个问题：如何评估我们提供的上下文，以及如何提高一次生成的成功率。
我们团队想到了一个简单的办法：把已经合并的合并请求重新跑一遍，从中总结经验。
在此基础上，
我们搭建了一套框架，包含三个步骤。首先是准备任务：获取工单和 GitLab 上的描述，并生成提示词。
第二步，我们让智能体重新执行一遍。
最后一步，我们用原合并请求（MR）中已有的标准测试来评估结果。
接下来我想讲一个生产环境中的服务。我们团队为这个服务投入了大量精力来完善上下文：智能体配置、技能说明、架构文档，应有尽有。
我们把这个服务称为 A。现在，我们决定评估为它准备的上下文。第一轮测试选取 10 个合并请求（MR），进行 A/B 测试：A 组移除所有上下文，B 组则保持原样。
结果出乎意料：两组的任务完成率相同，但使用我们提供的上下文后，成本反而高了 8%。这让我们开始思考：如何优化上下文，降低成本？
接下来，我们决定优化成本，于是选用了上下文压缩工具，并采用 GitHub 上一个热门的开源项目 Headroom，开展第二轮 A/B 测试。
每项任务的耗时降低了 50%，但通过率也下降了 30%。也就是说，智能体的表现差了三成。这真的值得吗？我们团队认为不值得，于是决定继续寻找更好的方案。
下一轮测试，我们换用了另一个工具 AST Grapify。再次运行测试后，这次终于实现了成本下降。
在我们的测试中，成本降低了 24%。
效果很不错。
把它推广到其他服务吧。
不过，在推广之前，我们先用另一个代码仓库做了测试。这次结果却完全相反：成本增加了 30%。
经过这些测试，我们得出了一个结论：应该以自己的基准测试和代码仓库为准。模型、工具、仓库规模和上下文都在不断变化，影响因素太多。因此，我们应该专注于自己的代码仓库，立足现状持续改进。
在此基础上，我们又向前迈了一步：把重点放在合并请求（MR）上。接下来要问的是：哪些因素阻碍了我们一次性完成任务？
为此，我们会重点关注三类评估：人工审核、测试，以及由大语言模型评审生成的行为检查。
我们会围绕这里的主要改动反复迭代，直到取得成功，实现一次性完成。
所以，我们把所有内容都封装进一个 Skill。我们期望它输出的是上下文 MR，也就是一份补丁，能让我们的上下文随着时间推移不断完善。
现在我们回到服务 A。
我们用这个 Skill 做了多轮实验，并基于多个合并请求（MR）进行迭代优化。
我们发现了多个可以改进上下文的地方，包括上下文之间的冲突，以及其他需要完善的内容。
这里有个很典型的例子：我们在 AGENTS.md 文件中写着，如果要添加新契约，就放到 command 文件夹。智能体严格照做了，开发者也提交了合并请求。但审核人打开后却评论说：“这个应该放在 core 文件夹，请重新修改。”
同样的情况在三个合并请求中发生了三次。
仅仅因为上下文中的指令相互冲突，就浪费了大量时间。
这正是我们要找的典型案例。通过持续改进，我们的目标是最终做到一次就成功。
最后，我想分享我们总结出的三点最重要的经验。
第一，复用开源评估框架。
我们一开始打算从零搭建自己的评估框架，后来发现了一个很好的解决方案：Harbor。这是 Terminal-Bench 团队推出的开源项目。我们建议大家优先采用它，省去自行搭建的工作。
第二，聚焦自己的代码仓库，持续进行渐进式改进。
最后，也是我今天最想留给大家的一点：开始利用你们的合并请求（MR）来训练智能体。
谢谢。
好的感谢Roman。

## English

Our next speaker is Roman Shirojingo from Agoda, part of Booking Holdings.
His presentation is titled “Your Report, Your Benchmark.” Please welcome him.
Hi everyone, my name is Roman,
I work in Agoda Booking Holdings as an engineering manager.
Here's the challenge: can you hear me?
Here's the challenge: our one big organization produces over 100,000 MR per year, this is the huge amount of developer time on the point of view.
How we can reuse it?
Today I want to talk about two questions: how we can benchmark our context, and how can we improve our one-shots.
In our team we come up with one simple idea: let's take our merge MRs replay it again and let's learn something from it.
Based on it,
we build our framework, our framework contains three three steps: first, we prepare the task we get our ticket and GitLab description and generate prompt.
Second, we ask agent to replay,
and last step we evaluate our results our our golden tests that we already have in the merchant MR.
Now my story is about one production store one production service our team heavily invest in the context for this service we have everything we have agent and gis skills architecture files let's.
Call our service A now we decided let's benchmark our our context our first test is we will take 10 MRs and then we will do AB test on A side we will remove all the context and on B side we will keep it as it is.
Result was surprising solution rate was the same but the cost was 8% higher with our context so that's our context help us how we can optimize the cost.
Next we decided let's optimize the cost so we'll choose um context and compaction tool and we took some popular GitHub repository project headroom and run the second AB test this.
Time cost per task dropped by by 50% but pass rate decreased by 30% as well so our agent become 30% dumper is it really worth it our team decide no let's continue to search.
Next test we took another tool AST uh uh grapify so we run our test this time we finally receive cost reduction.
24% lower for our test.
Great results.
Let's roll out for the other services.
But before let's run it against some another repository so we run the test against another repository this time we have completely opposite results 30% higher cost.
After this one we come up with one single conclusion we should focus on our own benchmark and our own repositories there is too many changing factors models tools repository size context change all the time so we should focus on our own repositories and work on the improving on the uh as it is.
After this one we go even further let's focus on MR and our next question is what prevents our one-shot completion.
For this one we will focus more on the three evals accepting human reviews our tests and also behavior checks that will generate from judges LLM.
The main change here we'll iterate against we will come up with a success and we'll receive one-shot.
So we wrap everything in the skill the output from the skill that we have expecting is context MR so this is the patch that will improve our context over the time.
Now let's come back to our service A.
We took our skill and we run multiple experiments and we train against multiple MRs.
We found multiple cases where we can improve our context we found the conflict context conflicts we found context improvements.
Here is one good example that we found in the agent MD file we had the instruction if you want to put the new contract please put it in the command folder agent was following exactly the same command and developer was raising MR then the reviewer was opening MR and pushing back with the comment oh this should be in the core folder please redo it.
So exact case happens over the three times over the three MRs.
Huge amount of the wasting time only because of the context on the context conflict.
This is exact case that we are looking for and over the time we are target to achieve our one-shots.
Now as a conclusion I want to share the three top key learnings that we found.
First reuse the open source evaluation framework.
We start to build from the scratch our framework then we found great solution is harbor this is the open source project from the terminal bench creators code is for the teams for building this one and our recommendations.
Second focus on your own repository and incremental improvements.
And the last thing a last learning and this is the key idea that I want to leave you from my speech today you should start to use your merge MRs to train your agent.
Thank you.
Thank you, Roman.

## 原文 Original

接下来的嘉宾是Roman Shirojingo，来自Booking Holdings的Agoda。
他分享的内容是Your Report，Your Benchmark，呃，有请。
Hi everyone, my name is Roman,
I work in Agoda Booking Holdings as an engineering manager.
Here's the challenge: can you hear me?
Here's the challenge: our one big organization produces over 100,000 MR per year, this is the huge amount of developer time on the point of view.
How we can reuse it?
Today I want to talk about two questions: how we can benchmark our context, and how can we improve our one-shots.
In our team we come up with one simple idea: let's take our merge MRs replay it again and let's learn something from it.
Based on it,
we build our framework, our framework contains three three steps: first, we prepare the task we get our ticket and GitLab description and generate prompt.
Second, we ask agent to replay,
and last step we evaluate our results our our golden tests that we already have in the merchant MR.
Now my story is about one production store one production service our team heavily invest in the context for this service we have everything we have agent and gis skills architecture files let's.
Call our service A now we decided let's benchmark our our context our first test is we will take 10 MRs and then we will do AB test on A side we will remove all the context and on B side we will keep it as it is.
Result was surprising solution rate was the same but the cost was 8% higher with our context so that's our context help us how we can optimize the cost.
Next we decided let's optimize the cost so we'll choose um context and compaction tool and we took some popular GitHub repository project headroom and run the second AB test this.
Time cost per task dropped by by 50% but pass rate decreased by 30% as well so our agent become 30% dumper is it really worth it our team decide no let's continue to search.
Next test we took another tool AST uh uh grapify so we run our test this time we finally receive cost reduction.
24% lower for our test.
Great results.
Let's roll out for the other services.
But before let's run it against some another repository so we run the test against another repository this time we have completely opposite results 30% higher cost.
After this one we come up with one single conclusion we should focus on our own benchmark and our own repositories there is too many changing factors models tools repository size context change all the time so we should focus on our own repositories and work on the improving on the uh as it is.
After this one we go even further let's focus on MR and our next question is what prevents our one-shot completion.
For this one we will focus more on the three evals accepting human reviews our tests and also behavior checks that will generate from judges LLM.
The main change here we'll iterate against we will come up with a success and we'll receive one-shot.
So we wrap everything in the skill the output from the skill that we have expecting is context MR so this is the patch that will improve our context over the time.
Now let's come back to our service A.
We took our skill and we run multiple experiments and we train against multiple MRs.
We found multiple cases where we can improve our context we found the conflict context conflicts we found context improvements.
Here is one good example that we found in the agent MD file we had the instruction if you want to put the new contract please put it in the command folder agent was following exactly the same command and developer was raising MR then the reviewer was opening MR and pushing back with the comment oh this should be in the core folder please redo it.
So exact case happens over the three times over the three MRs.
Huge amount of the wasting time only because of the context on the context conflict.
This is exact case that we are looking for and over the time we are target to achieve our one-shots.
Now as a conclusion I want to share the three top key learnings that we found.
First reuse the open source evaluation framework.
We start to build from the scratch our framework then we found great solution is harbor this is the open source project from the terminal bench creators code is for the teams for building this one and our recommendations.
Second focus on your own repository and incremental improvements.
And the last thing a last learning and this is the key idea that I want to leave you from my speech today you should start to use your merge MRs to train your agent.
Thank you.
好的感谢Roman。
