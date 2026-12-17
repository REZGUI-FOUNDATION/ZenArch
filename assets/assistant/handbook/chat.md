# The chat (الشات)

The chat is where the person talks to the assistant. It sits above every tab, so it is always there. Its title is **Chat** (الشات). It can be opened, minimized (**Minimize the chat**) or shown on the full page (**Chat on the full page**).

## Talking to the assistant
Type in the box **Tell your assistant what to do** (قل لمساعدك ماذا يفعل). **Enter** sends. **Shift+Enter** makes a new line. The assistant answers in the language the person writes in.
Also asked: how do i talk to it, where do i type, وين أكتب، كيف أكلم المساعد.

## Chats and new chats
The menu **Chats** (المحادثات) lists the chats. **New chat** (محادثة جديدة) starts a fresh conversation. **New Claude Code session** (جلسة Claude Code جديدة) starts a Claude Code session; it needs Claude Code connected first (see the connect page).

## The model pill and the model menu
In the top bar a small pill shows who answers, for example "Ollama, connected" (متصل). It can also say "not answering" (لا يردّ), "needs a key" (يحتاج مفتاحًا) or **Connect a model** (وصّل نموذجًا). Pressing it opens the connect screen (see the connect page). Under the chat box a menu picks who answers and the **Model** (النموذج): **Default** (الافتراضي) or Automatic (تلقائي), and for Claude chats **Effort** (قوة التفكير). **Add or edit gateways** (أضف بوابات أو عدّلها) is in that menu.

## The assistant does not answer or reply
Also asked: why does it not answer, it is not replying, no reply, it is stuck, ليش ما يرد علي، ما يجاوب، علق، لا يرد.
Look at the pill in the top bar first.
- "not answering": the gateway stopped. Start it again, or pick another gateway. The code is ZEN-CHAT-01.
- "needs a key" or the key was refused: enter the key again (ZEN-CHAT-02).
- The model took too long (ZEN-CHAT-05) or its limit is reached (ZEN-CHAT-04): wait, or choose another model.
Give the person the code from the error. Then offer the button with zenarch_suggest. Do not guess the cause. The list of codes is on the problem codes page.

## Stopping a reply
While a reply is slow, the person can stop it and try again (the page says "Keep waiting, or stop and try again"). This is not the same as **Stop everything** (أوقف كل شيء) in the top bar, which denies every waiting request. See the modes page.
