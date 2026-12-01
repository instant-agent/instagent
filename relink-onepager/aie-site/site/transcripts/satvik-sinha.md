# 3,000场真实会话：流式语音转写的经验与教训
# The Good, the Bad and the Ugly: What 3,000 live sessions taught us about streaming speech-to-text

讲者 Speaker：Satvik Sinha
时间 Time：2026-11-06 11:38–11:48（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

好，接下来有请新加坡国立大学人工智能中心的 Satvik，为我们带来题为《好、坏与丑》的演讲。
因为你在发现了这一幕。
嗯，
你只分成2026。
好的。
大家一定在想，这段音频讲的是什么？
为什么我一开场就播放了这段音频？
这是一位用户，正在通过和我们的语音智能体对话来练习说中文。
那么，如果你的母语是中文，你听到她说“上海”这个词了吗？
我想没有，对吧？
因为她根本没说。而且我保证，我不是故意在这里加上“上海”的。
看来，语音转文字模型早就知道我会来上海做这场演讲。
呃，大家好。
我是萨特维克，开发语音智能体已经两年多了。
我开发的智能体已经部署到了生产环境，
已经完成了数千次真实用户会话，
根据我的经验，语音转文字是语音智能体中非常重要的一环。
语音转文字模型已经问世多年，大家觉得它是比较简单的部分。
但实际情况是这样的。
这才是演讲者在这段音频中实际说的话，但我们的语音转文字模型却转录出了完全不同的内容。
不过，我们先来看看这里到底出了什么问题。
短短两句话里，我们的语音转文字模型就犯了好几种不同的错误。
它混入了外文字符，还把字写错了，
然后，它漏掉了没听清的词。
现在，看过之后。
这些错误，
我想看看这类错误在我们的应用中出现得有多频繁。于是我们展开了调查，结果发现了这些情况。
我们的练习中，近四分之一的场次都出现了没人说过的文字。
这个比例相当高，而且直接影响了我们语音助手的回复质量。
所以，在看这些错误如何影响我们的语音助手之前，我们得先了解语音助手是怎么工作的。
那么，来认识一下老史吧。
他是我们应用里的老师，也是我们的语音助手。
她会倾听用户说话，
她会思考该如何回应，然后把回答说给用户听。
这次演讲，我们只关注“听”这个环节。
那么，用户开始说话时，会发生什么呢？
音频。
音频会先经过语音活动检测器，它根据用户说话时的停顿，把音频切分成多个片段。
这些音频片段随后会传给语音转文字模型，由它将音频转写成文本，再传给智能体流程中的后续环节。
现在请想一想：如果转写文本里出现了根本没人说过的内容，该怪哪个环节呢？
应该是语音转文字模型，对吧？
又该如何修正转写文本中的错误呢？
选择错误率最低的模型。我们当时就是这么做的。
于是我们查看了各项基准测试，找出错误率最低的模型。
但是。
结果我们看到了这样的情况。
这些模型的错误率都很低，在 2% 到 7% 之间。
但当我们用自己的音频数据集测试同样的模型时，发现它们的错误率比基准测试显示的高出 4 到 20 倍。
那么，为什么会出现这样的差距呢？
补充说明一下，这里的数据来自 FLEURS 基准测试，它是评估语音转文字模型的标准之一。
这里有两个关键的区别。
首先，FLEURS 使用的是母语者朗读预先准备好的句子的录音。
而我们这里的说话者并非母语者，他们是一边思考一边说话。
其次。
FLEURS 会一次性将整段音频输入模型。
而我们这里，音频会经过刚才展示的处理流程：先由语音活动检测模块（VAD）切分成片段，再送入语音转文字模型。
那么，究竟是哪个因素造成了这里的差异？
是说话者的原因，还是我们向模型输入音频的方式造成的？
为了回答这个问题，我们又做了几项测试。
于是，我们保持说话者和模型不变，这次也将整段音频一次性输入模型。大家猜猜结果如何？
结果与基准测试的结论一致。
所有这些模型的准确率都大幅提升，而且输出中再也没有出现外文文字。
因此我们得出结论：我们的说话者并没有问题。
我们还做了另一项测试。
于是，我们重新拿出今天第一张幻灯片里播放的那段音频，让它经过我们的实时处理流程，由语音活动检测器（VAD）将其切分成片段。
现在，
从音频波形中可以看到，
由于说话者不太流利，停顿也很多，VAD 就把音频切成了很短的片段。
那么，把这些很短的片段输入不同的语音转文字模型，会发生什么呢？
转写结果会出现各种不同的语言。
不过，我们还是挑其中一个片段，具体看一看。
比如说话者说“Ho”的那一段，希望我发音没错。
现在想象一下，如果我只给你播放这段音频，不告诉你说话者说的是什么语言，也不提供谈话内容的任何背景信息。
你能判断说话者说的是什么吗？
其实，语音转文字模型识别出的这些不同语言的词，听起来都和说话者在这一片段中说的内容非常相似。
所以，这真的是语音转文字模型的错吗？
看来，关键在于语言，以及音频片段的长度——也就是我们提供给模型的上下文信息量。
是影响模型的两个关键因素。
但这里有一个值得思考的问题：为什么这两个因素会产生影响？
理论是这么说的。
语音转文字模型由两部分组成：负责处理输入音频的编码器，以及解码器。
解码器是一个语言模型，会逐个词元地转写文本；它转写的第一个词元是语言标识。
所以，对于很短的音频片段，如果一开始判断错了语言，后续所有词元就都会按错误的语言来预测。
其次，解码器预测的每个词元，都取决于它此前预测出的词元，以及它能够获取的音频片段。
所以，如果给解码器输入更长的音频片段，它就能利用更多词元，获得更丰富的上下文，从而更准确地转写这段音频。
因此，理论告诉我们，这两个设置会直接影响这些模型的准确率。
不过，接下来我们还是实际看看它们的效果吧。
我们改变了一段音频中各个片段的长度，看看这会如何影响模型的准确率。
我们调整了音频片段的长度，从实时处理的小片段，一直到一次输入整段录音。
结果是这样的。
准确率从实时处理小片段时的 62%，跃升至一次处理整段录音时的 82%。
这可是整整提高了 20 个百分点。
但我们不能等整段录音结束后才开始转写，对吧？
因为那样一来，我们的对话就无法实时进行了。
那么，还有什么办法能提高准确率呢？
接下来就要谈到语言方面了。
只要告诉模型要转写的是哪种语言，就能弥补那 20 个百分点差距中的 11 个百分点。
但剩下的 9 个百分点差距又是怎么回事呢？
剩下的差距，就在于上下文。
而且我们不需要把全部上下文都输入模型。
如果看图中的阴影区域，也就是音频片段长度在 2 到 8 秒之间的部分，你会发现语音转文字模型的准确率仍在快速提升。
但我们怎样才能落在这个阴影区间内，进一步提高准确率呢？
还记得前面提到的语音准确率检测器吗？
如果把它调整成等到较长的停顿再切分音频，而不是一遇到短暂停顿就切分，
就能得到更长的音频片段，为模型提供更多上下文，从而提高语音转写的准确率。
仔细想想，我们人类也是这样理解语音的。
在嘈杂的房间里，如果你没听清某个词，就会根据听到的句子其余部分把它补出来。
语音转文字模型也是这样工作的。
所以，如果把这次分享归纳成两条最重要的建议，第一条就是：用你自己用户的音频来测试模型，
告诉模型应该用哪种语言转写，并让它听到更长的音频。
这就是我们在 Kosher 开发产品并持续迭代的方式。如果你觉得这次分享有意思，欢迎访问 kosher.ai 了解我们。
谢谢。
非常感谢。

## English

Okay, now let's welcome Satvik from the AI Center of National University of Singapore to give us a speech about the good, the bad, and the ugly.
Because you discovered what was happening.
Um.
You only divided it into 2026.
All right.
You all must be wondering, what is this audio clip about?
And why is it the first thing that I played in my talk?
So this is one of our users who's trying to practice speak Chinese by talking to our voice agent.
Now, if you're a native Chinese speaker, did you hear her say the word Shanghai?
I believe no, right?
Because she didn't. And I promise I didn't purposefully add in Shanghai here.
Apparently, the STT model knew I would be in Shanghai for this talk.
Uh, hello, everyone.
I'm Satvik, and I've been building voice agents for more than two years now.
My agents deploy to production,
have run thousands of real sessions,
and from my experience, I can say that speech-to-text is a very important component of voice agents.
Speech-to-text models have been around for years, and people think they're the salt part.
But here's what we see.
This is what the speaker was actually saying in this audio. But our speech-to-text model transcribes something entirely else.
But let's go ahead and take a look at what went wrong here.
So in just two sentences, our speech-to-text model came up with different kinds of errors.
It added in foreign script, it wrote the wrong characters,
and then it dropped the words that it couldn't catch.
Now, after looking.
At these errors,
I wanted to see what is the frequency of such errors within our app. So we began to investigate, and this is what we found out.
Almost one in four of our practice sessions contained text that no one said.
This is a big number, and it directly impacts the quality of our voice agent's replies.
So before we see how does it impact our voice agent, we need to take a look at how a voice agent works first.
So meet Lao Shi,
who's our teacher and our voice agent within our app.
She listens to our users,
she thinks about how to respond back, and then she speaks out the response back to the user.
In this talk, we'll just be focusing on the listening part.
So what happens when a user starts speaking?
The audio.
Is first passed on to a voice activity detector, which chunks the audio into segments based on the pauses the user is taking.
The audio segments are then passed on to the STT model, which transcribes the audio into text and passes it further down the agent pipeline.
Now, a question to think about is, if your transcript contains text that no one said, which one of these components should you blame?
It should be the STT model, right?
And how do you fix the errors in your transcript?
You pick a model which shows the lowest error rate. And this is what we did.
So we went ahead to take a look at the benchmarks and find the model which shows the lowest error rate.
But.
This is what we saw.
All these models showed very low error rates, ranging from 2 to 7%.
But when we ran these same models on our own audio datasets, we saw that they showed error rates that were 4 to 20 times worse compared to what the benchmarks were telling us.
So why was there a discrepancy here?
Just to let you know, the numbers here come from the fluorous benchmark, which is one of the standards for STT models.
So there are two key differences here.
First, fluorous uses audio from native speakers who read prepared sentences aloud.
Whereas in our case, our speakers are non-native speakers who think out loud while they're speaking.
Secondly.
Fluorous passes in the entire audio at once.
Whereas in our case, our audio flows through the pipeline that I showed you, where the VAD chunks it into segments before feeding it into the STT models.
So which factor was causing the discrepancy here?
Was it our speakers, or was it the way we feed these audio to our models?
To answer this question, we did a few more things.
So we kept our same speakers and the same models and this time fed the entire audio to these models as well. And any guesses on what the results were?
The results agreed with what the benchmarks were telling us.
All these models showed a sharp increase in accuracy and none of them had any foreign script now.
So this made us conclude that nothing was wrong with our speakers.
We did another thing.
So we revisited the audio clip that I played in the first slide today. And we made it pass through our live pipeline where the VAD chunks it into segments.
Now,
as you can see from the audio waveform,
that because the speaker was not very fluent and took a lot of pauses, the VAD chunked it into very short segments.
Now, what happens when you feed these very short segments to different STT models?
You get transcriptions in different kinds of languages.
But let's actually pick one of these segments and talk about it.
Say the segment where the speaker said, "Ho," I hope that was pronounced correctly.
Now imagine I just play this segment in front of you without telling you the language the speaker was talking in or without giving you any context about what the speaker was talking about.
Will you be able to predict what the speaker was saying?
In fact, all these different words that the STT models predicted in different languages, they sound very similar to what the speaker was saying here in this segment.
So is the STT model really at fault here?
It seems like language and the size of the audio segments, which means the context we are feeding to the models.
Are two key settings that affect the models.
But a question to think about here is, why should these two settings matter at all?
This is what the theory tells us.
So STT models are made of two components, the encoder, which listens to our audio samples, and the decoder.
The decoder is a language model that transcribes text token by token and the first token that it transcribes is the language.
So for a very short audio segment where the language guess is incorrect, all the tokens following this language will be predicted in the wrongly guessed language.
Secondly, every token that the decoder predicts depends on the previous tokens that it predicted and the audio segment it has access to.
So if you feed the decoder a bigger audio segment size, it has more to- it has access to more tokens and hence more context and it should be able to transcribe the audio segment accurately.
So this is what the theory tells us, that these two settings directly affect the accuracy of these models.
But let's go ahead and see them in action now.
So what we did was we varied the size of the audio segments that we had in an audio clip and see how does it affect the accuracy of these models.
So we varied the size ranging from live segments all the way to the entire audio recording at once.
And this is what we saw.
The accuracy jumped from 62% in the case of live segments all the way to 82% in the case of whole recordings.
That is a big 20% jump.
But we cannot wait for the entire audio recording to transcribe it, right?
Because then our conversation no longer remains live.
So how else can you increase the accuracy then?
Here comes the language part.
So when you tell the models the language they are supposed to transcribe in, you can regain 11% of that 20% gap.
But what is the remaining 9% gap still left?
That gap is the context.
And we don't need to feed in the entire context to these models.
If you see the shaded region within this graph, where the audio segment sizes range from 2 to 8 seconds, we still see a sharp increase in accuracy for STT models.
But how do we land within this shaded region to still gain higher accuracy?
Remember the voice accuracy detector from before?
If you tune it in such a way that it waits for a longer pause before cutting the audio segment instead of cutting at the first short pause,
you'll be able to accumulate bigger audio segment sizes and hence provide more context to the models to transcribe your audio better.
And if you think about it, that is how we humans function as well.
If you miss a word in a noisy room, you fill it up with the rest of the sentence that you heard.
And that is how STT models behave as well.
So if I simplify the talk into two key things that you can take away, they would be, run your models on your own users' audio,
tell them the language they are supposed to transcribe in, and let it hear more of the audio.
This is how we build and iterate at kosher. If you found the talk interesting, you can come and check us out at kosher.ai.
Thank you.
Thank you very much.

## 原文 Original

Okay, now let's welcome Satvik from the AI Center of National University of Singapore to give us a speech about the good, the bad, and the ugly.
因为你在发现了这一幕。
嗯，
你只分成2026。
All right.
You all must be wondering, what is this audio clip about?
And why is it the first thing that I played in my talk?
So this is one of our users who's trying to practice speak Chinese by talking to our voice agent.
Now, if you're a native Chinese speaker, did you hear her say the word Shanghai?
I believe no, right?
Because she didn't. And I promise I didn't purposefully add in Shanghai here.
Apparently, the STT model knew I would be in Shanghai for this talk.
Uh, hello, everyone.
I'm Satvik, and I've been building voice agents for more than two years now.
My agents deploy to production,
have run thousands of real sessions,
and from my experience, I can say that speech-to-text is a very important component of voice agents.
Speech-to-text models have been around for years, and people think they're the salt part.
But here's what we see.
This is what the speaker was actually saying in this audio. But our speech-to-text model transcribes something entirely else.
But let's go ahead and take a look at what went wrong here.
So in just two sentences, our speech-to-text model came up with different kinds of errors.
It added in foreign script, it wrote the wrong characters,
and then it dropped the words that it couldn't catch.
Now, after looking.
At these errors,
I wanted to see what is the frequency of such errors within our app. So we began to investigate, and this is what we found out.
Almost one in four of our practice sessions contained text that no one said.
This is a big number, and it directly impacts the quality of our voice agent's replies.
So before we see how does it impact our voice agent, we need to take a look at how a voice agent works first.
So meet Lao Shi,
who's our teacher and our voice agent within our app.
She listens to our users,
she thinks about how to respond back, and then she speaks out the response back to the user.
In this talk, we'll just be focusing on the listening part.
So what happens when a user starts speaking?
The audio.
Is first passed on to a voice activity detector, which chunks the audio into segments based on the pauses the user is taking.
The audio segments are then passed on to the STT model, which transcribes the audio into text and passes it further down the agent pipeline.
Now, a question to think about is, if your transcript contains text that no one said, which one of these components should you blame?
It should be the STT model, right?
And how do you fix the errors in your transcript?
You pick a model which shows the lowest error rate. And this is what we did.
So we went ahead to take a look at the benchmarks and find the model which shows the lowest error rate.
But.
This is what we saw.
All these models showed very low error rates, ranging from 2 to 7%.
But when we ran these same models on our own audio datasets, we saw that they showed error rates that were 4 to 20 times worse compared to what the benchmarks were telling us.
So why was there a discrepancy here?
Just to let you know, the numbers here come from the fluorous benchmark, which is one of the standards for STT models.
So there are two key differences here.
First, fluorous uses audio from native speakers who read prepared sentences aloud.
Whereas in our case, our speakers are non-native speakers who think out loud while they're speaking.
Secondly.
Fluorous passes in the entire audio at once.
Whereas in our case, our audio flows through the pipeline that I showed you, where the VAD chunks it into segments before feeding it into the STT models.
So which factor was causing the discrepancy here?
Was it our speakers, or was it the way we feed these audio to our models?
To answer this question, we did a few more things.
So we kept our same speakers and the same models and this time fed the entire audio to these models as well. And any guesses on what the results were?
The results agreed with what the benchmarks were telling us.
All these models showed a sharp increase in accuracy and none of them had any foreign script now.
So this made us conclude that nothing was wrong with our speakers.
We did another thing.
So we revisited the audio clip that I played in the first slide today. And we made it pass through our live pipeline where the VAD chunks it into segments.
Now,
as you can see from the audio waveform,
that because the speaker was not very fluent and took a lot of pauses, the VAD chunked it into very short segments.
Now, what happens when you feed these very short segments to different STT models?
You get transcriptions in different kinds of languages.
But let's actually pick one of these segments and talk about it.
Say the segment where the speaker said, "Ho," I hope that was pronounced correctly.
Now imagine I just play this segment in front of you without telling you the language the speaker was talking in or without giving you any context about what the speaker was talking about.
Will you be able to predict what the speaker was saying?
In fact, all these different words that the STT models predicted in different languages, they sound very similar to what the speaker was saying here in this segment.
So is the STT model really at fault here?
It seems like language and the size of the audio segments, which means the context we are feeding to the models.
Are two key settings that affect the models.
But a question to think about here is, why should these two settings matter at all?
This is what the theory tells us.
So STT models are made of two components, the encoder, which listens to our audio samples, and the decoder.
The decoder is a language model that transcribes text token by token and the first token that it transcribes is the language.
So for a very short audio segment where the language guess is incorrect, all the tokens following this language will be predicted in the wrongly guessed language.
Secondly, every token that the decoder predicts depends on the previous tokens that it predicted and the audio segment it has access to.
So if you feed the decoder a bigger audio segment size, it has more to- it has access to more tokens and hence more context and it should be able to transcribe the audio segment accurately.
So this is what the theory tells us, that these two settings directly affect the accuracy of these models.
But let's go ahead and see them in action now.
So what we did was we varied the size of the audio segments that we had in an audio clip and see how does it affect the accuracy of these models.
So we varied the size ranging from live segments all the way to the entire audio recording at once.
And this is what we saw.
The accuracy jumped from 62% in the case of live segments all the way to 82% in the case of whole recordings.
That is a big 20% jump.
But we cannot wait for the entire audio recording to transcribe it, right?
Because then our conversation no longer remains live.
So how else can you increase the accuracy then?
Here comes the language part.
So when you tell the models the language they are supposed to transcribe in, you can regain 11% of that 20% gap.
But what is the remaining 9% gap still left?
That gap is the context.
And we don't need to feed in the entire context to these models.
If you see the shaded region within this graph, where the audio segment sizes range from 2 to 8 seconds, we still see a sharp increase in accuracy for STT models.
But how do we land within this shaded region to still gain higher accuracy?
Remember the voice accuracy detector from before?
If you tune it in such a way that it waits for a longer pause before cutting the audio segment instead of cutting at the first short pause,
you'll be able to accumulate bigger audio segment sizes and hence provide more context to the models to transcribe your audio better.
And if you think about it, that is how we humans function as well.
If you miss a word in a noisy room, you fill it up with the rest of the sentence that you heard.
And that is how STT models behave as well.
So if I simplify the talk into two key things that you can take away, they would be, run your models on your own users' audio,
tell them the language they are supposed to transcribe in, and let it hear more of the audio.
This is how we build and iterate at kosher. If you found the talk interesting, you can come and check us out at kosher.ai.
Thank you.
Thank you very much.
