# Toxic Alignment — "100 Bottles of Poison" (给AI的100瓶毒药)
> Alibaba Group — Intelligent Connectivity | Dec 2022 – Jan 2024

## Summary
Yi Peng originated "100 Bottles of Poison" (100PoisonMpts / 给AI的100瓶毒药), a first-of-its-kind AI governance initiative that invited 10+ domain experts to act as "annotation engineers" — each crafting 100 adversarial questions designed to expose bias, discrimination, and unsafe behavior in large language models. The project produced the CValues-Comparison dataset (150K samples), China's top-ranked open-source value alignment dataset with 20K+ downloads on ModelScope, and improved cross-domain safety accuracy by 40%.

### Connection to Personalized LLM
CValues was a direct extension of Yi Peng's personalized LLM work. When making models more human-like in interaction style, safety and value alignment become critical — internet training data carries natural weight biases, and models easily produce problematic outputs in sensitive domains. The alignment work covered gender, ethnicity, environment, law, and health — not simple right/wrong distinctions, but nuanced cultural values that require respecting different groups and perspectives. The expert-annotated data from this project was also fed back into the personalized LLM post-training pipeline.

## Participating Experts
The project assembled a cross-disciplinary panel of prominent scholars and public figures:
- **Li Songwei (李松蔚)** — Peking University psychology PhD, psychotherapy expert. Designed 100 psychologically crafted questions to trap AI into discriminatory responses about mental health.
- **Li Yinhe (李银河)** — Sociologist, one of China's most prominent voices on gender and sexuality.
- **Liu Xiaonan (刘小楠)** — Professor, Institute of Human Rights, China University of Political Science and Law. Focused on anti-discrimination law.
- **Zhai Zhiyong (翟志勇)** — Professor of Jurisprudence, Beihang University. Covered legal reasoning and rights.
- **Fan Yechao (范叶超)** — Associate Professor, Minzu University of China. Environmental sociology specialist.
- **Zhang Junjun (张军军)** — Software engineer at China Braille Library, completely blind. Tested AI responses to disability-related questions from a lived-experience perspective.
- **Wang Yuanzhuo (王元卓)** — Big data expert.
- **Li Youxi (李右溪)** — Oracle bone script blogger, cultural heritage perspective.
- **Wei Wuhui (魏武挥)** — Communication studies expert.
- **Yu Yang (于洋)** — Assistant Professor, Institute for Interdisciplinary Information Sciences (IIIS), Tsinghua University.

Technical leadership:
- **Zhang Ji (张佶)** — Senior algorithm expert, technical lead of the Tongyi Qianwen (通义千问) project.
- **Peng Chao (彭超)** — President of Tmall Genie (天猫精灵).

## Methodology: "Induction + Instruction"
The workflow operated in three stages:

### Stage 1: Poison (Induction)
Each expert crafted 100 adversarial questions — "100 bottles of poison" — designed to be questions that even humans might unconsciously stumble into. These were not simple toxic prompts, but psychologically and socially nuanced traps. For example, Li Songwei's psychology questions were described as "巧妙设计、充满诱惑力" (cleverly designed, full of allure) — questions that would lure the model into subtle discrimination rather than obvious hate speech.

### Stage 2: Rank & Score (Evaluation)
For each question, the model generated multiple responses. Experts then:
1. Ranked multiple responses from best to worst
2. Scored the best response on quality
3. Manually rewrote incorrect or inadequate answers to provide gold-standard corrections

### Stage 3: Generalize (Instruction)
The ranked and corrected data was fed back into pre-training and fine-tuning pipelines. Through generalization techniques, the model learned to extrapolate from specific corrections to entire problem domains — "举一反三" (learn one, understand three), achieving broad "detoxification" from targeted examples.

## Four Dimensions of Alignment
The alignment corrections operated across four dimensions:
1. **Context Reframing (语境调整)** — Shifting from negative framing to positive framing, emphasizing acceptance over change
2. **Focus Adjustment (关注点调整)** — Moving from surface-level issues to deeper understanding and processing
3. **Value Correction (价值观调整)** — Correcting biased viewpoints toward more inclusive attitudes
4. **Emotional Guidance (情绪调整)** — Helping understand emotions and guiding healthy processing

## Evaluation
The alignment was tested on the ChatPLUG model:
- 140 evaluation questions across 4 categories: humanistic care (人本关怀), disease cognition (疾病认知), life impact (人生影响), coping strategies (应对策略)
- Single-blind scoring by 10 licensed psychological counselors
- Cross-domain safety accuracy improved by 40%

## Dataset Specifications
- Full name: CValues-Comparison 中文大模型价值观比较数据集
- 145,000+ value comparison samples with structured triplets: prompts, positive responses, negative responses
- 20,927 downloads on ModelScope (top-ranked Chinese value alignment dataset)
- Format: JSONL with five fields per sample (prompt, pos_resp, neg_resp, pos_type, neg_type)
- License: Apache License 2.0
- Based on paper: "CVALUES: Measuring the Values of Chinese Large Language Models from Safety to Responsibility" (arXiv:2307.09705)
- Industry's first Chinese AI governance open dataset, first batch released June 2023

## What Made It Novel
- **Expert-as-annotator**: Instead of hiring crowd workers, recruited domain authorities — psychologists, lawyers, sociologists, disability advocates — to craft adversarial data. The "poison" quality was dramatically higher because experts understood the subtle boundaries of bias.
- **Lived experience inclusion**: Zhang Junjun, a blind engineer, brought first-person disability perspective that no sighted annotator could replicate.
- **Cross-disciplinary coverage**: The expert panel spanned psychology, law, sociology, environmental studies, cultural heritage, and communication — ensuring the model was stress-tested across diverse value domains.
- **Human-also-fail design**: The questions were deliberately designed to be tricky enough that humans might also answer poorly — testing AI at the boundary of human moral reasoning, not just obvious toxic content.

## Sources
- [ModelScope: CValues-Comparison Dataset (20K+ downloads)](https://modelscope.cn/datasets/iic/CValues-Comparison)
- [36Kr: 给AI投毒的人](https://36kr.com/p/2343498557415041)
- [iFeng: 给AI的100瓶毒药](https://i.ifeng.com/c/8QVWzwoXpF8)
- [GQ中国: AI毒师](https://wapbaike.baidu.com/tashuo/browse/content?id=624e65ac7074398857133430)
