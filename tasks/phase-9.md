# Phase 9: Life, business and the physical world (after 1.0)

A life dashboard kept on the PC, local voice and a camera on request, browser and computer control through the connected model's native tools, and devices and places as a plugin family. Scope and exit condition: [ROADMAP.md](../ROADMAP.md), phase 9. Milestones: [docs/roadmap/phase-9.md](../docs/roadmap/phase-9.md). Rules and columns: [README.md](README.md). Board questions: [BOARD_QUESTIONS_P6_P10.md](../docs/design/BOARD_QUESTIONS_P6_P10.md).

Exit condition: observe a home for a week from ZenArch, then one approved action end to end.

Rows are coarse: they are split again when phase 8 ends. A build row stays `design` until its design row is done.

**Safety first.** This phase touches the physical world, so these rules come before any row:
- **Observe first.** A device plugin starts read only. Actions come after a week of observing, one kind at a time.
- **Safety-critical control stays with the device's own safety system** (ENTITY-MODEL section 4). For ZenArch it is L4: never from a model, in any mode, and never a plugin. ZenArch never disables, overrides or replaces a safety function.
- **Every device action is at least L3:** the human approves each one, and the card shows the device, the action and its effect first. No autonomy rule or profile lowers it.
- **Desired state against actual state.** ZenArch checks the result from the device's own signals and reports a gap; it never retries alone.
- **A digital twin before any high-effect control.** High-effect actions wait until the place is modelled and observed.
- **Fail safe.** When ZenArch, the network or a plugin fails, the device keeps running on its own logic (ROADMAP rule 9).
- **No screen reading** (rule 13), **no passwords stored** (rule 4), **nothing sent off the PC silently** (rule 5).

## A. Life dashboard (M9-A)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P9-001 | Life dashboard, local only: calendar, mail and reminders; what is read, from where, where it stays, its sensitivity label | design | ✅ done | any | - | [design](../docs/design/P9-001-life-dashboard.md) |
| P9-002 | Core: calendar events from the local source the board picks (Q16), labelled S2, never sent | feat | 🟢 ready | any | P9-001, P4-029 | [Q16](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P9-003 | Core: mail headers (sender, subject, time) from the local source the board picks (Q16); bodies only on request | feat | 🟢 ready | any | P9-001, P4-029 | [Q16](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P9-004 | Core: reminders as tasks with a due time, through the recurring scheduler | feat | 🟢 ready | any | P9-001, P3-015 | - |
| P9-005 | UI: the day view (events, reminders, tasks, mail count), simple mode first | feat | 🟢 ready | any | P9-009 | - |
| P9-006 | Test: a day planned from fixtures: events, reminders and tasks in one view, nothing sent (milestone M9-A) | test | 🟢 ready | any | P9-005, P9-003 | - |
| P9-007 | Docs: `docs/life.md` (what is read, what never leaves the PC) | docs | 🟢 ready | any | P9-006 | - |
| P9-008 | Core: life sources in the control document `life.json` (calendar folders, mail folders or one mbox file), human source only, audited `life.change` | feat | 🟢 ready | any | P9-001, P3-025 | - |
| P9-009 | Server: `GET /api/life/day` (events, reminders, tasks, mail count) and the human route for sources, gated S2 | feat | 🟢 ready | any | P9-002, P9-003, P9-004, P9-008 | - |

## B. Voice and camera (M9-B)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P9-020 | Voice, local first: speech to text is not bundled in the core; push to talk only, a visible sign while listening; a spoken order becomes a card, never an action | design | ✅ done | any | - | [design](../docs/design/P9-020-voice.md) |
| P9-021 | Camera on explicit request only: one photo or a short clip, a visible sign, labelled S2, kept in the data home | design | ✅ done | any | - | [design](../docs/design/P9-021-camera.md) |
| P9-022 | Plugin: speech to text in the way the board picks (Q17), isolated, off by default | feat | 🟢 ready | any | P9-020, P4-015 | [Q17](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P9-023 | Core: a spoken order becomes a draft card with the text shown; the human confirms before any action | feat | 🟢 ready | any | P9-020, P9-028 | - |
| P9-024 | UI: push-to-talk button with a visible sign while listening | feat | 🟢 ready | any | P9-022, P9-023 | - |
| P9-025 | UI: camera capture on request into the capture route | feat | 🟢 ready | any | P9-021, P6-064 | - |
| P9-026 | Test: a recorded spoken order reaches a card and nothing runs before the human confirms (milestone M9-B) | test | 🟢 ready | any | P9-022, P9-023 | - |
| P9-027 | Docs: `docs/voice.md` (where audio goes, the camera rule) | docs | 🟢 ready | any | P9-026 | - |
| P9-028 | Server: `POST /api/voice/transcribe` on loopback: the clip in memory to the `speech-to-text` plugin, refused when that plugin declares `net`, size and time limits | feat | 🟢 ready | any | P9-022 | [design](../docs/design/P9-020-voice.md) |

## C. Browser and computer control (M9-C)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P9-040 | Browser and computer control through the connected model's native tools; ZenArch never drives a screen itself; every action passes the policy engine at its level | design | ✅ done | any | - | [design](../docs/design/P9-040-computer-control.md) |
| P9-041 | Core: classify browser and computer actions into L0 to L4 (read, navigate, click, type, submit, download, pay) (pure table) | feat | 🟢 ready | any | P9-040, P2-021 | - |
| P9-042 | The decision hook covers the permission requests of the native browser and computer tools ([TO VERIFY] which tools ask through hooks) | feat | 🟢 ready | any | P9-040, P2-036 | - |
| P9-043 | Policy: passwords, payment details and account security at the level the board picks (Q18) | feat | 🟢 ready | any | P9-041, P2-032 | [Q18](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P9-044 | Card: the page or app, the action and its effect before approval | feat | 🟢 ready | any | P9-042, P9-047, P2-024 | - |
| P9-045 | Test: every browser and computer action in a fixture passes a card at its risk level (milestone M9-C) | test | 🟢 ready | any | P9-043, P9-044 | - |
| P9-046 | Docs: `docs/computer-control.md` (what ZenArch sees, what it never does) | docs | 🟢 ready | any | P9-045 | - |
| P9-047 | Core: the host list in the control document `computer.json` (payments, account security), human source only, audited `computer.change` | feat | 🟢 ready | any | P9-040, P3-025 | [design](../docs/design/P9-040-computer-control.md) |

## D. Devices and places (M9-D)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P9-060 | Safety model for devices and places: observe first, L3 with approval, safety-critical control left to the device (L4), digital twin, desired against actual state, failing safe | design | ✅ done | any | - | [design](../docs/design/P9-060-device-safety.md) |
| P9-061 | The device plugin family: manifest kind, capabilities, connections (examples: a home hub such as Home Assistant, MQTT, Matter), read only first | design | ✅ done | any | - | [design](../docs/design/P9-061-device-family.md) |
| P9-062 | Core: the `device` resource and its events in the entity model, observe only | feat | 🟢 ready | any | P9-061 | - |
| P9-063 | Policy: the deny list grows with safety-critical device control as the board fixes it (Q19); it is never a plugin | feat | 🟢 ready | any | P9-060, P9-072, P2-032 | [Q19](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P9-064 | Plugin: home hub adapter, read only, isolated, network reach as the board picks (Q20) | feat | 🙋 board | any | P9-061, P4-015 | [Q20](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P9-065 | Core: desired and actual state per device (pure fold), and a read-only digital twin of a place | feat | 🟢 ready | any | P9-062 | - |
| P9-066 | UI: places view: devices by room, state, last signal, or "not recorded" with the reason | feat | 🟢 ready | any | P9-065, P9-075 | - |
| P9-067 | Core: a device action is L3 or higher: the card shows the device, the action, the desired state and the effect; approval each time | feat | 🟢 ready | any | P9-063, P9-065, P9-074 | - |
| P9-068 | Core: an approved action that does not reach the desired state in time is reported, never retried alone | feat | 🟢 ready | any | P9-067 | - |
| P9-069 | Test: a fake home observed, one L3 action approved end to end, a safety-critical action refused in both modes (milestone M9-D) | test | 🟢 ready | any | P9-068, P9-073 | - |
| P9-070 | Vehicles and machines: read-only adapters only in this phase; no action row | design | ✅ done | any | - | [design](../docs/design/P9-070-vehicles-machines.md) |
| P9-071 | Docs: `docs/devices.md` (the safety model, what ZenArch never controls) | docs | 🟢 ready | any | P9-069 | - |
| P9-072 | Core: device action levels, a pure table `src/sensors/device-levels.mjs`: L4 for safety kinds, vehicles, machines and disable or override capabilities; L3 otherwise; a plugin can only raise | feat | 🟢 ready | any | P9-060, P9-062 | [design](../docs/design/P9-060-device-safety.md) |
| P9-073 | Test fixture: a fake home plugin (lamp, thermostat, door contact, smoke sensor, meter, car) with seven days of recorded states, isolated, no `net`, no `exec` | test | 🟢 ready | any | P9-062, P4-015 | [design](../docs/design/P9-061-device-family.md) |
| P9-074 | Core: device settings in `devices.json` (actions per device kind, all off) and the seven-day observe check, human source only, audited `device.change` | feat | 🟢 ready | any | P9-060, P9-062 | [design](../docs/design/P9-060-device-safety.md) |
| P9-075 | Server: `GET /api/devices`, read only | feat | 🟢 ready | any | P9-062 | [design](../docs/design/P9-061-device-family.md) |

## E. Phase exit (M9-E)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P9-080 | Observe a real home for a week from ZenArch, then one approved action end to end (exit condition) | test | 🙋 board | board | P9-069 | - |
| P9-081 | Release of phase 9: changelog, notes, package (version number: board) | chore | 🙋 board | board | P9-080 | - |
