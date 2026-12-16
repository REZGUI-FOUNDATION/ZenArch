# Chat channels and the bots lead

A chat channel lets you answer ZenArch from a chat app on your phone. The first one is Telegram. Designs: [P6-020 chat channel](design/P6-020-chat-channel.md) and [P6-021 bots lead](design/P6-021-bots-lead.md) (milestone M6-B).

## The contract
A channel is an `adapter-bot` plugin that does two things and nothing else (`src/core/channel.ts`):
- **In:** it emits a `channel.message` event for each message it receives: the channel name, the service's own chat and sender ids, the text (at most 2000 characters) and the time. An event never acts.
- **Out:** it sends only what the core hands it. A message out is the action `channel.send` (kind `send-message`, level L2) through the policy engine and the audit log, then the send gate for the destination `channel:<name>` (ceiling S1), and only then the event that the plugin sends. A plugin never decides, never reads a decision file and never sends on its own.

## Pairing a chat
A chat counts only after you pair it. You show a code on the PC (the one in Settings, Phone); you send that code to the bot; the first message that is the code pairs that chat (`control/chats.json`, which keeps a hash of the chat id, never the id). You can revoke a chat at any time. A message from a chat that is not paired is dropped, with one audit line `channel.unpaired` per chat per hour.

## What you can do from a chat
- **Notice (designed, not sent yet in 0.2):** when something needs you, one message to each paired chat: how many wait, and for each new decision a 6-letter reference and a short title. The title goes through the send gate: above S1 it is replaced by "held back". It never holds a command, a path, a diff or a session id.
- **Answer:** `allow REF` or `deny REF reason`. ZenArch maps the reference to the decision and writes the same signed answer as the cockpit, with the source `chat:<chat id>` and the channel in the audit line. Anything else gets a one-line help.
- **Never L3.** A decision with a hard-to-undo effect is not answered from a chat; the reply says to open the cockpit.
- **Free text** is not a command. It is journaled for the inbox as a message from that chat (the chat name and label, never the text) and, only if you turned forwarding on, goes to the bots lead.

## What leaves the PC
- A message to a chat goes to the chat service (for Telegram, `api.telegram.org`), so the service sees it. The send gate lets out only S0 and S1 by default. A held title is replaced; nothing above S1 is sent.
- The bot token is the one secret a channel keeps: the one you save yourself (`zenarch telegram token`, read from standard input). It is stored owner-only in the ZenArch home, left out of backups, never logged, never journaled and never sent to the browser. Off by default: with no token nothing is polled.
- Telegram is reached by long polling, so nothing from outside connects to your PC.

## The bots lead
One agent you mark to lead the bots, at most one at a time, and it must already carry a "may lead" mark. It is not ZenArch. The mark gives it chat messages, never a permission.
- **Forwarding** of free-text messages to it is off by default and is a separate switch, human only. A message reaches the lead's live session after the send gate for `agent-session` (ceiling S2), framed as untrusted text.
- **What it may do:** read the messages it was given (L0, allowed); reply in a paired chat with `channel.send` (L2, asks unless an autonomy rule for that agent allows it); make a task (as the autonomy rules say). It can never answer a decision, pair or revoke a chat or a phone, or change marks or autonomy: those are human only. Everything it does carries its own source, so the audit log shows it.

## Where it is tested
`test/channel-decision.test.ts` (a decision answered from a fake channel, an unpaired chat dropped), `test/channel-forward.test.ts`, `test/channel-inbox.test.ts` and `test/telegram-plugin.test.ts` (a fake Bot API). A real Telegram account has not been used: that is a live check.
