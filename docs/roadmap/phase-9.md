# Phase 9: Life, business and the physical world (after 1.0)

**State:** later; rows written 15/12/2026, still coarse until phase 8 ends. **Tasks:** [tasks/phase-9.md](../../tasks/phase-9.md). Levels and statuses: [README.md](README.md). Board questions: [BOARD_QUESTIONS_P6_P10.md](../design/BOARD_QUESTIONS_P6_P10.md).

## Goal
ZenArch reaches the human's day and the physical world, safely: observe first, act only with approval, and leave safety-critical control to each device's own safety system.

## In this phase
- A life dashboard (mail, calendar, reminders, local only); local voice first; the camera on explicit request.
- Browser and computer control through the connected model's native tools, under the policy engine.
- Devices and places, a plugin family outside the core: observe first, then limited actions at L3 with approval; vehicles and machines read only first; a digital twin before any high-effect control; desired against actual state.

## Five parts (board, 18/12/2026, P6-157)
The things in this phase share little. Each part below has its own permission model, its own isolated plugins and its own exit test, so a fault in one never touches another (a camera fault never touches coding agents). The milestones and rows stay where they are; this table says which part each one belongs to.

| Part | What | Permission model | Rows | Its own exit test |
|---|---|---|---|---|
| 9A Personal services | Mail, calendar, reminders; voice | S2 labels, local only; voice is push-to-talk, a spoken order becomes a draft card | P9-001 to P9-009, P9-020, P9-022 to P9-024, P9-026 to P9-028 | A day planned from ZenArch; a spoken order reaches a card and nothing runs before the human confirms |
| 9B Browser and computer | Control through the connected model's native tools | Every action at its level from `computer-levels.mjs`; payment and account hosts the human marked are L3 or higher | P9-040 to P9-047 | Every action passes a card at its risk level |
| 9C Home | Home hub, lamps, thermostats, doors, cameras, energy meters | Observe seven days first, then L3 actions per device kind, all off by default; the camera on request only | P9-021, P9-025, P9-060 to P9-069, P9-071 to P9-075 | A home observed for a week, then one approved action end to end |
| 9D Infrastructure and network | Routers, servers, network devices | Observe only in this phase; any action is L3 or higher; network access is never changed alone | [TO COMPLETE] rows when phase 8 ends | [TO COMPLETE] |
| 9E Physical devices | Vehicles and machines | Read only in this phase; safety-critical control stays with the device's own safety system (deny list) | P9-070 | A vehicle or machine read for a week with no action row |

## Milestones

| ID | Milestone | What you get | Done when | Status | Tasks |
|---|---|---|---|---|---|
| M9-A | Life dashboard | Mail, calendar and reminders, local only | A day planned from ZenArch | 🔨 doing | P9-001 to P9-009 |
| M9-B | Voice and camera | Local voice first; camera only on request | A spoken order reaches a card | 🔨 doing | P9-020 to P9-028 |
| M9-C | Browser and computer control | Through the model's native tools, under the policy engine | Every action passes a card at its risk level | 🔨 doing | P9-040 to P9-047 |
| M9-D | Devices and places | Home, cameras, energy, network as plugins; observe first, then L3 actions with approval | The exit week passes | 🔨 doing | P9-060 to P9-075 |
| M9-E | Phase exit | A real home observed for a week, then one approved action, then the release | The exit condition passes | 🙋 board | P9-080 to P9-081 |

## Exit condition
From [ROADMAP.md](../../ROADMAP.md), phase 9: observe a home for a week from ZenArch, then one approved action end to end (M9-D, checked in M9-E).
