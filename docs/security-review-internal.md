# Internal security review, phase 4

Task P4-058, milestone M4-I. Done 15/12/2026 by the phase 4 cloud run against `main`, following the checklist in [design/P4-009-security-review.md](design/P4-009-security-review.md) and the doors in [threat-model.md](threat-model.md). This is a review by the agents that wrote much of the code: it is not the outside review (board question Q6, task P4-059).

Severity words: critical, high, medium, low.

## Results by area
| Area | Checked | Result |
|---|---|---|
| Server | `guard.ts`: exact loopback `Host` with port, `Origin` must be our own, token then `HttpOnly; SameSite=Strict` cookie, strict CSP and frame denial. `write.ts`: same origin, `Sec-Fetch-Site`, JSON only, 16 KiB body. POST only on the paths in `WRITE_PATHS`. | No new finding. A cross-site form cannot send JSON without a preflight, and the cookie is not sent cross-site. Cookie life: [#333](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/333), low. |
| Static files | `static.ts`: decoded path, no `..`, no hidden names, no `:` or `\`, then `resolveInside` | No finding |
| Files | `paths.ts` `resolveInside`: relative only, no NUL or drive prefix, real path of the deepest existing part (links followed and checked). Owner-only modes on POSIX. Temp then rename for control documents. | Windows access not checked: [#332](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/332), medium until checked |
| Sensors | `observe.mjs`: 1 MiB input cap, strings cut at 2000 characters, secrets redacted before writing, fails open. `decide.mjs`: prints allow or deny only, fails open, installed by `zenarch setup` since P2-011. | An agent could write a decision answer or a control document: [#331](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/331), high now that setup installs the decision hook; narrowed by the signed answers (P2-119) and the read rules (P2-122), not closed: an agent of the same user can still read the key |
| Plugins | `loader.ts` checks the accepted lock before import; `plugin-host.ts` runs a third-party plugin under the Node permission model with only its declared folders | Isolation stays off by default until the board answers Q1 (row P4-015). Known, not a new issue. |
| Network clients | Local model client and agent company client: loopback only, checked before each request, redirects refused, timeouts | No finding |
| Dependencies | `npm audit --omit=dev` in the root and `npm audit` in `ui/`: 0 vulnerabilities each (run 15/12/2026). CI also runs osv-scanner and dependency review. | No finding |

## Bugs found and fixed during phase 4 chaos tests
- A torn journal line swallowed the next record (fixed in P4-053).
- A corrupt `index.db` made the index fail to open (fixed in P4-052).
- An agent company outage was journaled but never shown, and recovery was not recorded (fixed in P4-054).

## What this review did not do
- No fuzzing, no penetration test, no review of the UI code beyond what the server serves.
- No test on a real Windows or macOS machine; CI runners only.
- No check of the agent tools' own security.
