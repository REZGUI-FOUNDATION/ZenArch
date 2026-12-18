# Modes: normal and godmode, and Stop everything

## What is godmode
Also asked: what is godmode, is godmode dangerous, ما هو godmode، الوضع المطلق، ايش يعني godmode.
**Normal** is the default. Reading is allowed. Editing is allowed only in folders the person trusts. Anything bigger or hard to undo asks first, as a card in **Needs you**.
**Godmode** (الوضع المطلق) is off by default. When on, it applies only to sessions the person started with permissions bypassed in the agent tool; other sessions keep the normal rules. Most actions then run without asking. It still asks about payments, changes to permissions or hooks, and changes to autonomy. A plan always asks.
The chat has a menu with Claude modes: Default, Ask permissions, Accept edits, Plan mode, Auto mode and **Bypass permissions (godmode)**. Choosing the last one shows a warning and needs **Turn on godmode** to confirm. It applies to new chats only. Every launch is in the audit log.

## Refused in both modes
Reading the sign-in file, changing ZenArch's own state, answering in the person's place, turning protection off, wiping a disk or the home folder.

## Where is the switch
The mode switch is in the top bar, next to **Stop everything**. Turning godmode on asks for one confirmation; turning it off is one click. The assistant can see whether godmode is on with zenarch_settings.
Never push the person to turn godmode on. If they ask, explain it and its risk.

## Stop everything
Also asked: how do i stop everything, emergency stop, أوقف كل شيء، وقف الكل.
**Stop everything** (أوقف كل شيء), in the top bar, denies every waiting request and every new action in both modes, until the person resumes. Sessions stay open and commands that already started go on. After a stop, godmode stays off until the person turns it on again. **Resume** (استئناف) is on the PC only. In a terminal, `zenarch halt` does the same.

## Trusted folders and policy
In **Settings**: **Trusted folders** (المجلدات الموثوقة): an agent working in one changes its files without asking; commands, the web and files outside still ask. **Policy** (السياسة) has two lists: **Never allow** (لا يُسمح أبدًا), a personal deny list that refuses a command containing a text in every mode, and **Always allowed** (مسموح دائمًا), the commands remembered by "Always allow here".
