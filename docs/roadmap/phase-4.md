# Phase 4: Hardening

**State:** built, in public preview since 0.2.0 (16/12/2026); its exit condition waits for real use. **Tasks:** [tasks/phase-4.md](../../tasks/phase-4.md). Levels and statuses: [README.md](README.md).

## Goal
ZenArch is safe to trust with more autonomy: third-party plugins run isolated, the audit proves itself, autonomy is set per agent and per kind of action, and a failure on either side never takes the other down.

## In this phase
- Plugin isolation and vetting, audit verification, sensitivity levels, autonomy ladder, budgets.
- Backup, restore and "forget this"; chaos and recovery tests; a security review.

## Not in this phase
- The public plugin registry (phase 8).

## Milestones

| ID | Milestone | What you get | Done when | Status | Tasks |
|---|---|---|---|---|---|
| M4-A | Plugin isolation | Third-party plugins in their own process under Node's permission model | An undeclared write by a plugin is refused (test) | ✅ done | P4-001, P4-010 to P4-016 |
| M4-B | Plugin check | Security and license check, sha256 manifest, pinned versions, one-command rollback | A changed plugin file is detected; rollback works | ✅ done | P4-002, P4-017 to P4-023 |
| M4-C | Audit verification | A command that verifies the hash chain | A tampered audit line is detected (test) | ✅ done | P4-003, P4-024 to P4-027 |
| M4-D | Sensitivity levels | Data marked by sensitivity, enforced before any send | A sensitive item is held back in a test | ✅ done | P4-004, P4-028 to P4-032 |
| M4-E | Autonomy ladder | Autonomy per agent, project and kind of action, never one global switch | The system never grants itself a permission (test) | ✅ done | P4-005, P4-033 to P4-038, P4-062, P4-063 |
| M4-F | Budgets and secret check | Budgets, and a secret check after every write | Over-budget work is stopped; a written secret is caught | ✅ done | P4-006, P4-039 to P4-045, P4-060, P4-061 |
| M4-G | Backup and forget | Backup, restore and "forget this" | A restore brings back the same state; forgotten data is gone | ✅ done | P4-007, P4-046 to P4-051 |
| M4-H | Chaos tests | Network cut, killed session, corrupt index | ZenArch recovers; force-stopping it never stops an agent tool | ✅ done | P4-008, P4-052 to P4-056 |
| M4-I | Security review | An internal review for 0.4.0, then an outside-eyes review of the whole core before 1.0 (board 15/12/2026) | No critical or high finding | 🔨 doing | P4-009, P4-057 to P4-059 |

## Exit conditions
From [ROADMAP.md](../../ROADMAP.md), phase 4: no critical or high finding (M4-I); an undeclared plugin write refused (M4-A); a tampered audit line detected (M4-C); autonomy per agent, project and kind of action (M4-E); stopping ZenArch never stops an agent tool (M4-H).
