# 用Exa搜索为开源Personal Agent提供实时信息
# Powering open source personal agents with Exa search

讲者 Speaker：Jakub Hojsan
时间 Time：2026-11-05 15:35–15:49（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=738651866

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

呃，下一位发言的是来自 Excel 的雅库布。
呃，下一场是来自Excel的分享，呃，分享者是Jakub。我们掌声欢迎。
大家好，今天我们会介绍如何利用 Excel，为 OneRequest 打造开源个人智能体，帮你在上海找个适合出去玩的地方。
我们会围绕这个请求，依次介绍几个方面：记忆机制、Excel 的网页搜索、浏览器操作，以及开放权重模型。
最后，我们会看看如何为一个陌生地方制定一份可以保存下来的游玩计划。
首先。
首先，Excel 是什么？
Excel 是面向 AI 智能体的搜索层。
我们整合自有的独立网页搜索索引和数据合作伙伴网络，为大语言模型和个人智能体提供灵活多用的 API。
Excel 已收录超过一千亿个网页，而且还在不断增长；我们持续抓取和更新这些网页，为客户提供最新信息。
我们提供这些网页的搜索结果，平均只需 300 毫秒。
稍后，我们会介绍如何为这些网页提供信息量丰富的精选片段。
这些精选片段有助于在将 Excel 与大语言模型配合使用时，降低响应延迟和任务耗时。
如今，Cursor 和 Cognition 等公司在其编程智能体产品中使用我们的网页搜索服务，获取最新的编程文档，
HubSpot 等公司也使用我们的服务，不断补充并更新 CRM 数据。
但今天，我想重点谈谈一个快速增长的垂直领域，与 Grok、Instinct 和 Muse 相关，
个人智能体。
这类系统利用现实世界的信息，帮助你做出个人生活中的决策。
我是 Jakub Hojsa，Exa 的前线部署工程师。
我与需要在产品中集成搜索功能的开发者合作。
我最近去了香港，拍了左边这些照片。
每到一座新城市，我总会用 AI 帮我寻找值得一吃、一拍的地方。
过去一年在 Exa 工作期间，我见证了搜索使用方式的巨大转变。
相信大家都熟悉聊天机器人的交互模式。
你可以向 DeepSeek Chat 提问，然后得到答案。
随后，智能体开发工具包出现了。你可以把任务交给这样的系统，让它代你搜索、浏览网页和编写代码，直到完成任务。
如今，从 OpenAI、Anthropic、Cognition 和 Cursor，到中国的 DeepSeek 和 MiniMax，我们都能在它们的产品中看到这种云端智能体模式。
个人智能体则让这种服务更具连续性。
它能把上一次请求的上下文带到下一次请求中。
比如我的预算、我的偏好，以及我们已经着手制定的计划。
这也为人们期待已久的主动式协助打开了大门。
这样的智能体能接着上次的进度，帮我们处理接下来的事。
基础要素是上下文，
搜索、工具和持久记忆。我们来给它派个任务吧。
在这里。
这个请求。
我想去上海吃点东西。
帮我找一家好吃的餐厅。
让我们看看这个请求如何贯穿整个夜晚。
找一家餐厅，看看店内的照片，考虑朋友的饮食偏好，再把讨论落实成具体计划。
注意看，智能体在这里读取了记忆。
智能体之前就记下了我的预算。
每人300元，两个人一共600元。
我们的目标是，在必要时将这些信息注入会话记忆。
闭源模型已经有了“记忆”这个概念，呃……
比如 ChatGPT 和 Claude 里就有，呃……
比如说。但因为我们用的是开源模型，所以我找到了一个可用的方案。
我出去吃饭时，很看重整体体验。
我想找个氛围好的地方，
一个能让我愉快地待上一晚的地方；环境和食物一样重要。
所以，搜索会从我的记忆中调出这些需求，并把它们整合起来。
嗯，对开发者来说，
记忆之所以有用，是因为它能帮助构建任务。
预算在这里就成了搜索条件之一，而这次晚间出行的目的，则由我的提示词和记忆中值得关注的信息共同决定。
嗯，所以我们有了一个备选方案。
这家店叫 Lost Haven，位于外滩。这张卡片上有具体的分店和地址。
呃，不过接下来我想看的是图片。
呃，我想先看看照片，再做决定。
所以我会发出请求，去找一些截图。
现在，在这个例子里，虽然 Excel 会应请求返回图片，但我发现直接打开浏览器查看更方便。
这样我们就能在浏览器里打开一个网站，查看这家店的照片。
这是这家餐厅的照片集。
而且图片会保留来源链接，也可以直接显示在聊天中。
这样我们就能记得图片是从哪里来的。
现在，我们已经用到了个人背景信息。
我们已经获取了相关证据，也进行了目视核查。
呃，现在我们来看看这次交互背后的开源系统。
首先，我觉得有一点很重要：现在市面上有很多闭源的个人智能体。
呃，比较知名的显然有 Muse、Instinct 和 GrokBot。
但并不是每个人都愿意把自己的所有信息交给这些闭源系统。
所以我觉得有必要分享一下，如何为个人智能体设计一个开源系统架构。
最重要的是，我自己希望有一个系统，能让我查看它记住了什么。
还能看清它为什么调用某个工具、为什么会失败，以及是什么时候失败的。
这样我就能自己改进这个系统，而不必依赖别人的系统。
Instinct 是这个小型演示的设计参考之一。
我觉得可以以它为起点，做一个规模较小、运行过程也能看得清楚的版本。
嗯，接下来，
为了演示，这里是在一个小型演示环境中运行的。不过，我觉得有几个很实用的 API，可以让它接入 iMessage。
比如 Link。另外，我想微信可能也有相应的 API。
所以，这些功能都可以整合到你想用的任何界面中。
嗯，不过我们用 MemZero 来管理记忆。
所以，我们会利用 MemZero 这个开源库来实现记忆功能。
嗯，我们用了 Browser Use 库。
这样就能根据搜索到的相关信息，用浏览器执行操作。
然后，我们还通过 OpenRouter 调用了 Qwen 开放权重模型。
这里的 Exa 专门为网络搜索提供信息密度高的摘要，而每个组件都有明确的职责。
接下来讲讲它是怎么运作的。
首先，记忆模块会提供相关的个人背景信息，然后由 Qwen 根据这些信息进行推理。
所以，只要你认为有必要调用记忆工具，就可以随时调用。
现在，Exa 可以返回附有重点摘要的搜索结果，我待会儿会展示具体效果。
嗯，不过这些结果会返回给模型。
现在，
但搜索结果中的重点摘要并不总是足以回答问题。比如，我之前想找一张截图时，可以根据搜索结果找到那些餐厅，
也可能在包含图片的网页上找到那张截图，但这时我可能需要打开浏览器来查找。
所以我认为，这里的指导原则是先搜索。
你可以先阅读网页的重点摘要，再判断完成任务还需要什么。
嗯，这样每次工具调用都能只针对其中一个具体环节，提高效率。
嗯，对开发者来说，我认为这是一种非常值得围绕它来设计的模式，而且我相信这也是……
从我大量使用个人智能体和 iMessage 的经验来看，大多数闭源系统似乎都是这样设计的。
嗯，不过，是的，
以便……
这就说到 Excel 是如何利用重点摘要的。
所以。
我们发送过去的每一个页面，比如说，
向大语言模型发送页面，都会增加输入 token 的数量。
呃，显然，对于较小的模型来说，这样做效率不高，因为一来可能超出模型的上下文窗口，导致更多幻觉。
嗯，所以，文本越多，输入处理的工作量就越大。
嗯，对于需要快速响应的智能体，每次做下一步决策时，都应该尽量减少检索到的 token 数量。
比如，一家餐厅的网页包含的信息，往往远超你实际需要的。
比如导航栏、老板的故事、一些旧公告，还有订阅邮件简报的入口之类的，嗯，还有……
呃，目录。
呃，但你真正关心的相关内容，可能是餐厅的用餐环境、价格、位置或营业时间。
所以，左边这个请求展示了如何在 Excel 中调用 Highlights。
除了搜索，这可能是最重要的功能。它基本上可以让你在不转换页面内容的情况下，直接提取与查询相关的文本片段。
所以，我们会在搜索结果的基础上理解查询意图。
嗯，这样就不用把整个页面放进模型的上下文里，模型需要处理的文本也少得多。
这样就能为实际对话、图片和工具结果留出更多空间。
嗯，但如果某段内容已经包含足够的信息，我们就可以直接回答。
嗯，如果用户想要照片，就像我之前演示的那样，或者缺少某个重要细节，
我们就可以转而调用其他工具，比如 BrowseUse。
呃，不过，是的。
我刚才演示的那个个人智能助手能帮你找餐厅，但我认为它能做的远不止安排一顿晚餐。
呃，在这些场景下，Excel 提供的不只是收录了 1000 亿个网页的索引，还能在 15 分钟内将新的信息来源纳入索引。
我们收录了美国证券交易委员会的申报文件、财报电话会议的内容，还有 300 多万期播客的完整文字稿。我们也收录了活动信息。最近，随着个人智能助手的大规模兴起，
我们实际上已经将超过 2 亿个兴趣地点纳入索引。
呃，所以如果你想找旧金山的披萨店，就能查到当地全部 100 家披萨店，以及它们的价格、菜单等信息。
呃，其中也收录了很多中国的地点信息。
嗯，
而且我觉得，对于个人智能助手，我的偏好是……
当然很重要。我觉得，把这些地点纳入索引后，就能很方便地找到我真正需要的地方。
比如，我可能会找到 43 家供应蟹黄面的餐厅。
我一直特别想吃蟹黄面，幸好有位同事带我去吃了。
嗯，
但假设我想找一家环境不错、又有蟹黄面的餐厅。
最好还能看看风景之类的。
嗯，不是那种传统的蟹黄面馆。
然后，我可能还希望人均不超过 300 元，我觉得这应该不难。
嗯，但这样就能缩小范围。智能体就是这样查看各个地点的信息，包括菜单，
接着用浏览器进一步查找，确定筛选条件，再逐步缩小范围。
现在，我们回到刚才那个个人智能体的例子。
我们找到了一家店，看了包间，也看了照片，
现在我补充一个智能体之前不知道的信息：和我一起去的朋友更喜欢马里布风味的菜。
他们不喜欢吃辣椒。
呃，这就是我们今晚一起吃饭的背景情况。
系统应该记住这个偏好属于谁、会影响哪些计划，并把这些信息存入记忆。
嗯，不过智能体还找到了一些菜，我们可以向服务员打听一下。
它还给了我们一个很实用的问题：这些菜能不放辣椒吗？
嗯，这里还有一个有意思的记忆设计细节。
我想，个人智能体里的信息，并不全都是关于我本人的。
你得有这么一个概念：
呃，你生活中还有其他不同的人，对吧？
所以，这个人可能不喜欢吃辣椒，但我很喜欢。如果我要和……一起出去，
呃，和这个人一起出去时，智能体就得把他的偏好单独记下来。
不过，我觉得这个结果非常有用。
嗯，这样一来，我们到那儿就知道该问什么了，而且原先的预算和餐厅信息也还保留在上下文中。
然后我们可能还会加点别的安排，比如我第一次来上海，想去外滩走走。
然后它就会实际核查一下。
然后，啊，不好意思，还有一点。
不过，晚饭后去外滩走走是不是挺不错的？
可惜，我记得昨天得到的回答是，嗯，是的。
但在那之前，答案是否定的，因为当时在下雨。
嗯，其实这里的 Excel 还会索引世界各地的天气信息，然后根据我当时做这个演示的时间来判断……
当时会下雨，所以出去走走其实不是个好主意。
所以，嗯，还是去做点别的吧。
不过，是的。
每轮对话都为同一个晚上的安排补充了信息，所以接下来我们想把这些内容保存下来。
这样，餐厅、预算、照片和饮食偏好就都保存下来了，之后我们还能再查看。
不过，记忆功能会在不同请求之间保留所有个人背景信息，制定并保存计划、做出决定也都是在这里完成的。
到目前为止一直是我在提问。不过，我觉得开头提到的一个重要问题是：如果我正在做别的事，这时收到了一条有用的信息，该怎么办？
比如这里，智能体记得我喜欢爵士乐，后来我收到一封来自上海林肯爵士乐中心的邮件，说有两个座位空出来了。
嗯，单凭这封邮件还不足以打断我。不然的话，我直接把所有邮件通知都打开就好了。
嗯，所以我想核对一下记忆中保存的所有相关条件。比如，那天晚上我有空吗？
它会去查看我的日历。
票价在我的预算范围内吗？
嗯，我会不会因此花得比自己愿意花的还多？
还有，因为我想和朋友一起去，所以得确认有没有两个座位。
嗯，只有满足这些条件，它才会通知我吗？
嗯，
否则它就会保持安静。
那么，这是怎么做到的呢？
你可以借助 Excel，再配合一套智能的浏览器使用升级策略，来监控这类事件。
呃，我们有一款叫 Excel Monitors 的产品，不过也可以直接用常规搜索，再通过浏览器定期查看网页。
嗯，我觉得闭源服务商也是这么做的。
嗯，不过，这基本上就是主动监测的部分。
它能记住我的意图，并在收到新事件时判断是否需要，呃，
值得我关注。呃，不过，我还是可以选择预订座位。
不过，这一切都始于一个简单的请求：帮我在上海找个能逛逛的地方。
嗯，不过我相信，只要懂一点工程技术，任何人都能自己搭建我刚才演示的这套流程。
呃，利用 Link，以及我刚才展示的那些 Excel 标准库。
我觉得我们每个人都可以从生活中一项需要定期处理的任务入手，让个人智能体来帮忙。相信这样能让大家的生活轻松不少。
嗯，你可以决定智能体该记住什么、需要查找什么，以及聊天结束后哪些信息应该保留下来。我是来自 Excel 的 Jacob。谢谢大家。
嗯，谢谢来自 Ex… 的 Jacob。
Excel。
Uh, 谢谢，呃，Jacob的分享。

## English

呃， the next speaker is Jakub from Excel.
Next up is a presentation from Excel. Please give Jakub a warm welcome.
Hello everyone, today we're going to be walking through how Excel can power open-source personal agents around OneRequest, finding somewhere to go hang out in Shanghai.
We'll follow the request through a few things, the concept of memory, Excel's web search, browser use, open weight models,
and then how you can end up with a plan in a new place that you can keep.
First.
Of all, what is Excel?
Excel is a search layer for AI agents.
We bring together our independent web search index and network of data partnerships to power a versatile API for LLMs and personal agents.
Excel is indexed over 100 billion web pages and growing, constantly crawling and updating them for our customers.
We serve said web pages, and as little as 300 milliseconds on average.
Later, we'll talk about how we serve token-rich highlights for those pages,
which are important for keeping and then task time low, using Excel alongside LLMs.
Today, companies like Cursor and Cognition use us for web search within their coding agent products to serve up-to-date coding documentation,
and companies like HubSpot use us to keep CRM data enriched and up-to-date.
But today, I want to focus on a rapidly growing vertical alongside Grok Instinct and Muse,
personal agents.
Systems that use information about the world to help with decisions in your own life.
And I'm Jakub Hojsa, a forward deployed engineer at Excel.
I work with developers that need search in their products.
I was recently in Hong Kong, and I took some photos on the left side.
When I land in a new city, I always find myself using AI to help me discover new places to eat and take photos.
The last year I've spent at Excel, I've seen a seismic shift. In how search is used.
I'm sure we all know about the chatbot paradigm.
You can ask DeepSeek Chat a question, and you get an answer.
Then came agent SDKs that let you delegate a task to a system that can search, browse, and write code on your behalf to complete a task.
We now see this cloud agent model in products from OpenAI, Anthropic, Cognition, and Cursor, as well as DeepSeek and MiniMax here in China.
A personal agent adds continuity.
It can carry context from OneRequest into Next.
My budget, my preferences, and the plan we already started.
It also opens the doors of the famed idea of proactive assistance.
An agent that can pick up where we left off and help with what comes next.
The building blocks are context,
search, tools, and persistence. Let's give one something to do.
Here.
The request.
I want to go eat in Shanghai.
Help me find a good place to eat.
Let's take that request through the whole evening.
Find a place to take a look at the photos inside, account for a friend's food preferences, and turn the conversation into a plan.
Watch the agent read the memory here.
The agent already had my budget saved.
300 yuan per person, so 600 yuan for two.
The goal for this would be for this to be injected into the session memory when deemed necessary.
Closed-source models already have this concept of memory, uh,
in ChatGPT and, uh, Claude,
for example, but since we're building with an open-source model, I found one to use.
When I go out, I care about the whole experience.
I want somewhere where I have a good atmosphere,
somewhere where I maybe enjoy spending an evening, and then the room matters just as much as the food.
So a search brings those kind of requirements that we have together from my memory.
Um, for developers,
memory becomes useful because it helps construct a task.
The budget just becomes part of the search here, and then the purpose of the evening is shaped with what deserves attention within the memory and my prompt.
Um, so we have a candidate.
It's this place called Lost Haven on the Bund, and we have a specific branch and an address here on this card.
Uh, but then the next thing I want is visual.
Uh, I want to go be able to see the photos and make a decision from there.
So I'll make a request to go find screenshots.
Now, in this instance, while Excel does return images with a request, uh, I find it useful to pull up a browser use.
So we are able to pull up a browser of a website that has photos of the venue here.
Here's the restaurant's photo gallery.
And the image stays connected to the source and can come into the chat,
so we can remember where it comes from.
Now, we've used personal context.
We've retrieved the evidence and a visual check.
Uh, so now we can take a look at the open-source system, uh, behind this interaction.
So first of all, I think, uh, something important to note is that there's a lot of these closed-source personal agents that are out here.
Uh, we have obviously Muse, Instinct, and GrokBot.
Uh, but not everyone's super comfortable with sending all their information to these closed-source systems.
Uh, so I thought it was important to maybe share, like, how it architects, uh, like an open-source system, uh, for a personal agent.
Um, more than anything, I think myself I would love a system that could be inspected for what it remembers.
Uh, and be able to see why a tool was called, why it fails, uh, and when it failed.
Uh, and that would help me improve the system instead of relying on someone else's, um, now.
Instinct was one of the design references for this little demo.
Um, and I think it's a really good starting point to create a small inspectable version of what we have there.
Um, now,
for the sake of this demo, it's pulling up in, in this small little demo environment, but I think that there's several useful APIs that allow you to connect to iMessage,
such as Link, um, and then I believe there might also be an API for WeChat, for example.
So all of these concepts can be pulled into, like, whatever interface you'd like.
Um, but yeah, we have, uh, MemZero for the memory.
So we're leveraging that as, like, an open-source library to do that.
Uh, we have the browser use library,
which allows us to do, uh, browser use over whatever context we pull from search.
And then we have, uh, Quen OpenAway model, uh, accessed through OpenRouter.
Now, Excel specifically supplying web search with, uh, token-dense highlights, uh, but every component here will have a clear job.
And then here's how it works.
So you would first have the memory supplying the relevant personal context, um, and then you would have Quen conducting the reasoning over this.
So whenever you deem necessary to call a memory tool call, you're able to do that.
Now, Excel is able to bring back search results with highlights, and I'll show you what that looks like in a second.
Um, but these results return to the model.
Now,
not all the time will a highlight be sufficient, uh, for you to answer a question, uh, for example, when I was looking for a screenshot, I can go find the restaurants from the search results,
and I might be able to go find that on the page that contains an image, but then I might want to be able to pull up the browser to go do that.
So I think the guiding principle here is search first.
You're able to read the highlights of the page, and then identify what the task still needs.
Uh, and this, this keeps every single tool call very focused on, uh, one specific part of this, uh, for efficiency.
Um, for developers, I think these are, this is very useful paradigm to design around, and I believe this is how, like,
most of the closed-source systems seem to be designed given my, like, heavy use of personal agents and iMessage.
Um, but yeah,
so that.
Us to how Excel leverages highlights.
So.
Every single page we send to, like,
an LLM adds input tokens,
uh, and obviously for smaller models this is just not efficient, uh, because at one you might overflow the, the context of the model and then you will have more hallucinations.
Uh, so yeah, more text takes more input processing.
Um, for a fast agent you should be retrieving the minimum amount of tokens possible for the next decision.
So a restaurant page, for example, will contain a lot more information than you need.
You know, like navigation, the owner's story, maybe some old announcements and a newsletter signup, um, and like,
uh, table of contents.
Uh, but the relevant passages that you actually care about, uh, might describe, like, the dining room or the price or the location or the hours.
So on the request on the left is how you call highlights within Excel.
It's probably the most important feature besides search, um, but this basically allows you to, with no transformation of the page, pull extractively the relevant tokens for the query.
So we're doing query interpretation over the search.
Um, and this keeps the whole page out of the model context, and there's way less text to process for the model.
Which allows way more room for the actual conversation, images, and tool results.
Um, but if a passage does contain enough information, we can just respond.
Um, if the user wants a photo, like, I presented before, or an important detail is absent,
we can go escalate to a different tool like BrowseUse.
Uh, but yeah,
Now, that same personal agent that I showed you where you're able to go locate a restaurant, I think it's so much more than dinner.
Uh, what Excel kind of provides in these instances is not just the 100 billion, uh, web page index, uh, but we also index new sources within 15 minutes.
We have SEC filings for finance and earnings calls and, uh, we have over 3 million podcasts, full transcripts of podcasts, uh, we also have events, and recently due to this large boom of personal agents,
we've actually indexed over 200 million, uh, points of interest.
Uh, so if you want to go find, uh, pizzas in San Francisco, you can go find all 100 pizza places in San Francisco and their prices and their menus. Uh, and all of this.
Uh, and there's actually a lot of Chinese locations as well.
Um,
And I think that my preferences when it comes to, like, a personal agent,
uh, definitely matters, and I think that having these places within the indexed, uh, it's very easy to go locate exactly what I need.
In this instance, um, I might find 43 restaurants that serve, uh, crab roe noodles.
I was really looking forward to eating crab roe noodles, and thankfully one of my colleagues took me out, uh, to go eat those.
Um,
but let's say I want a place with crab roe noodles that has a nice atmosphere.
Maybe it has a view or something.
Um, not your traditional, like, crab roe noodle place.
And then from there, maybe I want it less than 300 yuan, which per head, which should be pretty easy to do, I think.
Um, but you'd be able to narrow this down, and this is how, like, an agent would be looking at all of the different place entities, they'd be looking at the menus,
escalating to browser use, determining the criteria, and then narrowing it down.
Now, we'll go return back to the, this personal agent example.
We found a place, and we looked at the room, we saw the image,
now I add something the agent didn't know, the friend I'm going with prefers Malibu food.
They do not like the spicy chilies.
Uh, so this is context for evening together.
The system should keep track of who the preference belongs to and which planet affects, so we'll load that back into memory.
Um, but the agent also found dishes we can ask the, uh, waiter about.
It also gives us a useful question, can these be made without chilies?
Uh, and here's an interesting memory design detail.
I guess not everything within a personal agent will be assigned to me itself,
you have to kind of have this concept of,
uh, different people in your life, right?
So this, this specific person might not like chilies, but I love chilies, so if I'm going to hang out with,
uh, this one person will want to keep the object stored separately.
But yeah, I think this is a very useful outcome.
Uh, we know what we're able to ask when we get there, and we still have the original budget and restaurant in the context.
And then maybe we'll add something afterwards, like, maybe I want to go for a walk around the Bund because it's my first time in Shanghai.
So then it's going to actually check.
And then ah, sorry. One more.
But yeah, would it be nice to walk around the Bund after dinner time?
And unfortunately, I believe the answer yesterday was, um, yes,
but then before that it was no because it was raining.
Um, so what you're able to do actually here is that Excel also indexes the weather across all different places around the world, and then it determined when I actually made this demo, uh,
that it was going to rain and it was actually going to be a bad idea to go, uh, go walk around.
So, um, go ahead and do something else.
But yeah,
each turn added context to the same evening, so then we want to go save that.
And then we get the restaurant, the budget, the photo saved, and the food preferences all saved, uh, so then we're able to kind of return to it later.
But yeah, the memory carries all the personal context between the requests, and then the saved plan and the decisions are kind of made here as well.
So far I've been asking the questions, uh, but I think one important concept that I touched upon at the start was what happens when something useful arrives to me when I'm doing something else.
So in this instance, the agent remembered that I like jazz, and then I got an email from Jazz at the Lincoln Center Shanghai where two seats have opened up.
Um, the email alone is not, like, a reason to interrupt me if I wanted everything to interrupt me, I'd just, like, have all my email notifications on.
Um, so I wanted to check all my conditions for memory. So, am I free during that evening?
It'll go check my calendar.
Is it within my ticket budget?
Um, so do, do I want to spend more money than I'm willing?
And then are there two seats available because I want to go with my friend?
Um, only when these conditions match does would it notify me?
Um,
otherwise it would just stay quiet.
So how is this possible?
You'd be able to monitor these, monitor for these sort of events leveraging Excel as well as a, like, a clever browser use escalation policy.
Uh, we have a, we have a product called Excel Monitors, but we also can just leverage our normal search and then, um, take a look at the web page every so often with browser use.
Um, and it, that's how I believe the closed source, um, providers are also doing it.
Um, but yeah, that's kind of the proactive part.
I was able to remember the intent and an incoming event, and then a decision whether or not it, uh,
deserves my attention. Uh, but yeah, I could still choose to reserve my seats.
But yeah, this all started with one request, go find me somewhere to hang out in Shanghai.
Um, but anyone with a little engineering, I believe, can, uh, build the flow I've shown on their own.
Uh, leveraging Link as well as just all those standard libraries that I've shown, uh, with Excel.
I think we should all start with one recurring task in our lives, uh, I believe it would make our lives a lot easier for all using personal agents.
Um, you can decide what the agent wants to remember, what it needs to look up, and what should still exist when the chat ends. I'm Jacob from Excel. Thank you.
Um, thank you, Jacob, from Ex
cel.
Uh, thank you, Jacob, for your presentation.

## 原文 Original

呃， the next speaker is Jakub from Excel.
呃，下一场是来自Excel的分享，呃，分享者是Jakub。我们掌声欢迎。
Hello everyone, today we're going to be walking through how Excel can power open-source personal agents around OneRequest, finding somewhere to go hang out in Shanghai.
We'll follow the request through a few things, the concept of memory, Excel's web search, browser use, open weight models,
and then how you can end up with a plan in a new place that you can keep.
First.
Of all, what is Excel?
Excel is a search layer for AI agents.
We bring together our independent web search index and network of data partnerships to power a versatile API for LLMs and personal agents.
Excel is indexed over 100 billion web pages and growing, constantly crawling and updating them for our customers.
We serve said web pages, and as little as 300 milliseconds on average.
Later, we'll talk about how we serve token-rich highlights for those pages,
which are important for keeping and then task time low, using Excel alongside LLMs.
Today, companies like Cursor and Cognition use us for web search within their coding agent products to serve up-to-date coding documentation,
and companies like HubSpot use us to keep CRM data enriched and up-to-date.
But today, I want to focus on a rapidly growing vertical alongside Grok Instinct and Muse,
personal agents.
Systems that use information about the world to help with decisions in your own life.
And I'm Jakub Hojsa, a forward deployed engineer at Excel.
I work with developers that need search in their products.
I was recently in Hong Kong, and I took some photos on the left side.
When I land in a new city, I always find myself using AI to help me discover new places to eat and take photos.
The last year I've spent at Excel, I've seen a seismic shift. In how search is used.
I'm sure we all know about the chatbot paradigm.
You can ask DeepSeek Chat a question, and you get an answer.
Then came agent SDKs that let you delegate a task to a system that can search, browse, and write code on your behalf to complete a task.
We now see this cloud agent model in products from OpenAI, Anthropic, Cognition, and Cursor, as well as DeepSeek and MiniMax here in China.
A personal agent adds continuity.
It can carry context from OneRequest into Next.
My budget, my preferences, and the plan we already started.
It also opens the doors of the famed idea of proactive assistance.
An agent that can pick up where we left off and help with what comes next.
The building blocks are context,
search, tools, and persistence. Let's give one something to do.
Here.
The request.
I want to go eat in Shanghai.
Help me find a good place to eat.
Let's take that request through the whole evening.
Find a place to take a look at the photos inside, account for a friend's food preferences, and turn the conversation into a plan.
Watch the agent read the memory here.
The agent already had my budget saved.
300 yuan per person, so 600 yuan for two.
The goal for this would be for this to be injected into the session memory when deemed necessary.
Closed-source models already have this concept of memory, uh,
in ChatGPT and, uh, Claude,
for example, but since we're building with an open-source model, I found one to use.
When I go out, I care about the whole experience.
I want somewhere where I have a good atmosphere,
somewhere where I maybe enjoy spending an evening, and then the room matters just as much as the food.
So a search brings those kind of requirements that we have together from my memory.
Um, for developers,
memory becomes useful because it helps construct a task.
The budget just becomes part of the search here, and then the purpose of the evening is shaped with what deserves attention within the memory and my prompt.
Um, so we have a candidate.
It's this place called Lost Haven on the Bund, and we have a specific branch and an address here on this card.
Uh, but then the next thing I want is visual.
Uh, I want to go be able to see the photos and make a decision from there.
So I'll make a request to go find screenshots.
Now, in this instance, while Excel does return images with a request, uh, I find it useful to pull up a browser use.
So we are able to pull up a browser of a website that has photos of the venue here.
Here's the restaurant's photo gallery.
And the image stays connected to the source and can come into the chat,
so we can remember where it comes from.
Now, we've used personal context.
We've retrieved the evidence and a visual check.
Uh, so now we can take a look at the open-source system, uh, behind this interaction.
So first of all, I think, uh, something important to note is that there's a lot of these closed-source personal agents that are out here.
Uh, we have obviously Muse, Instinct, and GrokBot.
Uh, but not everyone's super comfortable with sending all their information to these closed-source systems.
Uh, so I thought it was important to maybe share, like, how it architects, uh, like an open-source system, uh, for a personal agent.
Um, more than anything, I think myself I would love a system that could be inspected for what it remembers.
Uh, and be able to see why a tool was called, why it fails, uh, and when it failed.
Uh, and that would help me improve the system instead of relying on someone else's, um, now.
Instinct was one of the design references for this little demo.
Um, and I think it's a really good starting point to create a small inspectable version of what we have there.
Um, now,
for the sake of this demo, it's pulling up in, in this small little demo environment, but I think that there's several useful APIs that allow you to connect to iMessage,
such as Link, um, and then I believe there might also be an API for WeChat, for example.
So all of these concepts can be pulled into, like, whatever interface you'd like.
Um, but yeah, we have, uh, MemZero for the memory.
So we're leveraging that as, like, an open-source library to do that.
Uh, we have the browser use library,
which allows us to do, uh, browser use over whatever context we pull from search.
And then we have, uh, Quen OpenAway model, uh, accessed through OpenRouter.
Now, Excel specifically supplying web search with, uh, token-dense highlights, uh, but every component here will have a clear job.
And then here's how it works.
So you would first have the memory supplying the relevant personal context, um, and then you would have Quen conducting the reasoning over this.
So whenever you deem necessary to call a memory tool call, you're able to do that.
Now, Excel is able to bring back search results with highlights, and I'll show you what that looks like in a second.
Um, but these results return to the model.
Now,
not all the time will a highlight be sufficient, uh, for you to answer a question, uh, for example, when I was looking for a screenshot, I can go find the restaurants from the search results,
and I might be able to go find that on the page that contains an image, but then I might want to be able to pull up the browser to go do that.
So I think the guiding principle here is search first.
You're able to read the highlights of the page, and then identify what the task still needs.
Uh, and this, this keeps every single tool call very focused on, uh, one specific part of this, uh, for efficiency.
Um, for developers, I think these are, this is very useful paradigm to design around, and I believe this is how, like,
most of the closed-source systems seem to be designed given my, like, heavy use of personal agents and iMessage.
Um, but yeah,
so that.
Us to how Excel leverages highlights.
So.
Every single page we send to, like,
an LLM adds input tokens,
uh, and obviously for smaller models this is just not efficient, uh, because at one you might overflow the, the context of the model and then you will have more hallucinations.
Uh, so yeah, more text takes more input processing.
Um, for a fast agent you should be retrieving the minimum amount of tokens possible for the next decision.
So a restaurant page, for example, will contain a lot more information than you need.
You know, like navigation, the owner's story, maybe some old announcements and a newsletter signup, um, and like,
uh, table of contents.
Uh, but the relevant passages that you actually care about, uh, might describe, like, the dining room or the price or the location or the hours.
So on the request on the left is how you call highlights within Excel.
It's probably the most important feature besides search, um, but this basically allows you to, with no transformation of the page, pull extractively the relevant tokens for the query.
So we're doing query interpretation over the search.
Um, and this keeps the whole page out of the model context, and there's way less text to process for the model.
Which allows way more room for the actual conversation, images, and tool results.
Um, but if a passage does contain enough information, we can just respond.
Um, if the user wants a photo, like, I presented before, or an important detail is absent,
we can go escalate to a different tool like BrowseUse.
Uh, but yeah,
Now, that same personal agent that I showed you where you're able to go locate a restaurant, I think it's so much more than dinner.
Uh, what Excel kind of provides in these instances is not just the 100 billion, uh, web page index, uh, but we also index new sources within 15 minutes.
We have SEC filings for finance and earnings calls and, uh, we have over 3 million podcasts, full transcripts of podcasts, uh, we also have events, and recently due to this large boom of personal agents,
we've actually indexed over 200 million, uh, points of interest.
Uh, so if you want to go find, uh, pizzas in San Francisco, you can go find all 100 pizza places in San Francisco and their prices and their menus. Uh, and all of this.
Uh, and there's actually a lot of Chinese locations as well.
Um,
And I think that my preferences when it comes to, like, a personal agent,
uh, definitely matters, and I think that having these places within the indexed, uh, it's very easy to go locate exactly what I need.
In this instance, um, I might find 43 restaurants that serve, uh, crab roe noodles.
I was really looking forward to eating crab roe noodles, and thankfully one of my colleagues took me out, uh, to go eat those.
Um,
but let's say I want a place with crab roe noodles that has a nice atmosphere.
Maybe it has a view or something.
Um, not your traditional, like, crab roe noodle place.
And then from there, maybe I want it less than 300 yuan, which per head, which should be pretty easy to do, I think.
Um, but you'd be able to narrow this down, and this is how, like, an agent would be looking at all of the different place entities, they'd be looking at the menus,
escalating to browser use, determining the criteria, and then narrowing it down.
Now, we'll go return back to the, this personal agent example.
We found a place, and we looked at the room, we saw the image,
now I add something the agent didn't know, the friend I'm going with prefers Malibu food.
They do not like the spicy chilies.
Uh, so this is context for evening together.
The system should keep track of who the preference belongs to and which planet affects, so we'll load that back into memory.
Um, but the agent also found dishes we can ask the, uh, waiter about.
It also gives us a useful question, can these be made without chilies?
Uh, and here's an interesting memory design detail.
I guess not everything within a personal agent will be assigned to me itself,
you have to kind of have this concept of,
uh, different people in your life, right?
So this, this specific person might not like chilies, but I love chilies, so if I'm going to hang out with,
uh, this one person will want to keep the object stored separately.
But yeah, I think this is a very useful outcome.
Uh, we know what we're able to ask when we get there, and we still have the original budget and restaurant in the context.
And then maybe we'll add something afterwards, like, maybe I want to go for a walk around the Bund because it's my first time in Shanghai.
So then it's going to actually check.
And then ah, sorry. One more.
But yeah, would it be nice to walk around the Bund after dinner time?
And unfortunately, I believe the answer yesterday was, um, yes,
but then before that it was no because it was raining.
Um, so what you're able to do actually here is that Excel also indexes the weather across all different places around the world, and then it determined when I actually made this demo, uh,
that it was going to rain and it was actually going to be a bad idea to go, uh, go walk around.
So, um, go ahead and do something else.
But yeah,
each turn added context to the same evening, so then we want to go save that.
And then we get the restaurant, the budget, the photo saved, and the food preferences all saved, uh, so then we're able to kind of return to it later.
But yeah, the memory carries all the personal context between the requests, and then the saved plan and the decisions are kind of made here as well.
So far I've been asking the questions, uh, but I think one important concept that I touched upon at the start was what happens when something useful arrives to me when I'm doing something else.
So in this instance, the agent remembered that I like jazz, and then I got an email from Jazz at the Lincoln Center Shanghai where two seats have opened up.
Um, the email alone is not, like, a reason to interrupt me if I wanted everything to interrupt me, I'd just, like, have all my email notifications on.
Um, so I wanted to check all my conditions for memory. So, am I free during that evening?
It'll go check my calendar.
Is it within my ticket budget?
Um, so do, do I want to spend more money than I'm willing?
And then are there two seats available because I want to go with my friend?
Um, only when these conditions match does would it notify me?
Um,
otherwise it would just stay quiet.
So how is this possible?
You'd be able to monitor these, monitor for these sort of events leveraging Excel as well as a, like, a clever browser use escalation policy.
Uh, we have a, we have a product called Excel Monitors, but we also can just leverage our normal search and then, um, take a look at the web page every so often with browser use.
Um, and it, that's how I believe the closed source, um, providers are also doing it.
Um, but yeah, that's kind of the proactive part.
I was able to remember the intent and an incoming event, and then a decision whether or not it, uh,
deserves my attention. Uh, but yeah, I could still choose to reserve my seats.
But yeah, this all started with one request, go find me somewhere to hang out in Shanghai.
Um, but anyone with a little engineering, I believe, can, uh, build the flow I've shown on their own.
Uh, leveraging Link as well as just all those standard libraries that I've shown, uh, with Excel.
I think we should all start with one recurring task in our lives, uh, I believe it would make our lives a lot easier for all using personal agents.
Um, you can decide what the agent wants to remember, what it needs to look up, and what should still exist when the chat ends. I'm Jacob from Excel. Thank you.
Um, thank you, Jacob, from Ex
cel.
Uh, 谢谢，呃，Jacob的分享。
