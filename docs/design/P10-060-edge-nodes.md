# P10-060: edge nodes

Task [P10-060](../../tasks/phase-10.md), milestone M10-D. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Board question Q24 is answered A by the board's standing answer of 15/12/2026: nodes report only in phase 10.

## Problem
A user runs agents on a second machine (a home server, a work desktop). They want to see those agents in the cockpit without moving the policy engine or the audit log off the main PC. ROADMAP.md: the control plane apart from the data plane.

## Recommendation
1. **A node is ZenArch in report-only mode.** `zenarch node --cockpit <address>` runs the sensors and adapters of that machine, keeps its own journal, and forwards its events to a paired cockpit through the `/connect/events` and `/connect/heartbeat` routes of phase 5 (P5-013). It serves no UI and has no write route.
2. **Pairing.** A node pairs like any connection (P5-011, P5-012): a code on the cockpit screen, a connection of kind `node`, a token kept on the node in its data home, owner-only. Revoking it on the cockpit stops its reports at once.
3. **Reach.** On one PC (tests) the cockpit is `127.0.0.1`. Across machines the node reaches the cockpit's wider listener of phase 6 (Q1: a private network the user runs), with the same token. Nothing new listens on the cockpit.
4. **Control plane stays.** The policy engine, the audit log and the control state stay on the cockpit. In phase 10 a node takes no command (Q24, A). The hooks on the node still run its local policy hook, which needs no server (P2-030), so a cut-off node keeps its deny list.
5. **A cut-off node.** It keeps journaling locally and keeps the last 10,000 unsent events; when the cockpit is back, it sends them in order. Older ones stay in its own journal and the cockpit shows "n events not forwarded".
6. **What a node sends.** Events only, with the same redaction as every adapter: no file contents, no prompts, no secrets (the secret scanner runs on the node first). Labels above S1 are held by the send gate unless the owner raises the node's ceiling.
7. **On the map.** Each node is one node linked to the centre; its sessions hang under it (P10-063).

## Files and contracts
| File | Change |
|---|---|
| `src/cli/node.ts` (new) | the report-only mode |
| `src/core/connections.ts` | connection kind `node` |
| `src/core/node-forward.ts` (new) | pure queue of unsent events, its cap and its order |

## Limits
- 10 events per second per node and 10,000 queued; above, events are counted, not sent.
- A node with an unknown token gets 401, as any connection.

## Tests
- A second process on loopback pairs, reports two sessions, and the cockpit lists them under the node (milestone M10-D, local only).
- A revoked node's events get 401 and nothing is journaled on the cockpit.
- The forward queue keeps order across a cut-off and drops beyond its cap with a count.
- No route on a node accepts a command.

## Split
P10-061 (report-only mode), P10-066 (connection kind and forward queue), P10-063 (map), P10-064 (test), P10-065 (docs); P10-062 stays later (Q24, A).
