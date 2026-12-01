# 机器人数据为什么需要一个构建系统？
# Robot Data Needs a Build System

讲者 Speaker：Ding Hao (Xuanwo)
时间 Time：2026-11-06 16:48–17:02（实际 actual）· AIE Shanghai · 主会场 Main Stage
来源 Source：Transgull 同传转录 / Transgull simultaneous interpretation · https://transgull.com/event-interpretation-share/evt_7AifkjrqSsgR?pwd=B44lWEkSFb_M0JhpKON6J6T2YFZEjXAMz7bjDVdREB8&topic=1842167111

> 声明：本文由 Transgull 自动转录和翻译，内容详细但不一定准确，没有经过嘉宾审定。仅供个人参考，请勿对外传播。
> Notice: machine transcript and translation by Transgull; detailed but not necessarily accurate, and not reviewed by the speaker. For your own reference only; please do not share it further.

## 中文

非常、
非常感谢正浩的分享，希望不远的未来我们都有机器人帮我们洗碗、叠衣服。
好，那我们下面有请丁浩。
啊，不好意思，刚刚串台了。
来，给我们继续讲解一下机器人这方面数据模型，啊，之类的最新的分享。
呃，大家好，呃，我叫丁浩，然后呢，常用网名叫漩涡，然后这是我第一次在上海做分享，然后很、很高兴见到大家。
呃，然后呢，我今天想分享的主题呢，就是机器人数据，它为什么需要一个构建系统。
嗯。
抱歉。
呃，在这个调试的时间呢，我可以先给大家介绍一下LMDB。
然后LMDB呢，是一家北美的创业公司，然后我们的目标呢，就是去构建一个多模态的数据湖。
呃，我们的公司的愿景呢，是说我们可以帮助，呃，呃，
去帮助我们的大模型公司可以更好的、更快的基于正确的数据去构建他们的这个数据飞轮，呃，从而呢，可以去构建出更加好的模型。
呃，进而间接的推动整个人类的AI，呃，AGI的发展。
呃，然后呢，我们今天想分享的这个主题呢，就是关于这个机器人数据，说它到底为什么会需要一个构建系统。
谢谢。
啊，OK，OK。
啊，不好意思，不好意思。
呃。
呃，OK，我们在那个模型训练的时候呢，
经常会发现呢，一个问题就是我们的研究员会问说，呃，我们的现在这个模型，它上一次训练，它对，
它到底是基于哪一版的caption？
呃，然后他们经常会发现一个，呃，非常严、严重的问题就是说，呃，比如说我们现在有一个这个table，然后这个table呢，
它有6000多帧，然后呢，
呃，这个table呢，它是会随着它们的数据采集，会不断的有这个新的数据进来。
呃，然后他们会发现，呃，我们每一次，比如说去有了新的这个数据，呃，我这个episode，呃，它进行，呃，它进行了追加，
那我的每一列全都要进行补算。
呃，或者说那我的模型组提出了新的模型，或者说我们决定去，呃，采用一个新的这个embedding的这么一个API，
那我们就会发现它，呃，它的每一个数据时刻都在变。
呃，但但是呢，我们这个数据呢，从它的源头，也就是从机器人那边，它只会是采集一次。
呃，在后续的不断的这个演进中，它会不断的去需要进行重建，需要去追加这个新的column。
呃，
这种时候我们就会发现，呃，我们这个数据，它每一次的模型和更新，它都是一次对这个历史数据的重新构建。
呃，那么我们，呃，LMDB就在跟用户沟通和在这个生产实践中就发现，我们其实每一家公司啊，它的所有的机器人数据，
它其实本质上它需要的是一个构建系统。
也就是说，我们如果假设把它的原始数据作为、作为一个我们的源代码，
呃，那么它就会需要一个，
呃，functions的机制，可以把它去，呃，从源代码把它构建成另、呃，另一个形态。
然后呢，我们需要有一个方式，呃，像Git一样，可以去标记说我某一个列，它的、它的某一行，我们把它叫、叫、叫为cell。
那么它这个cell，它需要有一个状态去对它去做标记，说它到底是不是dirty的，然后我们是不是需要，呃，对它做更新。
然后它最后产出的这个artifacts呢，呃，也就是我们这个系统里面的这个生成列。
然后呢，在进一步的这个完整的这个系统状态，我们会需要一个log file，也就是说我们需要一个snapshot，可以完整的去标记我们整个这个table，在整个训练周期的这么一个状态。
呃，
然后，呃，那么，呃，我们想要解决这个问题呢，我们就是从第一、第一性原理去思考，就是我们去，
呃，自底向下的去构建一套完整的方案。
首先呢，就是，就是我们的这个Lens format。
我们这个Lens format从设计最开始就是完全针对于AI训练，呃，去针、去针对于这个模型的这个推理，呃，后训练，呃，
去、去设计的。
也就是我们的第一要点就是它的add column，呃，基本上是没有开销的。
也就是说，呃，当用户在对一个表去增加新的column的时候，它不需要对这个已有的数据去进行重写，
它也不需要对大量的数据去做修改，它可以简单的只需要写一个新的这个data file，
就可以去在这个table里面去增加新的一列。
呃，同时呢，
呃，Lens它本身也是一个基于，
呃，是有完整的自己的这个生命周期管理的机制，就是它、它支持分支，然后这是tag，然后呢，也支持，呃，
从那个分支之间去做cherry pick，去、去、去做merge。
然后呢，呃，从而就是保证了我们的用户，呃，在每一次，在任何一次训练中，它都可以有一个完整的这个snapshot，
然后可以保证它完整的这个，呃，整个这个数据，呃，它的这个图谱是完全清晰又正确的。
然后呢，呃，在此、在此基础之上呢，我们的Lens还构建了我们全新的这个Block V2，
也就是说我们可以在一个table里面完整的去管理我们在训练中需要用到的所有类型的数据。
呃，包括像，呃，video，像audio，呃，或者像各种不同的embedding的数据，呃，和像我们这个图片。
然后我们可以非常自然的在同一个表里面去对这个视频去做切片，然后对切片再去做embedding，然后对这个具体的切片，
然后我们再去，呃，做这种语音化的分析和检索。
呃，我们，呃，根据我们实、实际测试的效果，我们把一个blob，呃，通过这个Lens来管理，可以比，呃，通过park，呃，呃，传统的这种park，可以快89倍。
呃，那么，嗯，下一个问题就是，当我们有了一个完整的可以承载我们整个训练中的所有的这个数、数据的时候，
我们下一个需要解决的问题就是说我们怎么去，呃，标记一个column它有没有被计算过，我们怎么去，呃，判断说，呃，
就是因、因为我们知道在生、在生产当中，我们很有可能会去用null去标记说这个列，呃，还、还没有数据。
但、但是前面很多，呃，老师也分享过，就是我们要去做那个机器的数据采集。
那么当我们一个机器人的它的手柄，呃，它的那个夹子在还没有夹到物体的时候，呃，这个时候我们怎么去标记它的状态？
也就是说这个时候呢，它的这个数据是一个有效的这个，呃，
null的状态，但是呢，我们却没有、没有把它，呃，呃，完整、完整的给管理起来，这样就会导致我们这个数据在，呃，
后续做训练的时候，我们要对这个null做很多特殊的处理，我们要、要去区分说这个值到底是有效的，是没有采集，还是说采集了，但、但、
但是失败了，还、还是说采集到了，这个夹子夹到它自己了，没有夹到这个正确的球体。
呃，呃，所以说我们就设计了一个专门的这个self-flag这样的机制，就是让用户可以在这个整个，呃，Lens这个table里面去管理一个，去管理它自己的表。
呃，为了配合我们这个self-flag机制呢，我们还，呃，全新的设计了一套完整的encoding，然后、然后这个encoding呢，
可以是专门针对这个稀疏数据去做处理的。
也就是说，当一个，呃，比如说这个机器人的这个数据表，它里面有大量的稀疏数据的时候，我们可以，呃，
对它做非常高效的压缩，从我们原始的300多兆压、压缩到只要1兆，呃，同比的话就是可以，呃，呃，降低我们这个存储，呃，
高、高达300多倍。
呃，然后，
当我们有了Lens这个table，呃，当我们有了这个self-flag之后，
我们LensDB下一步要推进的就是我们全新的产品线，叫做Lens、LensDB functions。
也就是说我们支持用户，呃，只需要写一个简单的UTF，呃，写一个简单的Python，
它就可以去定义一个它自己的这个模型的，比如说一个，呃，一个embedding的计算。
然后呢，
它可以注册到我们这个系统里面，然后，呃，再绑定到某一个具体的column，然后呢，它就可以，呃，
在后台去自动的对这个column去进行刷新。
然后我们所有的这个数据呢，会去，呃，自动的根据我们这个系统去、去做切片，然后去分发到不同的这个GPU的worker。
然后同时呢，我们还会保证这、这些所有调度出来的worker全都是，呃，可持久化的。
也就是说我们不会让用户宝贵的这个GPU资源去重复的去做计算，呃，去，呃，呃，就是我们尽可能的保证说，
呃，只要你成功算出来了，我们就会帮你去做持久化。
呃，最终呢，当所有的这个训练全都算完之后，我们可以在一个，
呃，新的snapshot里面去把这些所有的数据去做整体的发布。
呃，这样呢，就、就避免了说用户，呃，在某一个瞬间他读到这个表的这个，呃，这个数据是错误的。
呃，然后，呃，从我们这个LensDB，呃，
functions它设计的最开始，
它就是我们就是要去做增量的计算。
也就是说不管你这个表它之前有多大，当你新增了这个，
呃，100帧的数据之后，我就只需要计算这新的100帧的数据，然后我只会去重试已经，呃，操作过的range。然后呢，它只有在全部完成之后才会提交新的版本。
呃，然后，呃，最后一个就是我们的，呃，LensDB的snapshot机制，就是前面也提到了，就是在任何时候，你都可以通过一个，
呃，具体的这个version ID去定位到这个Lens，呃，LensDB里面的某一个表。
然后呢，它可以在LensDB这个表里面
的时候，最重要的就是要去做对齐。
也就是说，我在这一帧，我看到的这个，呃，苹果，它、它是长这个样子的。
然后呢，这个苹果是放在这个 table 上面的。
然后呢，呃，这个时候呢，还有一个其他的 18 个摄像头，它去从其他不同的角度，在同时拍摄这个苹果。
那么我们 landing page 这个 snapshot 的机制呢，就可以保证说，呃，它这个苹果的位置是、是、是，呃，始终是正确的，它不会陷入一个薛定谔的状态。
然后最终呢，我们是，呃，会通过这个 ping 的机制，呃，可以把一个表，呃，它是用哪个模型去训练的，
然后它是在什么时候训练完成的。然后呢，包括一些用户自己的 metadata，它全都可以加到这个 snapshot 里面。
呃，然后，呃，
呃，我们在这个真实的业务场景里面，跟这个 Larabot 去做了一些性能对比，然后会发现这个，呃，
Lens，呃，会比这个 Larabot 要、要，呃，这个原生的 Larabot 要快 3 到 5 倍。呃，当然呢，我们现在也在跟这个上游去做积极的合作，也就是现在。
还、还看 K Face Larabot。
它已经原生地支持了 Lens 去做这种出、出、出去的摄入和训练。
呃，呃，然后，呃，最终，呃，sorry，呃，最后呢，也是最重要的一点，就是说我们这个系统呢，它本身是可以 scale 的，
也就是说我们不是一个说针对，
呃，一个非常小的、小的这个需、
呃，非常一个小的训练集，它去做、做这么一个运算。
呃，在我们真实的一个场景当中呢，我们用户有一个 25 TB 的这个工厂的这个视、视频数、数据集，然后它在里面不断地随机地去做抽帧，
然后去对这些抽出来的帧去做这个端到端的训练，然后最后再去更新它们的这个训练集。
呃，
我们还跟一些，呃，比如说，
呃，比如说 DeepSeek 和那个，
呃，up、up、applied institution，呃，去做一些包括像这个大模型的训练，呃，和这个多、多、多、多模态的 search 这种，呃，部署和推理。
呃，然后我们 Lens 它创立最开始的时候呢，是是去做了我们这个 Lens 的 file format，然后呢，
我们发现，呃，只有一个 Lens format 呢，是解决不了实际的问题的。
所以我们在这个基础上呢，还是设计了我们这个新的 table format，
然后在现在在这个 table format 的基础上，呃，我们，呃，更进一步地向前去探索。
我们从一个，呃，storage format 进化到了一个这个计算的 format，就是我们把我们的这个，
呃，functions 物化视图、流式的物化视图，呃，全都并入到了我们一个大的这个 Lens 体系里面。
呃，然后后面的话还会有更多的这个，呃，开源相关的，呃，新闻宣布。主要就是这样，谢谢大家。
好，感谢分享。

## English

Very...
Thank you so much for sharing, Zhenghao. Hopefully, before long, we’ll all have robots to help us wash the dishes and fold the laundry.
Great. Next, please welcome Ding Hao.
Oh, sorry, I got my wires crossed just now.
Please continue by sharing the latest developments in robotics data and models.
Hi, everyone. My name is Ding Hao, and I usually go by the online name Xuanwo. This is my first time giving a talk in Shanghai, and I’m really glad to meet you all.
Today, I’d like to talk about why we need a system for building robotics datasets.
Mm-hmm.
Sorry.
While we’re getting things set up, let me introduce LMDB.
LMDB is a North American startup, and our goal is to build a multimodal data lake.
Our company’s vision is to help, uh…
…help companies developing large models build their data flywheels faster and more effectively using the right data, so they can create better models.
And, in turn, indirectly advance AI and AGI for humanity as a whole.
Today, I’d like to talk about robotics data and why it needs a build system.
Thank you.
Ah, okay, okay.
啊， Sorry, sorry.
Uh.
Okay, when we’re training models,
We often run into a question from our researchers: “During the last training run, how did our current model perform on…”
Which version of the captions was it trained on?
And they often uncover a serious problem. Say we have a table, and that table…
It has over 6,000 frames, and then…
As more data is collected, new data keeps getting added to this table.
And they find that whenever new data comes in and gets appended to an episode,
I have to recompute every column.
Or the model team comes up with a new model, or we decide to use a new embedding API.
Then we find that the data is constantly changing.
But the source data from the robot is only collected once.
As things continue to evolve, we need to keep rebuilding the table and adding new columns.
Uh…
At that point, we realize that every model update means rebuilding the historical data.
So, through conversations with users and real-world production experience, we at LMDB found that, for any given company, all of its robot data—
What it really needs is a build system.
In other words, if we treat the raw data as our source code,
Then it would need a…
A functions mechanism that can build the source data into another form.
And we need a way, like Git, to track a specific value in a column—in other words, a cell.
Each cell needs a status flag to indicate whether it’s dirty and whether we need to update it.
And the final artifacts are what we call generated columns in our system.
To capture the complete state of the system, we also need a log file—a snapshot that records the state of the entire table throughout the training cycle.
Uh,
So, to solve this problem, we’re going to start from first principles. We’ll…
build a complete solution from the ground up.
First, let’s look at our Lens format.
Our Lens format was designed from the start specifically for AI training, model inference, and post-training.
That’s what it was designed for.
Our first key point is that adding a column has virtually no overhead.
In other words, when a user adds a new column to a table, they don’t need to rewrite the existing data.
They don’t need to modify large amounts of data, either. They can simply write a new data file.
And that’s enough to add a new column to the table.
And at the same time,
Lens itself is also based on…
It has a complete lifecycle management system of its own. It supports branches and tags, and it also supports…
cherry-picking and merging between branches.
This ensures that users have a complete snapshot for every training run.
And it ensures that the entire data lineage is clear and accurate.
And on top of that, Lens introduces our new Block V2.
In other words, we can manage all the types of data needed for training within a single table.
That includes videos, audio, various types of embeddings, and images.
We can then work within the same table to split a video into clips, generate embeddings for those clips, and, for any specific clip…
…perform speech analysis and search.
In our tests, managing a blob with Lens was 89 times faster than using traditional Spark.
So the next question is: once we have a complete system that can handle all the data used throughout training…
The next challenge is how to mark whether a column has already been computed, and how to determine whether…
Because in production, we often use null to indicate that a column doesn’t have data yet.
But as several speakers mentioned earlier, we need to collect data from the machines.
So how do we represent the state of a robot’s gripper before it has grasped an object?
In other words, at that point, its data is valid, um…
It’s a valid null state, but we haven’t managed it properly. As a result, when the data…
When we train on this data later, we’ll need to handle null values in many special ways. We’ll have to distinguish between a valid null state, data that wasn’t collected, and data that was collected but…
…the collection failed, or the data was collected but the gripper grabbed itself instead of the intended ball.
So we designed a dedicated mechanism called “self-flag,” which lets users manage a table’s own status within the Lens table.
To support this self-flag mechanism, we also designed a completely new encoding scheme, and this encoding…
…is specifically designed to handle sparse data.
In other words, when a robot’s data table contains a lot of sparse data, we can, um…
…compress it very efficiently, reducing it from over 300 MB to just 1 MB. That means we can significantly reduce storage…
…by more than 300 times.
And then…
Once we have the Lens table and the self-flag mechanism…
The next step for LensDB is to launch a new product line called LensDB Functions.
In other words, users only need to write a simple UDF—a short Python function…
…and use it to define their own model—for example, to compute embeddings.
And then…
They can register it with our system and bind it to a specific column. Then it can…
…automatically refresh that column in the background.
Then our system automatically splits up all the data and distributes it across different GPU workers.
At the same time, we’ll ensure that all the workers we spin up can persist their state.
In other words, we won’t waste users’ valuable GPU resources on redundant computations. We’ll do everything we can to ensure that…
Once a computation completes successfully, we’ll persist the results for you.
And once all the training is complete, we can, in a…
…publish all the data together in a new snapshot.
This prevents users from reading incorrect data from the table at any point in time.
And then, from our LensDB…
When we first designed LensDB Functions,
What we need to do is incremental computation.
In other words, no matter how large the table already is, when you add…
…another 100 frames, I only need to process those new frames. If I need to retry, I’ll only retry ranges I’ve already worked on. A new version is committed only after everything is complete.
And finally, there’s LensDB’s snapshot mechanism, which I mentioned earlier. At any time, you can use a…
…specific version ID to access a particular table in LensDB.
And then, it can work within the LensDB table…
The most important thing at that point is to keep everything aligned.
In other words, this is what the apple looks like in this frame.
And the apple is sitting on this table.
At the same time, the other 18 cameras are filming the apple from different angles.
So the snapshot mechanism on our landing page ensures that the apple’s position is always accurate—it won’t end up in some Schrödinger-like state.
And finally, through the ping mechanism, we can identify which model was used to train a given table,
when the training was completed, and any user-defined metadata. All of this can be included in the snapshot.
And then…
In a real-world business scenario, we compared its performance with Larabot and found that…
Lens is three to five times faster than the original Larabot. Of course, we’re also actively working with the upstream team right now.
We also looked at K Face and Larabot.
It now natively supports Lens for data ingestion and training.
And last, but most importantly, the system itself is scalable.
In other words, we’re not designed specifically for…
a very small, very specific need…
…a very small training set to run this computation.
In a real-world use case, one of our customers has a 25-terabyte dataset of factory video footage and continuously samples frames from it at random.
Then we run end-to-end training on the extracted frames and use the results to update the training set.
Uh…
We also work with some, for example…
For example, DeepSeek and…
…applied research institutions on things like training large models and deploying multimodal search systems for inference.
When we first founded Lance, we started by developing the Lance file format, and then…
We realized that the Lance file format alone couldn’t solve real-world problems.
So we built on that foundation and designed a new table format.
And now, we’re building on that table format to explore what comes next.
We’ve evolved from a storage format into a format for computation. That is, we’ve taken our…
…functions, materialized views, and streaming materialized views and brought them all together in the broader Lance ecosystem.
And we’ll have more open-source announcements to share down the road. That’s it from me—thank you, everyone.
Great, thanks for sharing.

## 原文 Original

非常、
非常感谢正浩的分享，希望不远的未来我们都有机器人帮我们洗碗、叠衣服。
好，那我们下面有请丁浩。
啊，不好意思，刚刚串台了。
来，给我们继续讲解一下机器人这方面数据模型，啊，之类的最新的分享。
呃，大家好，呃，我叫丁浩，然后呢，常用网名叫漩涡，然后这是我第一次在上海做分享，然后很、很高兴见到大家。
呃，然后呢，我今天想分享的主题呢，就是机器人数据，它为什么需要一个构建系统。
嗯。
Sorry.
呃，在这个调试的时间呢，我可以先给大家介绍一下LMDB。
然后LMDB呢，是一家北美的创业公司，然后我们的目标呢，就是去构建一个多模态的数据湖。
呃，我们的公司的愿景呢，是说我们可以帮助，呃，呃，
去帮助我们的大模型公司可以更好的、更快的基于正确的数据去构建他们的这个数据飞轮，呃，从而呢，可以去构建出更加好的模型。
呃，进而间接的推动整个人类的AI，呃，AGI的发展。
呃，然后呢，我们今天想分享的这个主题呢，就是关于这个机器人数据，说它到底为什么会需要一个构建系统。
Thank you.
啊，OK，OK。
啊， Sorry, sorry.
呃。
呃，OK，我们在那个模型训练的时候呢，
经常会发现呢，一个问题就是我们的研究员会问说，呃，我们的现在这个模型，它上一次训练，它对，
它到底是基于哪一版的caption？
呃，然后他们经常会发现一个，呃，非常严、严重的问题就是说，呃，比如说我们现在有一个这个table，然后这个table呢，
它有6000多帧，然后呢，
呃，这个table呢，它是会随着它们的数据采集，会不断的有这个新的数据进来。
呃，然后他们会发现，呃，我们每一次，比如说去有了新的这个数据，呃，我这个episode，呃，它进行，呃，它进行了追加，
那我的每一列全都要进行补算。
呃，或者说那我的模型组提出了新的模型，或者说我们决定去，呃，采用一个新的这个embedding的这么一个API，
那我们就会发现它，呃，它的每一个数据时刻都在变。
呃，但但是呢，我们这个数据呢，从它的源头，也就是从机器人那边，它只会是采集一次。
呃，在后续的不断的这个演进中，它会不断的去需要进行重建，需要去追加这个新的column。
呃，
这种时候我们就会发现，呃，我们这个数据，它每一次的模型和更新，它都是一次对这个历史数据的重新构建。
呃，那么我们，呃，LMDB就在跟用户沟通和在这个生产实践中就发现，我们其实每一家公司啊，它的所有的机器人数据，
它其实本质上它需要的是一个构建系统。
也就是说，我们如果假设把它的原始数据作为、作为一个我们的源代码，
呃，那么它就会需要一个，
呃，functions的机制，可以把它去，呃，从源代码把它构建成另、呃，另一个形态。
然后呢，我们需要有一个方式，呃，像Git一样，可以去标记说我某一个列，它的、它的某一行，我们把它叫、叫、叫为cell。
那么它这个cell，它需要有一个状态去对它去做标记，说它到底是不是dirty的，然后我们是不是需要，呃，对它做更新。
然后它最后产出的这个artifacts呢，呃，也就是我们这个系统里面的这个生成列。
然后呢，在进一步的这个完整的这个系统状态，我们会需要一个log file，也就是说我们需要一个snapshot，可以完整的去标记我们整个这个table，在整个训练周期的这么一个状态。
呃，
然后，呃，那么，呃，我们想要解决这个问题呢，我们就是从第一、第一性原理去思考，就是我们去，
呃，自底向下的去构建一套完整的方案。
首先呢，就是，就是我们的这个Lens format。
我们这个Lens format从设计最开始就是完全针对于AI训练，呃，去针、去针对于这个模型的这个推理，呃，后训练，呃，
去、去设计的。
也就是我们的第一要点就是它的add column，呃，基本上是没有开销的。
也就是说，呃，当用户在对一个表去增加新的column的时候，它不需要对这个已有的数据去进行重写，
它也不需要对大量的数据去做修改，它可以简单的只需要写一个新的这个data file，
就可以去在这个table里面去增加新的一列。
呃，同时呢，
呃，Lens它本身也是一个基于，
呃，是有完整的自己的这个生命周期管理的机制，就是它、它支持分支，然后这是tag，然后呢，也支持，呃，
从那个分支之间去做cherry pick，去、去、去做merge。
然后呢，呃，从而就是保证了我们的用户，呃，在每一次，在任何一次训练中，它都可以有一个完整的这个snapshot，
然后可以保证它完整的这个，呃，整个这个数据，呃，它的这个图谱是完全清晰又正确的。
然后呢，呃，在此、在此基础之上呢，我们的Lens还构建了我们全新的这个Block V2，
也就是说我们可以在一个table里面完整的去管理我们在训练中需要用到的所有类型的数据。
呃，包括像，呃，video，像audio，呃，或者像各种不同的embedding的数据，呃，和像我们这个图片。
然后我们可以非常自然的在同一个表里面去对这个视频去做切片，然后对切片再去做embedding，然后对这个具体的切片，
然后我们再去，呃，做这种语音化的分析和检索。
呃，我们，呃，根据我们实、实际测试的效果，我们把一个blob，呃，通过这个Lens来管理，可以比，呃，通过park，呃，呃，传统的这种park，可以快89倍。
呃，那么，嗯，下一个问题就是，当我们有了一个完整的可以承载我们整个训练中的所有的这个数、数据的时候，
我们下一个需要解决的问题就是说我们怎么去，呃，标记一个column它有没有被计算过，我们怎么去，呃，判断说，呃，
就是因、因为我们知道在生、在生产当中，我们很有可能会去用null去标记说这个列，呃，还、还没有数据。
但、但是前面很多，呃，老师也分享过，就是我们要去做那个机器的数据采集。
那么当我们一个机器人的它的手柄，呃，它的那个夹子在还没有夹到物体的时候，呃，这个时候我们怎么去标记它的状态？
也就是说这个时候呢，它的这个数据是一个有效的这个，呃，
null的状态，但是呢，我们却没有、没有把它，呃，呃，完整、完整的给管理起来，这样就会导致我们这个数据在，呃，
后续做训练的时候，我们要对这个null做很多特殊的处理，我们要、要去区分说这个值到底是有效的，是没有采集，还是说采集了，但、但、
但是失败了，还、还是说采集到了，这个夹子夹到它自己了，没有夹到这个正确的球体。
呃，呃，所以说我们就设计了一个专门的这个self-flag这样的机制，就是让用户可以在这个整个，呃，Lens这个table里面去管理一个，去管理它自己的表。
呃，为了配合我们这个self-flag机制呢，我们还，呃，全新的设计了一套完整的encoding，然后、然后这个encoding呢，
可以是专门针对这个稀疏数据去做处理的。
也就是说，当一个，呃，比如说这个机器人的这个数据表，它里面有大量的稀疏数据的时候，我们可以，呃，
对它做非常高效的压缩，从我们原始的300多兆压、压缩到只要1兆，呃，同比的话就是可以，呃，呃，降低我们这个存储，呃，
高、高达300多倍。
呃，然后，
当我们有了Lens这个table，呃，当我们有了这个self-flag之后，
我们LensDB下一步要推进的就是我们全新的产品线，叫做Lens、LensDB functions。
也就是说我们支持用户，呃，只需要写一个简单的UTF，呃，写一个简单的Python，
它就可以去定义一个它自己的这个模型的，比如说一个，呃，一个embedding的计算。
然后呢，
它可以注册到我们这个系统里面，然后，呃，再绑定到某一个具体的column，然后呢，它就可以，呃，
在后台去自动的对这个column去进行刷新。
然后我们所有的这个数据呢，会去，呃，自动的根据我们这个系统去、去做切片，然后去分发到不同的这个GPU的worker。
然后同时呢，我们还会保证这、这些所有调度出来的worker全都是，呃，可持久化的。
也就是说我们不会让用户宝贵的这个GPU资源去重复的去做计算，呃，去，呃，呃，就是我们尽可能的保证说，
呃，只要你成功算出来了，我们就会帮你去做持久化。
呃，最终呢，当所有的这个训练全都算完之后，我们可以在一个，
呃，新的snapshot里面去把这些所有的数据去做整体的发布。
呃，这样呢，就、就避免了说用户，呃，在某一个瞬间他读到这个表的这个，呃，这个数据是错误的。
呃，然后，呃，从我们这个LensDB，呃，
functions它设计的最开始，
它就是我们就是要去做增量的计算。
也就是说不管你这个表它之前有多大，当你新增了这个，
呃，100帧的数据之后，我就只需要计算这新的100帧的数据，然后我只会去重试已经，呃，操作过的range。然后呢，它只有在全部完成之后才会提交新的版本。
呃，然后，呃，最后一个就是我们的，呃，LensDB的snapshot机制，就是前面也提到了，就是在任何时候，你都可以通过一个，
呃，具体的这个version ID去定位到这个Lens，呃，LensDB里面的某一个表。
然后呢，它可以在LensDB这个表里面
的时候，最重要的就是要去做对齐。
也就是说，我在这一帧，我看到的这个，呃，苹果，它、它是长这个样子的。
然后呢，这个苹果是放在这个 table 上面的。
然后呢，呃，这个时候呢，还有一个其他的 18 个摄像头，它去从其他不同的角度，在同时拍摄这个苹果。
那么我们 landing page 这个 snapshot 的机制呢，就可以保证说，呃，它这个苹果的位置是、是、是，呃，始终是正确的，它不会陷入一个薛定谔的状态。
然后最终呢，我们是，呃，会通过这个 ping 的机制，呃，可以把一个表，呃，它是用哪个模型去训练的，
然后它是在什么时候训练完成的。然后呢，包括一些用户自己的 metadata，它全都可以加到这个 snapshot 里面。
呃，然后，呃，
呃，我们在这个真实的业务场景里面，跟这个 Larabot 去做了一些性能对比，然后会发现这个，呃，
Lens，呃，会比这个 Larabot 要、要，呃，这个原生的 Larabot 要快 3 到 5 倍。呃，当然呢，我们现在也在跟这个上游去做积极的合作，也就是现在。
还、还看 K Face Larabot。
它已经原生地支持了 Lens 去做这种出、出、出去的摄入和训练。
呃，呃，然后，呃，最终，呃，sorry，呃，最后呢，也是最重要的一点，就是说我们这个系统呢，它本身是可以 scale 的，
也就是说我们不是一个说针对，
呃，一个非常小的、小的这个需、
呃，非常一个小的训练集，它去做、做这么一个运算。
呃，在我们真实的一个场景当中呢，我们用户有一个 25 TB 的这个工厂的这个视、视频数、数据集，然后它在里面不断地随机地去做抽帧，
然后去对这些抽出来的帧去做这个端到端的训练，然后最后再去更新它们的这个训练集。
呃，
我们还跟一些，呃，比如说，
呃，比如说 DeepSeek 和那个，
呃，up、up、applied institution，呃，去做一些包括像这个大模型的训练，呃，和这个多、多、多、多模态的 search 这种，呃，部署和推理。
呃，然后我们 Lens 它创立最开始的时候呢，是是去做了我们这个 Lens 的 file format，然后呢，
我们发现，呃，只有一个 Lens format 呢，是解决不了实际的问题的。
所以我们在这个基础上呢，还是设计了我们这个新的 table format，
然后在现在在这个 table format 的基础上，呃，我们，呃，更进一步地向前去探索。
我们从一个，呃，storage format 进化到了一个这个计算的 format，就是我们把我们的这个，
呃，functions 物化视图、流式的物化视图，呃，全都并入到了我们一个大的这个 Lens 体系里面。
呃，然后后面的话还会有更多的这个，呃，开源相关的，呃，新闻宣布。主要就是这样，谢谢大家。
好，感谢分享。
