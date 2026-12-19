# Phase 6: Field communications (after 1.0)

**State:** built, in public preview since 0.2.0 (16/12/2026); its exit condition waits for real use. **Tasks:** [tasks/phase-6.md](../../tasks/phase-6.md). Levels and statuses: [README.md](README.md). Board questions: [BOARD_QUESTIONS_P6_P10.md](../design/BOARD_QUESTIONS_P6_P10.md).

## Goal
The human decides from the phone as well as from the PC, and every channel lands in one inbox.

## In this phase
- The same web UI on the phone (installable, with push), through the agent tool's native remote control or a private network the user chooses.
- The first chat channel (Telegram) and a bots lead; webhooks; one inbox for all channels.
- Self-repair that checks its own result, learns from it, and can share a repair with consent (P6-090, P6-091).
- A bots registry with one profile format, the attention manager on the phone, universal capture (photo, link, voice, screenshot sorted into the right project).

## Milestones

| ID | Milestone | What you get | Done when | Status | Tasks |
|---|---|---|---|---|---|
| M6-A | Phone | The same web UI on the phone, installable, with push | Decisions answered from the phone | 🔨 doing | P6-001 to P6-011 |
| M6-B | First chat channel | Telegram and a bots lead | A decision answered from the channel | ✅ done | P6-020 to P6-027 |
| M6-C | One inbox | Webhooks and one inbox for all channels | Every channel lands in one list | ✅ done | P6-040 to P6-047 |
| M6-D | Bots registry and capture | One profile format for bots; photo, link, voice and screenshot sorted into the right project | A capture reaches the right project | ✅ done | P6-060 to P6-068 |
| M6-F | Self-repair and shared learning | ZenArch reconnects, repairs itself, checks the result, learns from it, and shares a repair with your consent | Each fault of the list comes back or asks, with an incident | ✅ done | P6-090 to P6-107, P6-109, P6-110 |
| M6-G | Connect first | ZenArch finds the models on your computer, connects in one click, says hello, checks itself and stays connected | A new person gets a first reply without help | 🔨 doing | P6-125 to P6-147, P6-161 to P6-162, P6-167 |
| M6-H | Honest status | Each session shows how protected it really is; unknown is never shown as gone; ZenArch counts whether it works; each agent and adapter has a proven level | A person can tell from the screen what is watched, asked or guarded | ✅ done | P6-150 to P6-160 |
| M6-E | Phase exit | One real day decided from the phone, then the release | The exit condition passes | 🔨 doing | P6-080 to P6-081 |

## Exit condition
From [ROADMAP.md](../../ROADMAP.md), phase 6: a full working day decided from the phone (M6-A to M6-D, checked in M6-E).
