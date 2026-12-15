# Board questions: phases 6 to 10

Choices the task files of phases 6 to 10 cannot make alone: anything that widens the server beyond `127.0.0.1`, sends data off the PC, stores a token, or touches the physical world. Each has lettered options and a recommendation. Write your letter (or your own answer) on the `Your answer:` line; the rows marked `board` in `tasks/phase-6.md` to `tasks/phase-10.md` wait for it. Design rows go on without an answer: a design note may sharpen the options.

## Phase 6: Field communications

## Q1. How does the phone reach the cockpit? (P6-003)
Rule 6: the server binds `127.0.0.1`; a wider binding must require authentication and be off by default. ROADMAP.md names two ways: the agent tool's native remote control, or a private network the user chooses.
- **A. A private network the user already runs (for example a VPN or a mesh network of their choice).** ZenArch adds a second listener only on the address the user picks, off by default, and a phone must be paired from the PC screen before it can sign in. (Recommended: no third party in the path that ZenArch adds, and the user keeps the choice.)
- B. Only the agent tool's native remote control. ZenArch adds no listener; decisions of other tools stay on the PC.
- C. A public tunnel service the user sets up. Not recommended: the cockpit becomes reachable from the internet.

Your answer:

## Q2. What may a phone push carry? (P6-007)
A web push passes through the browser maker's push service, so it leaves the PC (rule 5). Push and the service worker may need a secure context (HTTPS) on a private-network address [TO VERIFY] in P6-002.
- **A. No content: "ZenArch needs you" and a count, opt-in per phone.** The card itself is read only in the cockpit. (Recommended: nothing about the work leaves the PC.)
- B. The card title, limited to S0 by the send gate, opt-in per phone.
- C. No push; the phone shows what is waiting only while the page is open.

Your answer:

## Q3. May an official channel plugin store a bot token? (P6-023)
Rule 4 forbids code that asks for or stores API keys or tokens; the board amended it on 13/12/2026 for a loopback model gateway only. A Telegram bot needs a token, and its messages pass Telegram's servers.
- **A. A new amendment for chat channel tokens: opt-in, the token kept owner-only in the ZenArch home like the local gateway key, never logged or sent to the browser; the plugin runs isolated; the send gate lets only S0 and S1 out by default.** (Recommended: the roadmap names Telegram as the first channel, with the same limits as the 13/12 amendment.)
- B. Channel plugins stay community plugins outside this repository; the core ships only the channel contract (P6-022) and a fake channel for tests.
- C. No chat channel in phase 6; the phone web UI only.

Your answer:

## Q4. Who may reach an incoming webhook? (P6-042)
An incoming webhook is an event: it never acts by itself (ENTITY-MODEL section 3).
- **A. Loopback, and the private-network listener of Q1 when it is on; one token per hook; off until the human adds a hook.** (Recommended: same reach as the cockpit, nothing new on the internet.)
- B. Also a public tunnel the user sets up, with the per-hook token.
- C. Loopback only.

Your answer:

## Q5. May ZenArch send outgoing webhooks? (P6-043)
An outgoing webhook sends data off the PC: it is an action through the policy engine and the send gate.
- **A. Yes, to destinations the human adds one by one; every send is L2 until an autonomy rule allows it; the send gate ceiling is S1.** (Recommended: useful for chat tools that only take webhooks, and each destination is the human's choice.)
- B. Yes, but every send asks, whatever the autonomy rules say.
- C. No outgoing webhooks in the official bundle.

Your answer:

## Q6. Who sorts a capture into a project? (P6-065)
ZenArch ships no model (intent list: no built-in models). A capture is S2 by default (P4-029).
- **A. The human picks the project; ZenArch suggests one by plain rules (the project open last, a rule per link domain or folder).** (Recommended: no model, no data sent.)
- B. The lead session sorts it, as a task through the policy engine.
- C. The local model gateway suggests a project, when the user turned it on.

Your answer:
