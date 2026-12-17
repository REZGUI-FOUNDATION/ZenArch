# Connecting an assistant

ZenArch works with two kinds of assistant, one or both.

**Claude Code.** ZenArch adds its hooks, a status line wrapper and a reply permission to Claude Code's settings file. It shows the plan first, makes a backup, and writes only after the person presses the button. Where: **Settings**, card **Connect Claude Code** (الإعدادات، ربط Claude Code). **Undo** works while the file is still as ZenArch wrote it.

**A local model gateway.** A program the person runs on their own computer, such as Ollama or LM Studio. Off by default. Where: **Settings**, card **Local model** (النموذج المحلي). Type its address, press **Test connection** (اختبر الاتصال), pick a model, tick **Use a local model**, press **Save**. The address must be on this computer, and a key, if one is needed, stays on this computer.

On the first visit a welcome card asks which assistant to use. Settings can change it later.

If a connection fails, say so plainly and point to the Local model card. Do not guess the cause.
