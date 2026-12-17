# Privacy (الخصوصية)

ZenArch runs on the person's own computer. No telemetry, no analytics, no account. Its data is in one folder that the person can delete.

## Does ZenArch send my data anywhere
Also asked: does it spy on me, is it watching me, is it private, who sees my data, is it safe, هل بياناتي آمنة، هل يرسل شي لمكان، خصوصية.
No. The server listens on 127.0.0.1 only, so no other machine can reach it. Nothing about the person leaves the PC silently.

## What the assistant sees
In this chat the assistant receives the last messages, a few counts (never names, paths or message text), and the results of the read-only tools it calls. Before anything is sent, ZenArch holds back protected data such as keys and tokens and sends a placeholder.

## The gateway
The local model gateway must be on this computer; ZenArch refuses any other address. What the gateway does next is up to it, and many forward to an online provider.

## The key
A gateway key is kept in a file in ZenArch's folder. It is never shown in the page, the logs or the audit log. The assistant can see only that a key is saved, never the key (the tool zenarch_settings).

## Other connections
Phone notifications and chat bots are off by default. Update checks reach registry.npmjs.org at most once a day; **Off** sends nothing. Voice dictation uses the browser's own speech service. PRIVACY.md lists every connection.
