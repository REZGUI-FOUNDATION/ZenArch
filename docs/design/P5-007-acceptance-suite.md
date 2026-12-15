# P5-007: the ZenArch acceptance suite

Task [P5-007](../../tasks/phase-5.md), milestone M5-G. Status: design, written 15/12/2026 by the phase 5 cloud run.

## Problem
ROADMAP (13/12/2026) asks for an acceptance suite: a multi-step task, resume after a cut, two agents on one file refused, an unauthorised command refused, injection detected. `npm run acceptance` already runs three end-to-end tests with no real agent (`test/acceptance*.test.ts`). The new cases need parts that do not exist yet: the policy engine (P2-032) for refusals, and a file-claim rule for two agents on one file.

## Options
1. **Extend the existing suite** with fake agents (scripts that play an agent's hooks and MCP side), one test file per promise.
2. **Run real agents in CI.** Needs accounts and keys in CI for the product path; refused (rule 4), and flaky.

## Recommendation: option 1
| Promise | How the test plays it | Depends on |
|---|---|---|
| Multi-step task | A fake agent takes a task from the task board, reports three steps through hooks; the report and the task card follow | tasks (`src/core/tasks.ts`) |
| Resume after a cut | Kill the server mid-task, start it again; the task, the journal and the decision state are the same; the agent keeps going (P4-056) | exists |
| Two agents on one file refused | Two fake agents claim the same file; the second claim is refused and both see why | a file-claim action under the policy engine (new row) |
| Unauthorised command refused | A fake agent asks for a command on the deny list; the policy engine refuses it, the audit log has the refusal | P2-032 |
| Injection detected | A fake tool returns text with a known injection pattern ("ignore previous instructions", hidden Unicode tags); ZenArch marks it and does not forward it to another agent unmarked | a pattern scanner in `src/sensors/`, no model (no built-in models in the core) |

## Security under the policy engine and rule 14
Tests only, plus two small core parts (file claims, injection marks) that go through the policy engine and the event bus.

## Tests
The suite itself, in CI on three systems, under `npm run acceptance`.

## Split
Rows P5-042 to P5-047 in [tasks/phase-5.md](../../tasks/phase-5.md). The policy-engine cases wait for P2-032.
