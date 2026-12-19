# P6-150: honest status

Board decision, 18/12/2026, after an outside review. ZenArch must never look safer, surer or more finished than it is. Seven additions go into the next release, with the release checks.

## 1. The protection level of each session (P6-151)
`PreToolUse` is a separate choice (`zenarch setup --policy`), and godmode is checked only by giving the hooks its payloads ([policy.md](../policy.md)). A person must not read "protected" where ZenArch only watches.
- Each session gets one level, made from signals only (rule 13):
  - **Watched** (مراقَبة فقط): the observation hook is seen; nothing is asked or refused.
  - **Asks you** (تسألك): the `PermissionRequest` hook is installed and seen in this session; the native allow rules still apply.
  - **Guarded** (محمية): the `PreToolUse` policy hook is installed and has answered in this session.
- A level is shown only when its hook was **seen in this session's journal**, not only installed. Installed but not seen: the lower level, with "installed, not seen yet".
- Godmode shows its own mark next to the level. The core keeps "checked with test payloads only" (`godmodeTestOnly`) until the live check P2-117 is done; board 18/12/2026: the user view does not show that text.
- Where: a small badge on each session row, in the chat header and on the map node. A tap explains what is controlled and what is not, in one sentence each, and offers **Turn on the guard** (`zenarch setup --policy`, shown as the plan and the backup first).

## 2. "Unknown", not "gone" (P6-152)
Today a row with no signal for a while becomes `gone` (`register.ts`). Silence is not an end.
- `gone` only when an end signal came (session end, ended row).
- No end signal and silence past the quiet limit: **unknown** (لا نعرف), with the time of the last signal.
- The map draws an unknown node dashed; the Sessions tab sorts it after live and quiet rows. Every count that says "working" leaves unknown rows out.
- One word for a silent session (board 18/12/2026, audit 2.5). The status reducer (`status.ts`) is the one source: a session that was working and gave no signal for 10 minutes is **unknown** (state "idle" with `silence: "unknown"`), never stuck. After 3 hours with no signal and no end signal, whatever it did last, it is **probably closed** (`silence: "probably-closed"`, heartbeat `probably-closed`): not working, not stuck and not needing you. A session that stopped and waits for a prompt is known (quiet) until then. "Stuck" stays only for an API error or a streak of tool failures. The register, the situation report and the MCP tools read the same field.

## 3. Numbers that say whether ZenArch works (P6-155)
Made by a script from the journal, the audit log and the control state (rule 11); shown on the Health page under **ZenArch's numbers** (أرقام ZenArch) and by `zenarch metrics [--json]`. Each number shows how many cases it is made of; under five cases it says "not enough yet".
- **Time to first reply**: from the first connect step to the first assistant reply.
- **Verified success**: tasks done with a passing proof, out of tasks claimed done.
- **Human help**: decisions and send-backs per finished task.
- **Repair success**: repairs that worked, out of the incidents where a repair was tried. Incidents where ZenArch only told the human are shown apart ("1 of 7 tried; 6 only told"), never as failed repairs (audit 18/12/2026).
- **Unknown time**: the share of session time spent unknown (a high number means signals are lost). Board 18/12/2026: time waiting for the human (after a stop, a question or a permission request) is known, and a session with no end signal counts only up to its last signal plus the quiet limit (15 min); after that it is probably closed, not unknown.
- **Guard tests**: the policy bypass suite (cases refused out of cases tried), from the last run of `scripts/guard-check.mjs`.

## 4. A reliability score for each agent (P6-153)
From the receipts and proof (P3-008), never from a model's opinion.
- Per register row and per role: verified success, average time, send-backs, stops without a report.
- Shown in the Agents tab and used by the plan (P7-090) to pick `who.kind: any`.
- Under five finished tasks: "new, no score yet". The score is a fact with its count, never a grade with a colour alone.
- Board 18/12/2026 (audit): two more sources of finished work. A done plan step (the operation runner) counts like a done task, verified only when its work receipt holds proof; its task is not counted twice. A done issue of an agent company assigned to an agent counts as finished for that agent, always as a claim (`claimedOnly`, with `orchestratorDone` saying how many): ZenArch holds no proof of it. The Paperclip adapter reads the done issues with one more GET, at most once in ten minutes.

## 5. Adapter certification (P6-154)
Each adapter manifest already carries a compatibility matrix. It gains a level and a kit that proves it.
- Levels: **experimental**, **compatible** (the kit passes on fixtures), **verified** (the kit passes and a live check has a date and a link), **deprecated**.
- The kit (`scripts/adapter-kit.mjs`) runs each adapter on its fixtures: finds sessions, reads events, survives a cut and a repeated or out-of-order event, maps states right, never leaks a secret, keeps a decision as a decision.
- CI refuses a manifest without a level, and `verified` without a live date. The Settings list and the map show the level.

## 6. Phase 9 in five parts (P6-157)
ROADMAP phase 9 mixes things that share nothing. It becomes five parts, each with its own permission model and exit test, so a camera fault never touches coding agents: **9A personal services** (mail, calendar, reminders, voice), **9B browser and computer**, **9C home**, **9D infrastructure and network**, **9E physical devices** (vehicles, machines). Docs only: `ROADMAP.md`, `docs/roadmap/phase-9.md`, `tasks/phase-9.md`.

## 7. The replay timeline (P6-156)
The journal and the audit log already hold what happened. A task or a session gets a timeline: the request, each tool use, each decision and who took it, each policy answer, the files changed, each problem code, the receipt.
- View only: a replay never runs anything again.
- Where: a drawer from a session row, a task card and a plan card. Filters: decisions, files, problems.

## Release checks in the same release (P6-158 to P6-160)
- **What was really tried** (P6-158): `docs/verified.json` holds, for each feature, its state (built, tested, tried live) with the date and the evidence link of each live try; `scripts/verified.mjs` writes `docs/VERIFIED.md` and the release notes table from it (`--check` in CI). Nothing reads "tried live" without a date and a link.
- **The flaky acceptance test** (P6-159): the P5-042 test that sometimes ends with `ECONNRESET` on Linux is made steady.
- **The memory number** (P6-160): `npm run measure:memory` on the reference laptop, written in the release notes; the goal is under 500 MB idle (board 18/12/2026).

## Limits
- No level, score or number is drawn from the screen or from a model.
- Nothing here changes policy; the level only reports it.
