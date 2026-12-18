# Connecting an assistant (ربط مساعد)

ZenArch is useless without an assistant, so connecting is the first screen. Its title is **Who do you want to talk to?** (مع من تريد أن تتكلم؟). It can also be opened later from **Settings** with the button **Connect a model** (وصّل نموذجًا).

## How to connect a local model
Also asked: how do i connect my ollama, link ollama, how to connect lm studio, connect a model, ربط أولاما، كيف أربط النموذج، وصّل نموذج.
1. ZenArch searches this computer by itself for local gateways: OmniRoute, FreeLLMAPI, Ollama and LM Studio. The person types nothing.
2. Each gateway is a tile with a dot: **ready** (جاهز), **needs a key** (يحتاج مفتاحًا), **has an error** (فيه خطأ) or **not found** (غير موجود).
3. The person presses the one big button **Start with X** (ابدأ مع X). If the gateway is not found, the button says **Choose one** (اختر واحدًا).
4. ZenArch picks the model by itself, says hello with a real message, runs its own check and shows the steps.
The person can also press **Look around first, without a model** (ألقِ نظرة أولًا بلا نموذج).

## Ollama is not found
Also asked: ollama not found, ollama is not detected, اولاما غير موجود.
The tile says Ollama is not on the computer. Ollama is free and needs no key and no account. The tile has a button to open its page. After it is installed and running, press **Search again** (ابحث مرة أخرى).

## A key is needed
Also asked: where do i put the key, it asks for a key, وين أحط المفتاح، يطلب مفتاح.
If a gateway needs a key, ZenArch asks once: **Paste the key** (الصق المفتاح) and **Use this key** (استخدم هذا المفتاح). The key stays on this computer in ZenArch's folder. The page does not keep it, and it is never shown again. See the privacy page.

## Another address
Under **Other ways** (طرق أخرى) the person can type **Another address** (عنوان آخر) and press **Connect** (اتصل). Only an address on this computer works.

## Claude Code
**Claude Code** has its own tile. **Connect Claude Code** (اربط Claude Code) adds a few lines to Claude Code's settings. ZenArch shows the change first, makes a backup, and the change can be undone. In a terminal the same is `zenarch setup`.

## The model
The model is **Automatic** (تلقائي) by default. The menu under the chat box also offers other choices; see the chat page.

## If the connection fails
Also asked: connection failed, cannot connect, فشل الاتصال، ما يتصل.
Say the error's code (for example ZEN-CHAT-01) and point to **Search again**. Do not guess the cause. If the gateway stops later, ZenArch says so and offers another one that answers.
