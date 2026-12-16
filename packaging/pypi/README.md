# ZenArch

One local screen above all your AI agents: see every Claude Code session, answer permission requests, hand out tasks, and stop everything with one button. Free, MIT, no account, no API key, no telemetry.

```
pipx run zenarch demo     # fake data, live
uvx zenarch demo          # the same with uv
pip install zenarch       # then: zenarch
```

**What this package is.** ZenArch is a Node.js program, published on npm as [`zenarch`](https://www.npmjs.com/package/zenarch). This Python package is its launcher. On the first run it installs ZenArch of the same version with `npm install -g` and says so, then it runs it with your arguments. It needs Node.js 24 or newer, and it never replaces a newer ZenArch.

To remove it: `zenarch uninstall --yes`, then `npm uninstall -g zenarch` and `pip uninstall zenarch`.

ZenArch is a public preview. Guide, privacy page and source: [github.com/REZGUI-FOUNDATION/ZenArch](https://github.com/REZGUI-FOUNDATION/ZenArch).
