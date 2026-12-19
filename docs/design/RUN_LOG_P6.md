# Run log: phase 6

One line per task of the phase 6 cloud run (`phase-6` in [tasks/runs.md](../../tasks/runs.md)): ID, pull request, state, result. Newest last.

| Task | PR | State | Result |
|---|---|---|---|
| P6-001 | [#397](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/397) | merged | Design note phone access; board Q1 answered A by the standing answer; split into P6-012 to P6-014 |
| P6-002 | [#405](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/405) | merged | Design note web app and push; secure-context facts [TO VERIFY]; Q2 answered A by the board (#402); split adds P6-015 |
| P6-020 | [#414](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/414) | merged | Design note chat channel: contract, paired chats, reply grammar, no L3 from a chat; split adds P6-028, P6-029 |
| P6-021 | [#421](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/421) | merged | Design note bots lead: one marked agent with a may-lead mark, messages only, never a permission; split adds P6-030 |
| P6-040 | [#427](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/427) | merged | Design note webhooks: incoming through the connections door, board Q4 answered A by the standing answer; outgoing by board Q5 A; split adds P6-048 |
| P6-041 | [#438](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/438) | merged | Design note inbox: a pure fold over stored items plus a read-state log; split adds P6-049 |
| P6-060 | [#445](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/445) | merged | Design note bot profile format v1; split adds P6-069 |
| P6-061 | [#451](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/451) | merged | Design note capture; board Q6 answered A by the standing answer; split adds P6-070 |
| P6-004 | [#459](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/459) | merged | Paired phones: 8-digit code, 5 minutes, one use, 5 tries; token hash only; 4 tests |
| P6-006 | [#466](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/466) | merged | Manifest and shell-only service worker; checked in Chromium on 127.0.0.1: registered, shell cached, no /api/ |
| P6-012 | [#470](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/470) | merged | Phone settings in phone.json, off by default; private address on an interface only; 5 tests |
| P6-069 | [#476](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/476) | merged | Pure check of a bot profile, format v1; 4 tests |
| P6-025 | [#486](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/486) | merged | Bots lead mark in bots-lead.json: one agent, needs a may-lead mark, human only, audited; 3 tests |
| P6-029 | [#492](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/492) | merged | Notice text and 6-letter decision references, titles through the send gate (pure); 4 tests |
| P6-028 | [#501](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/501) | merged | Paired chats in chats.json: pair by a code shown on the PC, chat id kept as sha256, human revoke, unpaired drops audited once per hour; 3 tests |
| P6-048 | [#512](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/512) | merged | Connection kind webhook (human adds it; not for /connect/events, not by self-pairing) and the pure redact, label and cut of a body; 5 tests |
| P6-042 | [#525](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/525) | merged | POST /connect/hook: webhook token only, no web page, JSON or text, 64 KiB, 30 a minute, one redacted webhook.received record; 2 tests |
| P6-070 | [#518](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/518) | merged | Capture store in captures/<id>/: photo, screenshot, voice, link; first-byte checks, size limits, S2 or S3; 4 tests |
| P6-003 | [#533](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/533) | merged | Second listener on the private address from phone.json, off by default; own Host, Origin and cross-site guard; paired-phone cookie only, never the start token; 3 tests |
| P6-022 | [#541](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/541) | merged | Channel contract: channel.message events in; channel.send action (send-message, L2) through requestAction and the send gate, to that channel's plugin only; 3 tests |
| P6-024 | [#547](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/547) | merged | allow REF / deny REF reason from a paired chat: same writeAnswer, audit first with the chat as source, never L3, reply through channel.send; 3 tests |
| P6-043 | [#551](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/551) | merged | Outgoing webhooks: destinations added by the human (https, or http on loopback; URL never shown or logged); webhook.send L2 through requestAction and the send gate; no redirect; status and size audited; 2 tests |
| P6-044 | [#555](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/555) | merged | Inbox fold (pure) over decisions, human steps, channel messages, webhooks and captures; read log inbox, human only; 3 tests |
| P6-062 | [#559](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/559) | merged | Bot profiles in bots.json, human only, audited; bots join the register as bot:<id> with their channel's last signal; 3 tests |
| P6-030 | [#565](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/565) | merged | Free-text chat messages to the live bots lead session, off by default, framed as untrusted, send gate agent-session; decision replies go to P6-024, else help; 3 tests |
| P6-015 | [#572](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/572) | merged | HTTPS on the phone listener with the user's certificate and key (two paths in phone.json, human only); https Origins; cookie helper with Secure; 2 tests with a throwaway openssl pair |
| P6-013 | [#576](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/576) | merged | /pair page and route, phone cookie, phone writes: pairing and the decision answer (source phone:<id>, no remembered approval); 10 tries a minute per address, 60 requests a minute per phone; serve.ts wiring moves to P6-014 (#527 holds serve.ts); new row P6-016 for the step answer; 2 tests |
| P6-014 | [#578](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/578) | merged | Split: routes /api/phone, /code, /revoke on 127.0.0.1 and PhoneControl (start, restart on change, stop) in serve.ts with the pair route and the decisions route; the Settings card is the new row P6-017; 2 tests |
| P6-049 | [#581](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/581) | merged | GET /api/inbox (channel filter, titles through the browser send gate) and POST /api/inbox/read, on 127.0.0.1 and for paired phones; 1 test |
| P6-064 | [#583](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/583) | merged | POST /api/captures (raw file with kind and name in the query, or a link as JSON), GET list and file; from pc or phone:<id>; audit without names; design line updated (no multipart); 1 test |
| P6-065 | [#586](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/586) | merged | capture-rules.json (host name to project, human only, audited), suggestion: longest host rule, then the newest opened folder, then none; sortCapture moves or clears the project, audited `capture.sort`; the routes are the new row P6-071; 3 tests |
| P6-071 | [#587](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/587) | merged | POST /api/captures/sort (PC and paired phone, source human or human:phone:<id>), GET and POST /api/captures/rules and POST /api/captures/rules/remove (PC only); the capture list carries the suggestion of an unsorted capture; 2 tests |
| P6-016 | [#588](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/588) | merged | /api/tasks/step/answer on the phone allow-list; the tasks route answers a phone's step as human with id phone:<id> and refuses every other phone request there, reads included (task projects are full paths, kept on the PC as P1-092 does); 1 test |
| P6-072 | [#589](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/589) | merged | New row from the P6-063 split: GET and POST /api/bots, POST /api/bots/change and /api/bots/remove on 127.0.0.1, human source, audited by the core; 1 test |
| P6-063 | [#590](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/590) | merged | Bots section in the Agents tab: name, channel, what it may do, when it asks, highest level, heartbeat from the register; remove asks once more; checked in zenarch demo (English and Arabic, light and dark, 1280 and 390 wide, keyboard, reduced motion); adding or changing a bot from the screen is the new row P6-073; 2 tests |

## Resumed by the board, 19/12/2026
The board overrode the hand-off of `tasks/runs.md` (phase 6 moved to the run `desk` on 16/12/2026) for this cloud session: take phase 6 rows that the `desk` run has no open pull request or claim on, and leave what #828 to #836 cover.

What the session found on `main`: four phase 6 rows are not done, and none can be built here.
- P6-010 and P6-080 are `board` rows that need a real phone.
- P6-167 waits for the board to see the drawing.
- P6-138 is in the `day` lane: it needs a real PC and one new person timed without help.

So this session only corrects the P6-063 line above (merged in #590) and stops.

Notes for the board:
- Pull requests #586 to #590 were opened after the pause of #575 had reached `main`; the session had not read `tasks/runs.md` again before each row.
- Their descriptions first repeated the text of #583, because the description file was not written each time. All five descriptions were corrected after the merge.
