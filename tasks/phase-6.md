# Phase 6: Field communications (after 1.0)

The same cockpit on the phone, the first chat channel, webhooks, one inbox for every channel, a bots registry and capture. Scope and exit condition: [ROADMAP.md](../ROADMAP.md), phase 6. Milestones: [docs/roadmap/phase-6.md](../docs/roadmap/phase-6.md). Rules and columns: [README.md](README.md). Board questions: [BOARD_QUESTIONS_P6_P10.md](../docs/design/BOARD_QUESTIONS_P6_P10.md).

Exit condition: a full working day decided from the phone.

Rows are coarse: they are split again when phase 5 ends. A build row stays `design` until its design row is done. Rules that bind this phase: the server binds `127.0.0.1` and any wider binding needs authentication and is off by default (rule 6); nothing leaves the PC silently, and every send passes the send gate (rule 5, P4-028); no API key or token without a board amendment (rule 4); every request between plugins passes the bus, the policy engine and the audit log (rule 14). An incoming message or webhook is an event: it never acts by itself.

## A. Phone (M6-A)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-001 | Phone access: how the phone reaches the cockpit (a private network the user chooses, or the agent tool's native remote control), pairing a phone, sign-in, off by default | design | ✅ done | any | - | [design](../docs/design/P6-001-phone-access.md) |
| P6-002 | Installable web app and push: manifest, service worker, what a push may carry; whether a private-network address is a secure context for them [TO VERIFY] | design | ✅ done | any | - | [design](../docs/design/P6-002-web-app-push.md) |
| P6-003 | Server: a second listener on the address the user picks, off by default, phone sign-in required; the `127.0.0.1` listener unchanged (board Q1: A) | feat | ✅ done | any | P6-001, P6-012, P6-004 | [design](../docs/design/P6-001-phone-access.md) |
| P6-004 | Core: paired phones in the control state (pair with a code shown on the PC screen, list, revoke), human source only, audited | feat | ✅ done | any | P6-001, P5-011 | [design](../docs/design/P6-001-phone-access.md) |
| P6-005 | UI: phone layout of the cockpit: Needs you first, the decision card at full width; a bottom bar: Needs you, Command, Inbox, More (board 16/12/2026: A) | feat | 🟢 ready | any | P6-001, P2-044 | - |
| P6-006 | UI: web app manifest and a service worker that caches the UI shell only, never data | feat | ✅ done | any | P6-002 | [design](../docs/design/P6-002-web-app-push.md) |
| P6-007 | Push: one push when Needs you changes, its content limited by the send gate (board Q2: A) | feat | ✅ done | any | P6-002, P6-015, P4-028, P2-091 | [design](../docs/design/P6-002-web-app-push.md) |
| P6-008 | The attention manager on the phone: levels and quiet hours decide which push goes out | feat | 🟢 ready | any | P6-007, P2-092 | - |
| P6-009 | Test: a decision answered from a phone-size browser through the second listener, audited with the human source and the paired phone (milestone M6-A) | test | 🟢 ready | any | P6-003, P6-004, P6-005, P6-013 | - |
| P6-010 | Live check on a real phone: pair, install, answer a decision, revoke [TO VERIFY] which phone browsers to cover | test | 🙋 board | day | P6-009 | - |
| P6-011 | Docs: `docs/phone.md` (how the phone reaches the cockpit, what leaves the PC, how to revoke a phone) | docs | 🟢 ready | any | P6-009 | - |
| P6-012 | Core: phone settings in the control document `phone.json` (off by default, address, port), the pure private-address check against the PC's interfaces, human source only, audited | feat | ✅ done | any | P6-001 | [design](../docs/design/P6-001-phone-access.md) |
| P6-013 | Server: the `/pair` page and route on the second listener, the phone cookie, and the allow-list of phone writes | feat | ✅ done | any | P6-003, P6-004 | [design](../docs/design/P6-001-phone-access.md) |
| P6-014 | Server: phone access routes on `127.0.0.1` (settings, pairing code, list and revoke) and the phone listener control in `serve.ts`, with the pair route (P6-013) | feat | ✅ done | any | P6-012, P6-013 | [design](../docs/design/P6-001-phone-access.md) |
| P6-015 | Server: HTTPS on the second listener with a certificate and key the user already has (two file paths in `phone.json`), the phone cookie then `Secure` | feat | ✅ done | any | P6-003 | [design](../docs/design/P6-002-web-app-push.md) |
| P6-016 | Server: a paired phone answers a human step (`/api/tasks/step/answer` on the phone allow-list, source `phone:<id>`) | feat | ✅ done | any | P6-013 | [design](../docs/design/P6-001-phone-access.md) |
| P6-017 | UI: Settings, Phone: turn it on, pick the address, show a pairing code, list and revoke phones | feat | ✅ done | any | P6-014 | [design](../docs/design/P6-001-phone-access.md) |

## B. First chat channel (M6-B)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-020 | Chat channel: Telegram as the first example; its bot token and rule 4; what a message may carry; how a reply becomes an answer | design | ✅ done | any | - | [design](../docs/design/P6-020-chat-channel.md) |
| P6-021 | The bots lead: what it is (an agent the human marks to lead bots, never ZenArch itself), what it may do, at which risk levels | design | ✅ done | any | - | [design](../docs/design/P6-021-bots-lead.md) |
| P6-022 | Core: the channel contract of `adapter-bot` plugins: a message in is an event; a message out is an action through the policy engine and the send gate | feat | ✅ done | any | P6-020, P3-040, P4-028 | [design](../docs/design/P6-020-chat-channel.md) |
| P6-023 | Plugin: Telegram channel, isolated, its token kept like the local gateway key, never logged or sent to the browser (board Q3) | feat | ✅ done | any | P6-022, P6-028, P4-015 | [design](../docs/design/P6-020-chat-channel.md) |
| P6-024 | A decision answered from the channel: allow or deny from the paired chat only, human source and channel in the audit | feat | ✅ done | any | P6-022, P6-028, P6-029, P2-003 | [design](../docs/design/P6-020-chat-channel.md) |
| P6-025 | Core: the bots lead mark, human source only, audited, like the "may lead" mark | feat | ✅ done | any | P6-021, P3-025 | [design](../docs/design/P6-021-bots-lead.md) |
| P6-026 | Test: a decision answered from a fake channel; a reply from an unpaired chat refused and audited (milestone M6-B) | test | ✅ done | any | P6-024 | - |
| P6-027 | Docs: `docs/channels.md` (the contract, what leaves the PC, the bots lead) | docs | ✅ done | any | P6-026 | - |
| P6-028 | Core: paired chats in the control document `chats.json` (pair by a code shown on the PC, list, revoke), human source only, audited; an unpaired chat's message dropped and audited | feat | ✅ done | any | P6-020 | [design](../docs/design/P6-020-chat-channel.md) |
| P6-029 | Core: the notice text and the 6-letter decision references, the title passed through the send gate (pure) | feat | ✅ done | any | P6-020 | [design](../docs/design/P6-020-chat-channel.md) |
| P6-030 | Core: forward free-text chat messages to the bots lead, off by default, through the hand-off path of a live lead | feat | ✅ done | any | P6-021, P6-022, P3-032 | [design](../docs/design/P6-021-bots-lead.md) |

## C. One inbox (M6-C)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-040 | Webhooks: incoming (who may reach them, a token per hook, limits) and outgoing (destinations, send gate, risk level) | design | ✅ done | any | - | [design](../docs/design/P6-040-webhooks.md) |
| P6-041 | One inbox: which items (decisions, human steps, channel messages, webhooks, captures), their order, and read state in the control state | design | ✅ done | any | - | [design](../docs/design/P6-041-inbox.md) |
| P6-042 | Server: incoming webhook route, a token per hook, body and rate limits, secret redaction; reach beyond loopback as the board picks (Q4) | feat | ✅ done | any | P6-040, P6-048, P5-013 | [design](../docs/design/P6-040-webhooks.md) |
| P6-043 | Core: outgoing webhooks as actions through the policy engine and the send gate, audited (board Q5) | feat | ✅ done | any | P6-040, P3-040, P4-028 | [design](../docs/design/P6-040-webhooks.md) |
| P6-044 | Core: the inbox fold: one list from Needs you, human steps, channel messages and webhooks, read state in the control state (pure) | feat | ✅ done | any | P6-041, P2-041, P3-053 | [design](../docs/design/P6-041-inbox.md) |
| P6-045 | UI: the inbox view, with a filter by channel | feat | ✅ done | any | P6-044, P6-049 | [design](../docs/design/P6-041-inbox.md) |
| P6-046 | Test: one item from each channel lands once in the inbox (milestone M6-C) | test | ✅ done | any | P6-044, P6-024, P6-042 | - |
| P6-047 | Docs: `docs/webhooks.md` and the inbox | docs | ✅ done | any | P6-046 | - |
| P6-048 | Core: the connection kind `webhook`, and the pure redact-and-label of a webhook body (secret scanner, S2 or S3, cut at 16 KiB) | feat | ✅ done | any | P6-040 | [design](../docs/design/P6-040-webhooks.md) |
| P6-049 | Server: `GET /api/inbox` (filter by channel, titles through the send gate) and `POST /api/inbox/read` | feat | ✅ done | any | P6-044 | [design](../docs/design/P6-041-inbox.md) |
| P6-088 | Core: write the `channel.message` journal record when a paired chat's message arrives (the chat name and label, never the text), so chat messages reach the inbox | feat | ✅ done | any | P6-022, P6-044 | [design](../docs/design/P6-041-inbox.md) |

## D. Bots registry and capture (M6-D)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-060 | Bot profile format v1: name, channel, owner, capabilities, autonomy, risk ceiling; versioned like the plugin contract | design | ✅ done | any | - | [design](../docs/design/P6-060-bot-profile.md) |
| P6-061 | Universal capture: photo, link, voice file, screenshot; where it is stored; its sensitivity label; who sorts it into a project | design | ✅ done | any | - | [design](../docs/design/P6-061-capture.md) |
| P6-062 | Core: bot profiles in the control state, checked and audited; bots join the agent register | feat | ✅ done | any | P6-060, P6-069, P3-023 | [design](../docs/design/P6-060-bot-profile.md) |
| P6-063 | UI: the bots registry in the Agents tab | feat | ✅ done | any | P6-062, P6-072 | [design](../docs/design/P6-060-bot-profile.md) |
| P6-064 | Server: capture upload route (photo, screenshot, voice file, link), size limits, label S2, kept in the data home | feat | ✅ done | any | P6-061, P6-070, P4-029 | [design](../docs/design/P6-061-capture.md) |
| P6-065 | Core: sort a capture into a project by the rule the board picks (Q6) | feat | ✅ done | any | P6-064 | [design](../docs/design/P6-061-capture.md) |
| P6-066 | UI: a capture button on the phone layout, with the project chosen or suggested | feat | 🟢 ready | any | P6-064, P6-005 | [design](../docs/design/P6-061-capture.md) |
| P6-067 | Test: a capture reaches the right project (milestone M6-D) | test | ✅ done | any | P6-065 | - |
| P6-068 | Docs: `docs/capture.md` and the bot profile format | docs | ✅ done | any | P6-067 | - |
| P6-069 | Core: the pure check of a bot profile, format v1 (fields, capabilities from the action kinds, ceiling L0 to L2, a higher format refused) | feat | ✅ done | any | P6-060 | [design](../docs/design/P6-060-bot-profile.md) |
| P6-070 | Core: the capture store in `<home>/captures/` (photo, screenshot, voice file, link), type checks by first bytes, size limits, label S2 or S3 | feat | ✅ done | any | P6-061 | [design](../docs/design/P6-061-capture.md) |
| P6-071 | Server: `POST /api/captures/sort` and the capture rules routes (`GET` and `POST` `/api/captures/rules`, `POST /api/captures/rules/remove`), human only, with the suggestion in the capture list | feat | ✅ done | any | P6-065 | [design](../docs/design/P6-061-capture.md) |
| P6-072 | Server: the bots registry routes (`GET` and `POST /api/bots`, `POST /api/bots/change`, `POST /api/bots/remove`), human only, audited | feat | ✅ done | any | P6-062 | [design](../docs/design/P6-060-bot-profile.md) |
| P6-073 | UI: add or change a bot profile from the Agents tab (name, channel, capabilities, when it asks, highest level) | feat | ✅ done | any | P6-063 | [design](../docs/design/P6-060-bot-profile.md) |

## E. Phase exit (M6-E)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-080 | A full working day decided from the phone (exit condition) | test | 🙋 board | board | P6-010, P6-026, P6-046, P6-067 | - |
| P6-081 | Release of phase 6: changelog, notes, package (version number: board) | chore | 🙋 board | board | P6-080 | - |

## F. Clean-up before phase 7 (the board, 16/12/2026)
Found while trying `main` on a real PC on 16/12/2026. Built after the other rows of phase 6.

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-082 | The Security tab (`security.readOnly`) and the start line of `zenarch serve` still say "read only"; say what is true now: which writes exist, human only, audited | bug | ✅ done | any | - | - |
| P6-083 | UI: an "Add a task" button and form in the Tasks tab; today a task can only be added from the CLI or by a lead | feat | ✅ done | any | - | - |
| P6-084 | UI: the Command page at the Headquarters level is wider than a 1024 px window (the sessions table, LTR and RTL); no horizontal page scroll | bug | ✅ done | any | - | - |
| P6-085 | The cookie `zenarch_token` is shared by every port of one host, so a second ZenArch (the demo) signs the first one out; a cookie name per port, the old name still read once | bug | ✅ done | any | P2-121 | - |
| P6-086 | CI: the workflows `pr hygiene` and `dependabot auto-merge` end in `startup_failure` on every run since 11/12/2026; find the cause and fix it, or remove them | bug | ✅ done | any | - | - |
| P6-087 | Flaky test `test/approvals-store.test.ts`: the random id or hash can contain `e2e`; check the command text only in the detail fields | bug | ✅ done | any | - | - |
| P6-108 | Windows: saving a file fails with EPERM while another program reads it; try again for a short time, in the core and in the hooks | bug | ✅ done | any | - | - |

## G. Self-repair and shared learning (M6-F, the board, 16/12/2026)
Built after the other rows of phase 6 and before phase 7. Meant to be one of the things ZenArch is known for.

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-090 | Self-repair and learning from repairs: connection states, guardian, repair engine, incidents, learning (board 16/12/2026) | design | ✅ done | any | - | [design](../docs/design/P6-090-self-repair.md) |
| P6-091 | Shared learning: a repair learned on one PC reaches the others by an open contribution, with consent and review, no hub and no telemetry (board idea, 16/12/2026) | design | ✅ done | any | P6-090 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-092 | UI: the connection states next to "Live": a pure state machine, tries counted, waits of 1, 2 and 4 s, and a Retry button | feat | 🟢 ready | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-093 | The guardian: starts the server, gets its heartbeat, starts it again (3 times in 10 minutes), knows a wanted stop; its memory measured by a script | feat | 🟢 ready | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-094 | Safe mode: after repeated crashes the guardian serves one small page on the same port (reason, redacted log, Retry, start without plugins) | feat | 🟢 ready | any | P6-093 | [design](../docs/design/P6-090-self-repair.md) |
| P6-095 | Core: the contract of a check and the first checks (sensors, index, audit log, plugins, adapters, disk, control documents), read only and bounded | feat | 🟢 ready | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-096 | Core: the repair engine: diagnose, act through `requestAction` with the source `repair`, verify, roll back, limits; the repair levels in normal mode and godmode | feat | 🟢 ready | any | P6-095 | [design](../docs/design/P6-090-self-repair.md) |
| P6-097 | Repair of the audit log: a damaged tail or a clock that went back starts a new segment linked to the old one; no line deleted or rewritten; `audit verify` explains it | feat | 🟢 ready | any | P6-095 | [design](../docs/design/P6-090-self-repair.md) |
| P6-098 | The other first remedies, each with a test that causes the fault and sees it repaired or rolled back | feat | 🟢 ready | any | P6-096, P6-097 | [design](../docs/design/P6-090-self-repair.md) |
| P6-099 | Incidents in the journal and their route; UI: the Health page (parts, last incidents, remedies) and the same badge and Retry on every other connection | feat | 🟢 ready | any | P6-092, P6-096 | [design](../docs/design/P6-090-self-repair.md) |
| P6-100 | Core: learning from incidents: order of remedies, proposed promotion after 5 successes, demotion after 2 failures, ageing, one-click undo | feat | 🟢 ready | any | P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-101 | An unknown fault: a redacted summary shown whole, handed to the lead session only after a yes; its draft remedy tried on a copy | feat | 🟢 ready | any | P6-096, P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-102 | Core: the shared repair file: schema, checker, `repairs/` folder, loading at start as "asks" | feat | 🟢 ready | any | P6-100 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-103 | UI: the Share card: the exact file, Share, Not now, Never; Share opens the filled-in contribution page in the browser | feat | 🟢 ready | any | P6-102 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-104 | CI: each file in `repairs/` is checked by causing its fault in a temporary home; a contribution form and a short guide | chore | 🟢 ready | any | P6-102 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-105 | Docs: `docs/self-repair.md` (what it repairs alone, what it asks, how to turn it off, what sharing sends) | docs | 🟢 ready | any | P6-099, P6-103 | [design](../docs/design/P6-090-self-repair.md) |
| P6-106 | Test: kill the server, damage the index, remove the sensors, crash a plugin: each comes back or asks, with an incident (milestone M6-F) | test | 🟢 ready | any | P6-094, P6-098, P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-107 | Settings, "Help develop ZenArch": ask each time, always share or never; always share sends through the GitHub tool the human signed in to, with a notice and the list of what was sent (board 16/12/2026) | feat | 🟢 ready | any | P6-103 | [design](../docs/design/P6-091-shared-learning.md) |

## G. Self-repair and shared learning (M6-F, the board, 16/12/2026)
Built after the other rows of phase 6 and before phase 7. Meant to be one of the things ZenArch is known for.

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-090 | Self-repair and learning from repairs: connection states, guardian, repair engine, incidents, learning (board 16/12/2026) | design | ✅ done | any | - | [design](../docs/design/P6-090-self-repair.md) |
| P6-091 | Shared learning: a repair learned on one PC reaches the others by an open contribution, with consent and review, no hub and no telemetry (board idea, 16/12/2026) | design | ✅ done | any | P6-090 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-092 | UI: the connection states next to "Live": a pure state machine, tries counted, waits of 1, 2 and 4 s, and a Retry button | feat | 🟢 ready | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-093 | The guardian: starts the server, gets its heartbeat, starts it again (3 times in 10 minutes), knows a wanted stop; its memory measured by a script | feat | 🟢 ready | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-094 | Safe mode: after repeated crashes the guardian serves one small page on the same port (reason, redacted log, Retry, start without plugins) | feat | 🟢 ready | any | P6-093 | [design](../docs/design/P6-090-self-repair.md) |
| P6-095 | Core: the contract of a check and the first checks (sensors, index, audit log, plugins, adapters, disk, control documents), read only and bounded | feat | ✅ done | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-096 | Core: the repair engine: diagnose, act through `requestAction` with the source `repair`, verify, roll back, limits; the repair levels in normal mode and godmode | feat | 🟢 ready | any | P6-095 | [design](../docs/design/P6-090-self-repair.md) |
| P6-097 | Repair of the audit log: a damaged tail or a clock that went back starts a new segment linked to the old one; no line deleted or rewritten; `audit verify` explains it | feat | 🟢 ready | any | P6-095 | [design](../docs/design/P6-090-self-repair.md) |
| P6-098 | The other first remedies, each with a test that causes the fault and sees it repaired or rolled back | feat | 🟢 ready | any | P6-096, P6-097 | [design](../docs/design/P6-090-self-repair.md) |
| P6-099 | Incidents in the journal and their route; UI: the Health page (parts, last incidents, remedies) and the same badge and Retry on every other connection | feat | 🟢 ready | any | P6-092, P6-096 | [design](../docs/design/P6-090-self-repair.md) |
| P6-100 | Core: learning from incidents: order of remedies, proposed promotion after 5 successes, demotion after 2 failures, ageing, one-click undo | feat | 🟢 ready | any | P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-101 | An unknown fault: a redacted summary shown whole, handed to the lead session only after a yes; its draft remedy tried on a copy | feat | 🟢 ready | any | P6-096, P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-102 | Core: the shared repair file: schema, checker, `repairs/` folder, loading at start as "asks" | feat | 🟢 ready | any | P6-100 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-103 | UI: the Share card: the exact file, Share, Not now, Never; Share opens the filled-in contribution page in the browser | feat | 🟢 ready | any | P6-102 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-104 | CI: each file in `repairs/` is checked by causing its fault in a temporary home; a contribution form and a short guide | chore | 🟢 ready | any | P6-102 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-105 | Docs: `docs/self-repair.md` (what it repairs alone, what it asks, how to turn it off, what sharing sends) | docs | 🟢 ready | any | P6-099, P6-103 | [design](../docs/design/P6-090-self-repair.md) |
| P6-106 | Test: kill the server, damage the index, remove the sensors, crash a plugin: each comes back or asks, with an incident (milestone M6-F) | test | 🟢 ready | any | P6-094, P6-098, P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-107 | Settings, "Help develop ZenArch": ask each time, always share or never; always share sends through the GitHub tool the human signed in to, with a notice and the list of what was sent (board 16/12/2026) | feat | 🟢 ready | any | P6-103 | [design](../docs/design/P6-091-shared-learning.md) |
