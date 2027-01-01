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
| P6-005 | UI: phone layout of the cockpit: Needs you first, the decision card at full width; a bottom bar: Needs you, Command, Inbox, More (board 16/12/2026: A) | feat | ✅ done | any | P6-001, P2-044 | - |
| P6-006 | UI: web app manifest and a service worker that caches the UI shell only, never data | feat | ✅ done | any | P6-002 | [design](../docs/design/P6-002-web-app-push.md) |
| P6-007 | Push: one push when Needs you changes, its content limited by the send gate (board Q2: A) | feat | ✅ done | any | P6-002, P6-015, P4-028, P2-091 | [design](../docs/design/P6-002-web-app-push.md) |
| P6-008 | The attention manager on the phone: levels and quiet hours decide which push goes out | feat | ✅ done | any | P6-007, P2-092 | - |
| P6-009 | Test: a decision answered from a phone-size browser through the second listener, audited with the human source and the paired phone (milestone M6-A) | test | ✅ done | any | P6-003, P6-004, P6-005, P6-013 | - |
| P6-010 | Live check on a real phone: pair, install, answer a decision, revoke [TO VERIFY] which phone browsers to cover | test | 🙋 board | day | P6-009 | - |
| P6-011 | Docs: `docs/phone.md` (how the phone reaches the cockpit, what leaves the PC, how to revoke a phone) | docs | ✅ done | any | P6-009 | - |
| P6-012 | Core: phone settings in the control document `phone.json` (off by default, address, port), the pure private-address check against the PC's interfaces, human source only, audited | feat | ✅ done | any | P6-001 | [design](../docs/design/P6-001-phone-access.md) |
| P6-013 | Server: the `/pair` page and route on the second listener, the phone cookie, and the allow-list of phone writes | feat | ✅ done | any | P6-003, P6-004 | [design](../docs/design/P6-001-phone-access.md) |
| P6-014 | Server: phone access routes on `127.0.0.1` (settings, pairing code, list and revoke) and the phone listener control in `serve.ts`, with the pair route (P6-013) | feat | ✅ done | any | P6-012, P6-013 | [design](../docs/design/P6-001-phone-access.md) |
| P6-015 | Server: HTTPS on the second listener with a certificate and key the user already has (two file paths in `phone.json`), the phone cookie then `Secure` | feat | ✅ done | any | P6-003 | [design](../docs/design/P6-002-web-app-push.md) |
| P6-016 | Server: a paired phone answers a human step (`/api/tasks/step/answer` on the phone allow-list, source `phone:<id>`) | feat | ✅ done | any | P6-013 | [design](../docs/design/P6-001-phone-access.md) |
| P6-017 | UI: Settings, Phone: turn it on, pick the address, show a pairing code, list and revoke phones | feat | ✅ done | any | P6-014 | [design](../docs/design/P6-001-phone-access.md) |
| P6-018 | Server: a paired phone gets the live stream (its report without full folder paths, cut when the phone is revoked) and may press the emergency stop; resuming stays on the PC | feat | ✅ done | any | P6-013, P2-053 | [design](../docs/design/P6-001-phone-access.md) |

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
| P6-066 | UI: a capture button on the phone layout, with the project chosen or suggested | feat | ✅ done | any | P6-064, P6-005 | [design](../docs/design/P6-061-capture.md) |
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
| P6-081 | Release of phase 6: changelog, notes, package (board 16/12/2026: in the 0.2.0 preview, before P6-080) | chore | ✅ done | board | - | - |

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
| P6-120 | Phone, server side and shell: the push test does not depend on the clock of the runner, a notification tap goes to Needs you, the pairing address shows https and IPv6 brackets, a cap on live streams per phone, and slower reads of the Agents and Sessions parts | bug | ✅ done | any | P6-007, P6-018 | [design](../docs/design/P6-001-phone-access.md) |
| P6-089 | Core: the limits of a bot (what it may do, highest level, when it asks) are checked in `requestAction` before the policy engine; an unknown or removed bot is refused; the form and Remove say so | feat | ✅ done | any | P6-062, P6-073 | [design](../docs/design/P6-060-bot-profile.md) |
| P6-121 | Settings: a paired phone shows only the cards it can use, with one line that the rest is on the PC; on the PC, the Phone card sets or clears the two certificate paths (human only, audited, files checked); a refusal is told in the language of the screen | feat | ✅ done | any | P6-120, P6-015 | [design](../docs/design/P6-002-web-app-push.md) |
| P6-122 | UI: the list of captures (kind, age, project, a picture for images only), from the inbox and More, on PC and phone: open one safely, sort it later; HEIC photos kept as files; inbox titles and refusals in the language of the screen | feat | ✅ done | any | P6-066, P6-071 | [design](../docs/design/P6-061-capture.md) |
| P6-123 | One source for the stop and the mode: a `state` event on the live stream (at connect, at once on a change, with each ping) instead of two poll loops; with no stream the button says "not known" | feat | ✅ done | any | P2-053, P6-122 | [docs](../docs/ui.md) |
| P6-124 | UI: mark a session as a lead and take it back in the Sessions tab, with a confirm that says what a lead may do, what it may not, and the lead cap; the word "Lead" in Sessions and Agents; the Health page links there (board 16/12/2026) | feat | ✅ done | any | P6-101 | [doc](../docs/agent-register.md) |

## G. Self-repair and shared learning (M6-F, the board, 16/12/2026)
Built after the other rows of phase 6 and before phase 7. Meant to be one of the things ZenArch is known for.

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-090 | Self-repair and learning from repairs: connection states, guardian, repair engine, incidents, learning (board 16/12/2026) | design | ✅ done | any | - | [design](../docs/design/P6-090-self-repair.md) |
| P6-091 | Shared learning: a repair learned on one PC reaches the others by an open contribution, with consent and review, no hub and no telemetry (board idea, 16/12/2026) | design | ✅ done | any | P6-090 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-092 | UI: the connection states next to "Live": a pure state machine, tries counted, waits of 1, 2 and 4 s, and a Retry button | feat | ✅ done | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-093 | The guardian: starts the server, gets its heartbeat, starts it again (3 times in 10 minutes), knows a wanted stop; its memory measured by a script | feat | ✅ done | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-094 | Safe mode: after repeated crashes the guardian serves one small page on the same port (reason, redacted log, Retry, start without plugins) | feat | ✅ done | any | P6-093 | [design](../docs/design/P6-090-self-repair.md) |
| P6-095 | Core: the contract of a check and the first checks (sensors, index, audit log, plugins, adapters, disk, control documents), read only and bounded | feat | ✅ done | any | P6-090 | [design](../docs/design/P6-090-self-repair.md) |
| P6-096 | Core: the repair engine: diagnose, act through `requestAction` with the source `repair`, verify, roll back, limits; the repair levels in normal mode and godmode | feat | ✅ done | any | P6-095 | [design](../docs/design/P6-090-self-repair.md) |
| P6-097 | Repair of the audit log: a damaged tail or a clock that went back starts a new segment linked to the old one; no line deleted or rewritten; `audit verify` explains it | feat | ✅ done | any | P6-095 | [design](../docs/design/P6-090-self-repair.md) |
| P6-098 | The other first remedies, each with a test that causes the fault and sees it repaired or rolled back | feat | ✅ done | any | P6-096, P6-097 | [design](../docs/design/P6-090-self-repair.md) |
| P6-099 | Server: the incidents in the journal and their read-only route, the answer to a waiting repair, Retry for a part, and the live `health` event | feat | ✅ done | any | P6-096 | [design](../docs/design/P6-090-self-repair.md) |
| P6-100 | Core: learning from incidents: order of remedies, proposed promotion after 5 successes, demotion after 2 failures, ageing, one-click undo | feat | ✅ done | any | P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-111 | `zenarch stop` tells the open pages that the stop is on purpose: a calm "ZenArch was stopped" with how to start it, not "Connection lost" (lead 16/12/2026) | feat | ✅ done | any | P6-092, P6-093 | [design](../docs/design/P6-090-self-repair.md) |
| P6-101 | An unknown fault: a redacted summary shown whole, handed to the lead session only after a yes; its draft remedy passes the checker, then asks | feat | ✅ done | any | P6-096, P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-102 | Core: the shared repair file: schema, checker, `repairs/` folder, loading at start as "asks" | feat | ✅ done | any | P6-100 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-103 | UI: the Share card (the exact file, Share, Not now, Never) and the place "Help develop ZenArch" in Settings (ask, always, never, the list of what was sent with its links) | feat | ✅ done | any | P6-102, P6-107 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-104 | CI: each file in `repairs/` is checked by causing its fault in a temporary home; a contribution form and a short guide | chore | ✅ done | any | P6-102 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-105 | Docs: `docs/self-repair.md` (what it repairs alone, what it asks, how to turn it off, what sharing sends) | docs | ✅ done | any | P6-103, P6-109 | [design](../docs/design/P6-090-self-repair.md) |
| P6-106 | Test: kill the server, damage the index, remove the sensors, crash a plugin: each comes back or asks, with an incident (milestone M6-F) | test | ✅ done | any | P6-094, P6-098, P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-107 | Server: "Help develop ZenArch": ask each time, always share or never; the filled-in contribution page; always share sends an issue through the GitHub tool the human signed in to, with a notice and the list of what was sent (board 16/12/2026) | feat | ✅ done | any | P6-102 | [design](../docs/design/P6-091-shared-learning.md) |
| P6-109 | UI: the Health page (parts, last incidents, remedies with their lessons, what waits for a yes, a proposed promotion and its undo, the `repairOutside` setting) and the same badge and Retry on every other connection | feat | ✅ done | any | P6-092, P6-099 | [design](../docs/design/P6-090-self-repair.md) |
| P6-110 | Early warning: the same fault in the same situation three times becomes a notice, from the incidents ZenArch measured | feat | ✅ done | any | P6-099, P6-100 | [design](../docs/design/P6-090-self-repair.md) |

## H. Connect first (M6-G, the board, 17/12/2026)
From the first outside user's trial. Goes out in 0.2.3.

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-125 | Connect first: find the gateways, automatic model, handshake, the assistant skill, stay connected (board 17/12/2026) | design | ✅ done | any | - | [design](../docs/design/P6-125-connect-first.md) |
| P6-126 | Core and server: look for known local gateways at fixed loopback addresses, with a state each; never sends a key to a discovered address | feat | ✅ done | any | P6-125 | [design](../docs/design/P6-125-connect-first.md) |
| P6-127 | Core: the automatic model: the gateway's own routes (auto, fusion) first, else the last or first chat model; no cut at 500 models | feat | ✅ done | any | P6-125 | [design](../docs/design/P6-125-connect-first.md) |
| P6-128 | Server: the connect handshake as a stream of steps, saved only after a real reply; the greeting by the model and the check signed by ZenArch | feat | ✅ done | any | P6-126, P6-127, P6-130 | [design](../docs/design/P6-125-connect-first.md) |
| P6-129 | Core: the time limit of a local reply is on silence, not on the whole reply; each failure has a code | feat | ✅ done | any | P6-125 | [design](../docs/design/P6-125-connect-first.md) |
| P6-130 | The assistant skill: a short core always sent and topics added by the question | feat | ✅ done | any | P6-125 | [design](../docs/design/P6-125-connect-first.md) |
| P6-131 | The assistant's read-only tools, and suggested actions as buttons from a closed list | feat | ✅ done | any | P6-130 | [design](../docs/design/P6-125-connect-first.md) |
| P6-132 | Watch the active gateway; ask before another saved gateway takes over | feat | ✅ done | any | P6-126, P6-129 | [design](../docs/design/P6-125-connect-first.md) |
| P6-133 | CLI: `zenarch restart` and `zenarch repair`, on the existing guardian and repair engine | feat | ✅ done | any | P6-125 | [design](../docs/design/P6-125-connect-first.md) |
| P6-134 | UI: the connect screen, first until something is connected | feat | ✅ done | any | P6-128 | [design](../docs/design/P6-125-connect-first.md) |
| P6-135 | UI: the chat in three sizes: floating button, side panel, full page | feat | ✅ done | any | P6-125 | [design](../docs/design/P6-125-connect-first.md) |
| P6-136 | UI: Stop for a local reply, errors in plain words with one button, starter questions, Restart and Repair on the Health page | feat | ✅ done | any | P6-129, P6-133 | [design](../docs/design/P6-125-connect-first.md) |
| P6-137 | The same skill in the plugin for interactive sessions and as a file other agents can read | feat | ✅ done | any | P6-130 | [design](../docs/design/P6-125-connect-first.md) |
| P6-138 | Test: from a fresh home to a first reply with a fake gateway, and one new person timed without help | test | 🟢 ready | day | P6-134, P6-135, P6-136 | [design](../docs/design/P6-125-connect-first.md) |
| P6-139 | Nothing silent, nothing hidden: faults that speak, tools found, one face for waiting, the assistant's handbook (board 17/12/2026) | design | ✅ done | any | - | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-140 | Core and server: the table of problem codes, the register of open problems, a live event, and the errors nobody caught | feat | ✅ done | any | P6-139 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-141 | UI: a boundary around each panel, the problem notice with its code and one button, and every action that fails says so | feat | ✅ done | any | P6-140 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-142 | A part that goes quiet raises a notice: each change of health from sound to not sound, once | feat | ✅ done | any | P6-140 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-143 | The same codes in the terminal and in `docs/problems.md`, and the check that refuses a silent catch | feat | ✅ done | any | P6-140 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-144 | Core: find installed tools and sessions by address, command and folder; agent companies by name | feat | ✅ done | any | P6-139, P6-126 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-145 | UI: the + button on the network map: search this computer, add by hand, install a tool | feat | ✅ done | any | P6-144 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-146 | The moving mark for every wait, on the page and in the terminal | feat | ✅ done | any | P6-139 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-147 | The assistant's handbook, its search, its tools for health and problems, and the exam of 40 questions | feat | ✅ done | any | P6-131, P6-140 | [design](../docs/design/P6-139-nothing-silent.md) |
| P6-161 | Installers: upgrade an old Node.js with one question on Windows, and restart a running ZenArch after an upgrade (board trial 18/12/2026) | feat | ✅ done | any | - | [trial notes](../docs/design/P6-125-connect-first.md) |
| P6-162 | A big terminal banner with motion when `zenarch` starts, kept light and off with NO_COLOR (board 18/12/2026: a later update, not 0.2.2) | design | ✅ done | any | - | [design](../docs/design/P6-162-start-banner.md) |
| P6-163 | Board amendment of rule 4 (18/12/2026): the user's own unmodified `claude` binary headless on the user's own login for the cockpit chat and plans; the Agent SDK stays refused | docs | ✅ done | any | - | [chat](../docs/chat.md) |
| P6-164 | Core: the headless Claude runner (binary, clean environment, stream-json, session per thread, Stop, time limit, one run at a time) and problem codes ZEN-CLAUDE-01 to 05 | feat | ✅ done | any | P6-163 | [chat](../docs/chat.md) |
| P6-165 | Permissions with no terminal: `zenarch mcp --permission` as the run's `--permission-prompt-tool`, the policy engine first, else a decision card; no answer is a deny | feat | ✅ done | any | P6-164 | [chat](../docs/chat.md) |
| P6-166 | The cockpit chat, the Claude tile (green after its one check), plans and the health part `model` use headless Claude; channels stay as the advanced mode | feat | ✅ done | any | P6-164, P6-165 | [chat](../docs/chat.md) |
| P6-167 | Build the big start banner of P6-162: our own block letters, one reveal of at most 12 frames, the small mark under 70 columns, plain and still when quiet; waits for the board to see the drawing | feat | 🙋 board | any | P6-162 | [design](../docs/design/P6-162-start-banner.md) |
| P6-168 | Make the headless chat test "a reply cut by the silence limit" steady (cut before the first words on a slow macOS runner) | bug | ✅ done | any | P6-166 | [chat](../docs/chat.md) |

## I. Honest status (M6-H, the board, 18/12/2026)
Seven additions from an outside review, and the release checks. Goes out in 0.2.2.

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P6-150 | Design: honest status (protection level, unknown, numbers, reliability score, adapter certification, phase 9 split, replay) | design | ✅ done | any | - | [design](../docs/design/P6-150-honest-status.md) |
| P6-151 | The protection level of each session, from the hooks seen in its journal, on the row, the chat and the map | feat | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-152 | Unknown instead of gone when no end signal came; the map, the counts and the Sessions order follow | feat | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-153 | A reliability score for each agent and role from receipts and proof, in the Agents tab | feat | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-154 | Adapter certification: the level in each manifest, the kit, and the CI check | feat | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-155 | ZenArch numbers on the Health page and `zenarch metrics`, made by a script | feat | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-156 | The replay timeline of a session, a task and a plan card, view only | feat | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-157 | Docs: phase 9 in five parts with their own permission models | docs | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-158 | What was really tried: `docs/verified.json`, `docs/VERIFIED.md` and the release table, made by a script | feat | ✅ done | any | P6-150 | [design](../docs/design/P6-150-honest-status.md) |
| P6-159 | Make the P5-042 acceptance test steady (ECONNRESET on Linux) | bug | ✅ done | any | - | [design](../docs/design/P6-150-honest-status.md) |
| P6-160 | Measure the memory on the reference laptop for the release notes | test | ✅ done | any | P6-151, P6-155 | [design](../docs/design/P6-150-honest-status.md) |
