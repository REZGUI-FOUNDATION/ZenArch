# Phase 1: Operations picture (0.1.0 public preview)

Phase 1 (parts 1.1 to 1.10) is built. This file holds the 0.1.0 release steps and what the board's test found. Rules and columns: [README.md](README.md).

## Release 0.1.0 ([#111](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/111))

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-001 | Board test of the 0.1.0 package on Windows | test | ✅ done | board | - | #111 |
| P1-002 | Final yes from the board to publish 0.1.0 | design | 🙋 board | board | P1-015 | #111 |
| P1-003 | Publish to npm, tag v0.1.0, GitHub Release | chore | 🙋 board | board | P1-002 | #111 |
| P1-004 | Seven days of real use (phase 1 exit condition), frictions filed as issues | test | 🙋 board | board | P1-003 | ROADMAP.md |

## One-click open ([#169](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/169))

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-010 | `zenarch` starts in the background, `zenarch stop`, logs | feat | ✅ done | any | - | #170 |
| P1-011 | Short one-line messages, English by default, `ZENARCH_LANG=ar` | feat | ✅ done | any | - | #171, #173 |
| P1-012 | Desktop and Start menu icon, `zenarch shortcut on/off` | feat | ✅ done | any | - | #172 |
| P1-013 | Autostart at login on by default, no console window on Windows | feat | ✅ done | any | - | #174 |
| P1-014 | A failed start from the icon shows the reason in the browser | bug | ✅ done | any | - | #175 |
| P1-015 | Docs for the one-click open (README, README.ar, docs) | docs | 🟢 ready | any | P1-012 | #181 |
| P1-016 | macOS: brand icon for ZenArch.app (.icns) | feat | 🟢 ready | any | P1-012 | #182 |
| P1-017 | Live check of the Linux .desktop icon and autostart | test | 🟢 ready | day | P1-012 | #172 |
| P1-018 | Live check of the macOS app and autostart | test | 🟢 ready | day | P1-016 | #172 |
| P1-019 | The icon start shows a taskbar button for about a second: hide it fully on Windows | bug | 🎨 design | day | P1-012 | #172 |
| P1-020 | Live check after a real Windows login: the cockpit answers, no window | test | 🙋 board | board | P1-013 | #174 |

## Chat

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P1-030 | Local model chat replies in the language of the message | feat | ✅ done | any | - | #176 |
| P1-031 | Chat window that feels like a full chat app: 2-3 board questions and two mockups first | design | 🙋 board | board | - | - |
| P1-032 | Build the chosen chat window design (split into rows after P1-031) | feat | 🎨 design | any | P1-031 | - |
