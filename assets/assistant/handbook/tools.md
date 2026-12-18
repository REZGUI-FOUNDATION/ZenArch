# Tools already on this computer (الأدوات)

ZenArch can find the agent tools the person already installed, such as Claude Code, an agent company like Paperclip (with its companies), or OpenClaw.
Also asked: how do i add a tool, find my tools, اضيف اداة، وين الادوات.

Where: the **network map** on the Command page, button **+** (إضافة أداة). It offers three things:
- **Search this computer** (ابحث في هذا الجهاز): looks at known local addresses, commands on the PATH and each tool's own folder. It reads names and counts only and connects nothing by itself. Each tool gets a state: Ready (جاهزة), Needs something (تحتاج شيئًا), Error (خطأ), Connected or Not found. **Connect** (اتصال) links one; **Hide** (أخفِ) removes it from the list.
- **Add by hand** (أضف بيدك): type a local address such as http://127.0.0.1:3100, or the whole path of the tool's folder. ZenArch checks it at once.
- **Install a tool** (ثبّت أداة): each step shows its exact command and asks before it runs. In Settings, **Install helpers** (مساعدو التثبيت) does the same with tests at the end, and undoes what it did if they fail.

In the terminal: `zenarch tools`.
A tool marked "found, not supported yet" has no adapter: say so, do not promise it works. If a running tool is not found, suggest Add by hand. If the search stops, the code is ZEN-CONN-04.
