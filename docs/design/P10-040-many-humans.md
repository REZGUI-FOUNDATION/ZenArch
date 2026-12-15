# P10-040: many humans, roles and multi-approval

Task [P10-040](../../tasks/phase-10.md), milestone M10-C. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Board question Q23 is answered A by the board's standing answer of 15/12/2026.

## Problem
Today ZenArch knows one human: whoever holds the start token on `127.0.0.1`. A family or a small team wants a second person to see or approve, and some actions to need two approvals. Rule 4 forbids a password vault; rule 6 keeps any wider listener behind authentication and off by default.

## Recommendation
1. **Identities.** Control document `humans.json`: `{ v: 1, humans: { <id>: { name, role, created, revoked? } } }`. `id` is `human-` and 8 hex digits. Roles: `owner` (one, the PC's user, created on first start), `approver`, `viewer`. Only the owner adds, changes or revokes a human, from `127.0.0.1`; each change is audited `human.change`. At most 20 humans.
2. **Sign-in, never a password.** A human signs in from their own device by pairing, as a phone does (P6-001 and P6-004): a code shown on the owner's screen, then a random token in an `HttpOnly` cookie, only its hash stored. The pairing belongs to that human id. Sign-in happens on the wider listener of phase 6 (P10-042); on `127.0.0.1` the start token is the owner.
3. **The source names the human.** Every write from a signed-in human carries `source: { kind: "human", id: "<human id>" }`, so the audit log shows who did what. A viewer's write is refused at the route, before the policy engine.
4. **Multi-approval (Q23, A).** When more than one human has the approver role (the owner counts as an approver), an L3 action needs two distinct approvers and an L2 action one. The owner may raise the count per kind of action in `approvals-required.json`, never below one, and never above the number of approvers (refused with a sentence). A deny from any approver ends the request.
5. **Pure fold.** `src/core/multi-approval.ts`: `required(level, kind, settings, approvers)` and `tally(answers) -> { state: "waiting" | "approved" | "denied", by: [...], missing }`. The decision answer route records each answer as a record; the action runs only when the tally says approved. The same human answering twice counts once.
6. **The connection manager (P10-045).** A read-only list of connections: the tool, the account name the tool reports, the sign-in kind (the tool's own sign-in, an OS credential store, a token held by the tool) and where the credential lives. It never reads, copies or stores a credential; reading the sign-in files of an agent tool stays D1 of the deny list.

## Files and contracts
| File | Change |
|---|---|
| `src/core/humans.ts` (new) | `readHumans`, `changeHuman` (owner only), pure `roleOf(source)` |
| `src/core/multi-approval.ts` (new) | `required`, `tally` (pure) |
| `src/server/decisions-route.ts` | an answer is one vote; viewers refused (P10-044, with the policy run's files) |

## Limits
- One owner; the owner cannot be revoked or demoted from the API.
- A request waiting for a second approval expires after 24 hours, as "not approved".
- Live use needs the wider listener (P6-003), so a second person on another device waits for phase 6.

## Tests
- With two approvers, one approval of an L3 action leaves it waiting; the second approves it; the same human twice counts once.
- A viewer's answer gets 403 and writes only its audit line.
- The owner cannot set an L3 count to zero; a count above the approvers is refused.
- An agent source cannot change `humans.json`.

## Split
P10-041 (identities), P10-048 (the pure tally), P10-042 (sign-in), P10-043 (into the policy engine), P10-044 (card), P10-045 (connection manager), then P10-046 and P10-047.
