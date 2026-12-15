# Board questions: phases 6 to 10

Choices the task files of phases 6 to 10 cannot make alone: anything that widens the server beyond `127.0.0.1`, sends data off the PC, stores a token, or touches the physical world. Each has lettered options and a recommendation. Write your letter (or your own answer) on the `Your answer:` line; the rows marked `board` in `tasks/phase-6.md` to `tasks/phase-10.md` wait for it. Design rows go on without an answer: a design note may sharpen the options.

## Phase 6: Field communications

## Q1. How does the phone reach the cockpit? (P6-003)
Rule 6: the server binds `127.0.0.1`; a wider binding must require authentication and be off by default. ROADMAP.md names two ways: the agent tool's native remote control, or a private network the user chooses.
- **A. A private network the user already runs (for example a VPN or a mesh network of their choice).** ZenArch adds a second listener only on the address the user picks, off by default, and a phone must be paired from the PC screen before it can sign in. (Recommended: no third party in the path that ZenArch adds, and the user keeps the choice.)
- B. Only the agent tool's native remote control. ZenArch adds no listener; decisions of other tools stay on the PC.
- C. A public tunnel service the user sets up. Not recommended: the cockpit becomes reachable from the internet.

Your answer: A. A private network the user already runs; a second listener on the address the user picks, off by default, a phone paired from the PC screen (board 15/12/2026, by its standing answer)

## Q2. What may a phone push carry? (P6-007)
A web push passes through the browser maker's push service, so it leaves the PC (rule 5). Push and the service worker may need a secure context (HTTPS) on a private-network address [TO VERIFY] in P6-002.
- **A. No content: "ZenArch needs you" and a count, opt-in per phone.** The card itself is read only in the cockpit. (Recommended: nothing about the work leaves the PC.)
- B. The card title, limited to S0 by the send gate, opt-in per phone.
- C. No push; the phone shows what is waiting only while the page is open.

Your answer: A. No content, only "ZenArch needs you" and a count, opt-in per phone (board 15/12/2026)

## Q3. May an official channel plugin store a bot token? (P6-023)
Rule 4 forbids code that asks for or stores API keys or tokens; the board amended it on 13/12/2026 for a loopback model gateway only. A Telegram bot needs a token, and its messages pass Telegram's servers.
- **A. A new amendment for chat channel tokens: opt-in, the token kept owner-only in the ZenArch home like the local gateway key, never logged or sent to the browser; the plugin runs isolated; the send gate lets only S0 and S1 out by default.** (Recommended: the roadmap names Telegram as the first channel, with the same limits as the 13/12 amendment.)
- B. Channel plugins stay community plugins outside this repository; the core ships only the channel contract (P6-022) and a fake channel for tests.
- C. No chat channel in phase 6; the phone web UI only.

Your answer: A. Rule 4 amended for chat channel tokens, with the limits above (board 15/12/2026; AGENTS.md rule 4)

## Q4. Who may reach an incoming webhook? (P6-042)
An incoming webhook is an event: it never acts by itself (ENTITY-MODEL section 3).
- **A. Loopback, and the private-network listener of Q1 when it is on; one token per hook; off until the human adds a hook.** (Recommended: same reach as the cockpit, nothing new on the internet.)
- B. Also a public tunnel the user sets up, with the per-hook token.
- C. Loopback only.

Your answer: A. Loopback, and the private-network listener of Q1 when it is on; one token per hook; off until the human adds a hook (board 15/12/2026, by its standing answer)

## Q5. May ZenArch send outgoing webhooks? (P6-043)
An outgoing webhook sends data off the PC: it is an action through the policy engine and the send gate.
- **A. Yes, to destinations the human adds one by one; every send is L2 until an autonomy rule allows it; the send gate ceiling is S1.** (Recommended: useful for chat tools that only take webhooks, and each destination is the human's choice.)
- B. Yes, but every send asks, whatever the autonomy rules say.
- C. No outgoing webhooks in the official bundle.

Your answer: A. Only to destinations the human adds one by one, L2 until an autonomy rule allows it, send gate ceiling S1 (board 15/12/2026)

## Q6. Who sorts a capture into a project? (P6-065)
ZenArch ships no model (intent list: no built-in models). A capture is S2 by default (P4-029).
- **A. The human picks the project; ZenArch suggests one by plain rules (the project open last, a rule per link domain or folder).** (Recommended: no model, no data sent.)
- B. The lead session sorts it, as a task through the policy engine.
- C. The local model gateway suggests a project, when the user turned it on.

Your answer: A. The human picks the project; ZenArch suggests one by plain rules (board 15/12/2026, by its standing answer)

## Phase 7: Chain of command and orchestra

## Q7. May a lead delegate further down without asking? (P7-004)
Phase 3 allows one level only (P3-031). The exit condition of phase 7 asks for three levels. Each lead counts against the lead cap (P3-064).
- **A. A depth limit of three levels, fixed in the core; the first delegation below the first level asks the human once per task (L2), then the autonomy rules decide.** (Recommended: the human sees the tree grow once, and the cap still holds.)
- B. Three levels; the autonomy rules decide from the start.
- C. Every delegation below the first level asks.

Your answer: A. A depth limit of three levels, fixed in the core; the first delegation below the first level asks the human once per task (L2), then the autonomy rules decide (board 15/12/2026, by its standing answer)

## Q8. Who reviews work before "done"? (P7-022)
The done gate already refuses "done" with no proof (P3-059). A review adds a second look.
- **A. The model-free checks always run; then a session that did not do the work reviews, and the human sees both verdicts.** (Recommended: independent, and no model inside ZenArch.)
- B. The model-free checks only.
- C. The human reviews every task.

Your answer: A. The model-free checks always run; then a session that did not do the work reviews, and the human sees both verdicts (board 15/12/2026, by its standing answer)

## Q9. Where may the orchestra lead route work? (P7-044)
Rule 4 and its amendment of 13/12/2026 allow model gateways on loopback only, and never change the agent tools' settings.
- **A. To the user's interactive agent sessions and to the saved loopback gateways only; remote gateways stay community plugins.** (Recommended: no new key and no new host.)
- B. Also remote gateways with the user's own key, after a new amendment to rule 4.
- C. No routing: the Models tab only shows.

Your answer: A. To the user's interactive agent sessions and to the saved loopback gateways only; remote gateways stay community plugins (board 15/12/2026, by its standing answer)

## Q10. May ZenArch run a compensation step by itself? (P7-063)
Today the undo line is shown, never run (P3-060).
- **A. Never by itself: after a failed step, each compensation is proposed as an action card at its own risk level, in reverse order.** (Recommended: same rule as the undo line.)
- B. By itself for L0 and L1 compensations; the rest asks.
- C. Never run; only shown.

Your answer: A. Never by itself: after a failed step, each compensation is proposed as an action card at its own risk level, in reverse order (board 15/12/2026, by its standing answer)

## Q27. How does an approved git compensation run? (P7-063)
Written by the phase 7 run on 15/12/2026. Q10 says each compensation runs only after the human approves it. A git compensation is a shell line (`git revert` or `git restore`), and no action kind of ZenArch runs a shell line.
- **A. Shown to copy, like the undo line (P3-060); the human runs it and marks the card "handled".** (Recommended: it adds no new power.)
- B. A new action kind `run-shell` at L3, run by ZenArch in the task's folder after the approval.
- C. Sent to the task's lead session as a message, for the lead to run.

Your answer: [TO COMPLETE] (until then, the build follows A)

## Phase 8: Headquarters and marketplace

## Q11. Where do the Second Brain notes live? (P8-003)
- **A. In a folder the user picks (for example an existing Obsidian vault); ZenArch writes only in its own subfolder and reads the rest only when asked.** (Recommended: the user's notes stay theirs, in a format they can open elsewhere.)
- B. Inside the ZenArch home only.
- C. Both: the ZenArch home by default, a vault folder as an option.

Your answer: A. A folder the user picks; ZenArch writes only in its own subfolder (board 15/12/2026, by its standing answer)

## Q12. What may "self-learning" do? (P8-007)
ZenArch ships no model (intent list). Learning here means rules over the journal and the audit.
- **A. Propose only: a card such as "you always allow this here: make it a rule?"; nothing changes until the human accepts, and every accepted change has one-click undo.** (Recommended: the system never grants itself a permission, phase 4 exit condition.)
- B. The lead session writes memory notes through actions; proposals as in A.
- C. No self-learning in phase 8.

Your answer: A. Propose only; nothing changes until the human accepts; one-click undo (board 15/12/2026, by its standing answer)

## Q13. How does the Radar look for new tools? (P8-022)
The Radar fetches from the internet, so it leaves the PC (rule 5), even if it sends nothing about the user.
- **A. Off by default; the human starts a scan; only the sources on a list the human edits; nothing about the user is sent.** (Recommended.)
- B. A scheduled scan once a week, same source list, opt-in.
- C. No Radar in the official bundle; a community plugin.

Your answer: A. Off by default; the human starts each scan; only the sources on the human's list; nothing about the user is sent (board 15/12/2026, by its standing answer)

## Q14. Where does the plugin registry live? (P8-043)
Popularity may use voluntary signals only (ROADMAP.md, plugin adoption path), so the registry cannot count installs silently.
- **A. An index file in a public Git repository of the project, read on demand; entries added by pull request; no account and no tracking.** (Recommended: no server to run, reviewable history.)
- B. A hosted registry service.
- C. The npm registry search, with a keyword.

Your answer: A. An index file in a public Git repository of the project, read on demand, entries added by pull request, no account and no tracking; the repository's name stays with the board (board 15/12/2026, by its standing answer)

## Q15. May a plugin add its own cards to the screen? (P8-046)
The page has a strict Content Security Policy today.
- **A. Yes, as declarative cards (a fixed set of elements in JSON) that the core draws; no plugin script runs in the page.** (Recommended.)
- B. Yes, in a sandboxed frame per plugin.
- C. No plugin cards.

Your answer: A. Yes, as declarative cards (a fixed set of elements in JSON) that the core draws; no plugin script runs in the page (board 15/12/2026, by its standing answer)

## Q26. Which ready-made profiles ship first? (P8-064)
Written by the phase 8 run on 15/12/2026, after Q16 to Q25 were taken. A profile never lowers a floor, never touches the deny lists and holds no secret ([P8-060](P8-060-profiles.md)).
- **A. Three: "Careful" (everything asks; the wizard offers it first), "Solo developer" (file edits in trusted projects run alone), "Agent company" (adds the agent company view, everything else asks).** (Recommended: each one is small, tested, and safe by default.)
- B. A. plus a "Home observer" profile now, read only, ahead of phase 9.
- C. No ready-made profile; users write their own.

Your answer: A. Three: Careful, Solo developer, Agent company (board 15/12/2026, by its standing answer)

## Phase 9: Life, business and the physical world

## Q16. Where does the life dashboard read mail and calendar? (P9-002, P9-003)
"Local only" (ROADMAP.md) and rule 4: ZenArch never stores a password.
- **A. From files or stores that already exist on the PC (for example calendar files the user exports or a mail app's local data, [TO VERIFY] which formats), and through the user's connected agent tool's own connectors, under the policy engine.** (Recommended: no password in ZenArch.)
- B. A community plugin that signs in with the user's own credentials.
- C. Calendar and reminders only; no mail in phase 9.

Your answer: A. From files or stores that already exist on the PC, and through the user's connected agent tool's own connectors, under the policy engine (board 15/12/2026, by its standing answer)

## Q17. How is speech turned into text? (P9-022)
No built-in models in the core. Some browser speech services send audio to a server [TO VERIFY] per browser.
- **A. A local speech plugin the user installs, isolated, off by default; the browser's speech service only where it is shown to stay on the device.** (Recommended: local first.)
- B. The browser's speech service, with a clear notice.
- C. No voice in phase 9; type only.

Your answer: A. A local speech plugin the user installs, isolated, off by default; the browser's speech service only where it is shown to stay on the device (board 15/12/2026, by its standing answer)

## Q18. Which browser and computer actions are never allowed from a model? (P9-043)
- **A. L4 (never): typing a password or payment details, changing account security settings, and every deny-list case. L3 (approval with the effect shown): payments, purchases, sending messages, submitting forms with personal data.** (Recommended.)
- B. Everything except reading is L3.
- C. Follow the connected tool's own rules only.

Your answer: A. L4 (never): typing a password or payment details, changing account security settings, and every deny-list case. L3 (approval with the effect shown): payments, purchases, sending messages, submitting forms with personal data (board 15/12/2026, by its standing answer)

## Q19. Which device control is safety-critical (L4)? (P9-063)
The entity model leaves safety-critical control to the device's own safety system.
- **A. L4: disabling, overriding or changing any safety function (alarms, smoke or gas detectors, interlocks, limits), any motion of a vehicle or machine, and anything the device's own safety system guards. L3 with approval: ordinary actions within the device's own limits (a light, a thermostat set point, opening a door).** (Recommended: matches the L3 examples of ENTITY-MODEL section 4.)
- B. All device actions are L4 in phase 9; observe only.
- C. The user marks each device action as L3 or L4.

Your answer: A. L4: disabling, overriding or changing any safety function, any motion of a vehicle or machine, and anything the device's own safety system guards; L3 with approval: ordinary actions within the device's own limits (board 15/12/2026, by its standing answer)

## Q20. How far may a device plugin reach? (P9-064)
The REST bridge of phase 5 polls loopback only (Q8 of phases 4 and 5).
- **A. Loopback, and one hub on the local network that the user names (for example a home hub); no vendor cloud account.** (Recommended: the home stays local.)
- B. Also the vendor's cloud service with the user's own token, after an amendment to rule 4.
- C. Loopback only.

Note (run `phase-9-10`, 15/12/2026): a home hub usually needs a token, which rule 4 forbids storing, so the standing answer does not cover this question; P9-064 waits. See [P9-061](P9-061-device-family.md).

Your answer:

## Phase 10: Scale

## Q21. How do two devices sync? (P10-005)
Only ciphertext may leave a device (rule 5).
- **A. Directly between the devices, over the private network of Q1; no relay.** (Recommended: no service to run, nothing stored elsewhere.)
- B. Through a relay the user hosts, which sees only ciphertext.
- C. Through a relay run by the project. Not recommended: a service to run, and metadata in one place.

Your answer:

## Q22. Should the single-file binary be signed? (P10-023)
Signing on Windows and macOS needs certificates and developer accounts [TO VERIFY] their cost and terms.
- **A. Sign and notarise with project accounts the board opens; checksums published as well.** (Recommended: fewer warnings for non-technical users.)
- B. Unsigned, with published checksums and the warnings explained.
- C. No binary; npm and the installers only.

Your answer:

## Q23. What does multi-approval require by default? (P10-043)
- **A. When more than one human has the approver role, L3 needs two approvers and L2 one; the owner may raise this per kind of action, never below one.** (Recommended.)
- B. One approver always, until the owner sets a rule.
- C. Two approvers for every L2 and L3 action.

Your answer: A. When more than one human has the approver role, L3 needs two approvers and L2 one; the owner may raise this per kind of action, never below one (board 15/12/2026, by its standing answer)

## Q24. May the cockpit send commands to an edge node? (P10-062)
- **A. Not in phase 10: edge nodes report only; commands come later, after a design of their own.** (Recommended: the control plane stays in one place while the data plane is proven.)
- B. Yes, signed, after the cockpit's policy engine, audited on both sides.
- C. Yes, and the node also checks its own local policy.

Your answer: A. Not in phase 10: edge nodes report only; commands come later, after a design of their own (board 15/12/2026, by its standing answer)

## Q25. What is the enterprise edition? (no rows yet)
ROADMAP.md: the core stays MIT; paid offers, if any, are optional services or add-ons, never a locked core. [TO COMPLETE] by the board.
- **A. Decide after many humans (M10-C) is built; no rows until then.** (Recommended: the needs will be clearer.)
- B. Services only (support, hosting); no enterprise code in this repository.
- C. A separate add-on package in another repository.

Your answer:
