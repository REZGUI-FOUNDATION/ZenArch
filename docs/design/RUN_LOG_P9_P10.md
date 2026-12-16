# Run log, phases 9 and 10

One line per task taken by the unattended cloud run `phase-9-10` (board brief of 15/12/2026). State: merged, open (with the reason) or skipped.

| Task | PR | State | Result |
|---|---|---|---|
| P9-001 | [#408](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/408) | merged | Design note for the life dashboard; rows P9-008 and P9-009; board question Q16 answered A by the standing answer |
| P9-020, P9-021 | [#419](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/419) | merged | Design notes for voice and the camera; row P9-028; board question Q17 answered A by the standing answer |
| P9-040 | [#449](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/449) | merged | Design note for browser and computer control; row P9-047; board question Q18 answered A by the standing answer |
| P9-060, P9-061, P9-070 | [#455](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/455) | merged | Design notes for device safety, the device family, vehicles and machines; rows P9-072 to P9-075; Q19 answered A by the standing answer; Q20 left to the board (a hub token) |
| P10-001, P10-002 | [#462](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/462) | merged | Design notes for sync and its cryptography; row P10-009; Q21 (the transport) left to the board: it sends data off the PC |
| P10-020 | [#467](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/467) | merged | Design note for the single-file binary; row P10-025; Q22 (signing) left to the board: it needs accounts and certificates |
| P10-040, P10-060 | [#472](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/472) | merged | Design notes for many humans and edge nodes; rows P10-048 and P10-066; Q23 and Q24 answered A by the standing answer |
| P9-002 | [#478](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/478) | merged | Calendar events from iCalendar text, the occurrences of one day; 6 tests |
| P9-003 | [#493](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/493) | merged | Mail headers from local `.eml` files or one mbox file, never a body; 4 tests |
| P9-004 | [#502](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/502) | merged | One-off reminders: the rule `{ once }`, run once by the recurring scheduler, then archived; 3 tests |
| P9-062 | [#511](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/511) | merged | Manifest kind `adapter-device`; device events checked and folded, observe only; vehicles and machines read only; 4 tests |
| P9-072 | [#517](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/517) | merged | Device action levels: L4 for safety kinds, vehicles, machines and disable or override words; L3 otherwise; 4 tests |
| P10-004 | [#530](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/530) | merged | Merge of the append-only control logs of two devices by (origin, seq): in order, duplicates dropped, conflicts kept out and counted; 4 tests |
| P10-041 | [#535](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/535) | merged | Human identities and roles in `humans.json`: one owner, approvers and viewers; owner source only, audited `human.change`; no password; 3 tests |
| P10-048 | [#539](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/539) | merged | The multi-approval tally: approvals needed per level or kind, distinct approvers only, one deny ends it; 4 tests |
| P9-008 | [#544](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/544) | merged | Life sources in `life.json`: calendar folders and mail folders or mbox files, none until the human adds one; human source only, audited `life.change` without the path; 3 tests |
| P9-041 | [#548](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/548) | merged | Browser and computer action levels: read L0, navigate L1, click or type L2, submit or send L3, typed secret or card number L4; the tool list stays empty until each tool is checked; 4 tests |
| P9-047 | [#553](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/553) | merged | The payments and account security host lists in `computer.json`, empty at first; human source only, audited `computer.change`; 2 tests |
| P9-074 | [#557](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/557) | merged | Device settings in `devices.json` (actions per kind, all off; safety kinds, vehicles and machines never on) and the seven-day observe check; human source only, audited `device.change`; 3 tests |
| P9-073 | [#560](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/560) | merged | Fake home plugin fixture: six devices, seven days of hourly states, run isolated through the plugin host with no `net` and no `exec`; 1 test |
| P9-065 | [#567](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/567) | merged | Desired against actual state of each command (reached, waiting or gap at its deadline, never retried) and the read-only twin of a place by room; 3 tests |
| P10-066 | [#571](https://github.com/REZGUI-FOUNDATION/ZenArch/pull/571) | merged | Connection kind `node` and the pure forward queue of an edge node: in order across a cut-off, 10 events a second, the last 10,000 kept and the rest counted; 4 tests |
| P10-003 | (this PR) | open | A sync pack: records of some control logs sealed for one peer (AES-256-GCM, header as additional data, Ed25519 signature), opened only by its receiver; 3 tests |
