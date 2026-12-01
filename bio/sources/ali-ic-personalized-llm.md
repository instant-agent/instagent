# Personalized LLM — "Niao Niao Fen Niao" (鸟鸟分鸟)
> Alibaba Group — Intelligent Connectivity | Dec 2022 – Jan 2024

## Summary
Yi Peng originated and drove Qwen's "Personalized LLM" direction at Alibaba, leading to the first product combining personalized LLM + TTS + hardware integration at production scale. The flagship launch was "Niao Niao Fen Niao" (鸟鸟分鸟), an AI comedian character on Tmall Genie smart speakers — and the first nationwide-impact showcase for the Qwen large model, serving as a pre-launch warmup before Qwen's official unveiling one week later.

### Strategic Context
The smart speaker industry had seen two consecutive years of declining sales (连续两年销量下挫), but Yi Peng recognized it as the most natural hardware carrier for LLM integration. With a background in language/communication and experience serving Alibaba's earliest LLM-exploring teams since 2020, he made a key judgment: **language and style mimicry was the most mature capability of large models at the time**, and voice mimicry creates a stronger perceptual impact than text alone.

He proposed the comedian Niao Niao (鸟鸟) to the BG President and algorithm team. She had just won runner-up on a major national comedy show and was known as "脱口秀文本之王" (the queen of stand-up text) — her voice was highly recognizable, making her an ideal candidate for demonstrating personalized LLM capabilities.

### Competitive Context
Meanwhile, Baidu was the pioneer company to assert that they were the closest behind OpenAI. They released their model one month earlier than Alibaba, but Baidu CEO's go-to-market speech was a disaster in the stock market — they lacked real-time, vivid use cases to show reality was coming. Yi Peng's GTM advice to Alibaba stakeholders: launch Qwen awareness with this differentiated, tangible case to exceed market expectations and build credibility before the official model unveiling.

## Product Details
- On April 4, 2023, comedian Niao Niao (鸟鸟) unveiled an AI persona integrated into Alibaba's Tmall Genie smart speaker
- The personalized AI model mimics her speech patterns, vocal characteristics, and comedic style, functioning as a digital proxy capable of multi-turn conversations
- Collaboration between Tmall Genie team and Alibaba's DAMO Academy; the system was trained over 15 days
- Technical pipeline: **SFT** (collected various expression/syntax features, fine-tuned between base model and chat model) + **RLHF** (listeners familiar with Niao Niao provided human feedback) + **TTS** (custom personalized text-to-speech voice)
- This was the first hardware product to fully integrate a cloud LLM engineering pipeline (LLM + SFT + RLHF + TTS) at production scale — exceeding even ChatGPT-era hardware products in integration depth
- Supported full-duplex dialogue (全双工对话): users could interrupt the AI mid-response, with response latency approaching real human conversation
- Deployed via OTA (over-the-air update) to existing Tmall Genie devices
- Alibaba stated "personalized large language models constitute an important exploration direction"
- The AliGenie interactive system received comprehensive upgrades through DAMO's language models, demonstrating AIGC capabilities alongside natural dialogue
- System targets "voice assistants for smart speakers and phones" with multimodal AIGC capabilities including text, images, speech, and video

## 15-Day Training Pipeline
The entire system was built in a 15-day sprint across four stages (reported by 新智元):

1. **Base pre-training** — Large-scale corpus training on Alibaba's new model version, enabling the model to read text and speak fluently
2. **Tool augmentation** — The model learned to call search engines for real-time information, breaking through training data's time horizon
3. **Personalized dialogue** — Multi-turn dialogue with persona tags (stand-up comedian, post-90s generation, Inner Mongolia native, thoughtful, humorous, introverted) shaped the character's personality through prompted/instructed fine-tuning
4. **RLHF refinement** — For each question, the model generated multiple responses; annotators provided feedback and ranking, allowing the model to self-correct toward the desired persona

## Hardware-Level Technical Modules
- **Cat-Ear Algorithm (猫耳算法)** — Echo cancellation via deep learning to eliminate playback interference; directional pickup using mic arrays that "rotate like cat ears" to precisely capture the speaker's voice
- **KANN-TTS** — Required only ~1 hour of effective voice recordings from Niao Niao; recording-to-trained-model turnaround was ~1 week, dramatically cheaper than the traditional 20+ hour recording requirement
- **Demonstrated capabilities**: internet meme comprehension, long-form creative writing, scientific Q&A, emotional support & advice, proactive conversation continuation

## Launch Timeline
- April 4, 2023: "Niao Niao Fen Niao" demonstrated on social media — served as advance scout and pre-heat (预热) for Alibaba's full large model launch, building public anticipation with a tangible, differentiated use case
- April 11, 2023: Alibaba Cloud Summit in Beijing — official Qwen large model unveiling (one week later, with market already primed)
- April 18, 2023: Industry-specific application models planned
- After the success of Niao Niao Fen Niao, the "Personalized LLM" direction was formally established within the Tongyi (通义) team

## Impact
- Doubled user interaction frequency and duration on Tmall Genie
- Market impact: Hengxuan Technology and Fenda Technology both hit daily limit-up positions; Allwinner Tech surged over 16%; related audio-focused stocks gained 3–7%
- Industry analysts noted hardware manufacturers possess significant opportunities through integrated software-hardware approaches
- Smart speakers, earphones, and emerging devices (VR/AR headsets) positioned as primary intelligent assistant platforms, transitioning from luxury items to essential devices
- Drew billions of RMB in stock market inflows for Alibaba

## Data & Post-Training
After the Niao Niao Fen Niao success, the personalized LLM direction expanded within the Tongyi team. Algorithm experts worked on role-based directions — making models trained on internet data "说人话" (speak like real people). Yi Peng's core contribution was curating the English-language post-training corpus:

- **4GB English corpus**: High-quality post-training data curated from classic films, TV shows, and spoken expression programs. Used across multiple rounds of experiments to test optimal timing for personalized/characterized abilities during continued training of different Qwen model sizes.
- **200K+ SFT datasets**: Created via annotation and synthesis — mostly English. Yi Peng's expertise in English oral expression style was **the key differentiating factor** that made the personalized LLM data uniquely effective.
- **Target capabilities**: Models achieved sufficient memory, emotion & personality expression, and sufficient knowledge — the four-in-one framework in practice.
- Adopted across voice assistants, smart hardware, and NPCs across Alibaba

## Technical Architecture — Four-in-One Dialogue Agent
Source: [WeChat article](https://mp.weixin.qq.com/s/zdH-9JXGWzGhG7sMyx9l2g) — core concepts and English-language corpus in this architecture were led by PENG.

A personalized LLM is a dialogue agent integrating four dimensions:
- **Knowledge**: open-domain knowledge dialogue with rich real-time knowledge
- **Personality**: controllable style for different users
- **Emotion**: empathy-building to enhance user experience
- **Memory**: fusion of long-term and short-term memory, remembering user preferences

Unlike traditional chatbots focused on casual chat or information Q&A, a personalized LLM must be simultaneously more human-like, provide productivity value, and deliver emotional value.

Related research domains: knowledge-grounded dialogue, empathetic dialogue, long-term memory, persona consistency, open-domain QA, value alignment, multi-modal dialogue — all now conducted on LLM foundations.

Application on Tmall Genie: the four-in-one dialogue significantly enhanced the smart speaker's intelligence. Experimented with character replication — collaborated with comedian Niao Niao (鸟鸟) to create a digital avatar. Analogy-based creation (a common technique in stand-up comedy) — users could converse with Niao Niao to spark creative inspiration.

## Sources
- [QQ News: LLM Technology in Smart Speakers](https://news.qq.com/rain/a/20230406A024FE00)
- [新智元: 鸟鸟分鸟体验与技术架构](https://news.qq.com/rain/a/20230404A042PY00)
- [Sohu: Alibaba Large Model Launch Preview](https://www.sohu.com/a/663101444_130887)
- [WeChat: Personalized LLM Technical Architecture](https://mp.weixin.qq.com/s/zdH-9JXGWzGhG7sMyx9l2g)
