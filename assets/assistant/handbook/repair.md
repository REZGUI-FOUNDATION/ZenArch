# Repair: how ZenArch fixes itself (الإصلاح)

ZenArch checks its own parts every 10 minutes, repairs what it safely can, and checks the result. It uses no model for this. The page for it is the **Health** page (الصحة); see the health page for what is on it.

## What it repairs alone
Also asked: does it fix itself, what does repair do, يصلح نفسه، إيش يسوي الإصلاح.
- Starting the server again after a crash.
- A new audit file after a cut line.
- A damaged settings file, put back in its safest form from the last good copy.
- A rebuilt search index.

## What it asks first
Anything outside ZenArch's own folder, a file that may hold a protection or the person's work, and every repair that did not ship with ZenArch itself. The person presses **Repair** (أصلِح) or **Not now** (ليس الآن). ZenArch then checks again, and puts back what it changed if the fault is still there.

## What it never does
Loosen a protection, delete a log, end a session, touch a key, or spend money.

## How to repair something
Also asked: how do i fix it, something is broken, how to repair, كيف أصلح، شي معطل، اصلح.
1. Read the state with the tool zenarch_health. It says which part is weak or broken and whether a repair waits.
2. Offer one button with zenarch_suggest: **repair** to run the repair, **open-health** to look first, or **restart** when the server itself is the problem.
3. The button is shown to the person. Nothing runs until they press it. Never say it was done.
In a terminal, `zenarch repair` shows what is wrong and what ZenArch would do, and `zenarch repair --yes` repairs.

## ZenArch signs its checks
ZenArch signs its own checks "ZenArch". Do not write a check result yourself: read zenarch_health and point to the Health page.
