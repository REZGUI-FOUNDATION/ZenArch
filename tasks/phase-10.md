# Phase 10: Scale (after 1.0)

Encrypted sync between one user's devices, a single-file binary, many humans with roles and multi-approval, and edge nodes. Scope: [ROADMAP.md](../ROADMAP.md), phase 10. Milestones: [docs/roadmap/phase-10.md](../docs/roadmap/phase-10.md). Rules and columns: [README.md](README.md). Board questions: [BOARD_QUESTIONS_P6_P10.md](../docs/design/BOARD_QUESTIONS_P6_P10.md).

Exit condition: the maintainers' decision. The phase is still under consideration (💭 in ROADMAP.md).

Rows are coarse: they are split again when phase 9 ends. A build row stays `design` until its design row is done. Rules that bind this phase: the core stays MIT (ROADMAP.md); no relay or service run by the project sees user data in clear (rule 5); the identity and connection manager is never a password vault (rule 4); any wider binding needs authentication and is off by default (rule 6); the policy engine and the audit log stay in the cockpit, the control plane. The enterprise edition named in ROADMAP.md has no rows yet: it waits for board question Q25.

## A. Sync (M10-A)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P10-001 | End-to-end encrypted sync between one user's devices: what syncs (the control state, never the index), the transport, keys held only by the devices, the merge of append-only logs | design | ✅ done | any | - | [design](../docs/design/P10-001-sync.md) |
| P10-002 | Sync cryptography from Node's built-in `crypto` only ([TO VERIFY] which primitives), and pairing two devices with a code on both screens | design | ✅ done | any | - | [design](../docs/design/P10-002-sync-crypto.md) |
| P10-003 | Core: a sync pack of the control logs since a sequence number, encrypted and signed (pure) | feat | 🟢 ready | any | P10-002, P3-010 | - |
| P10-004 | Core: merge the append-only control logs of two devices, in order, duplicates dropped (pure) | feat | 🟢 ready | any | P10-001, P3-010 | - |
| P10-005 | Sync transport as the board picks (Q21) | feat | 🙋 board | any | P10-003, P10-004 | [Q21](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P10-006 | Device pairing for sync (code on both screens), list and revoke, audited | feat | 🟢 ready | any | P10-002, P6-004 | - |
| P10-007 | Test: two devices stay in step after changes on both; a revoked device gets nothing new (milestone M10-A) | test | 🟢 ready | any | P10-005, P10-006 | - |
| P10-008 | Docs: `docs/sync.md` (what syncs, who holds the keys, what a relay can see) | docs | 🟢 ready | any | P10-007 | - |
| P10-009 | Test: two data homes on one PC pair and exchange packs through files, both ways, and fold to the same tasks and receipts; nothing leaves the PC | test | 🟢 ready | any | P10-003, P10-004, P10-006 | [design](../docs/design/P10-001-sync.md) |

## B. Single-file binary (M10-B)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P10-020 | Single-file binary: Node's single executable applications ([TO VERIFY] `node:sqlite` and type stripping inside one), the UI files inside, signing | design | ✅ done | any | - | [design](../docs/design/P10-020-single-file.md) |
| P10-021 | Build script for one binary on one OS, run in CI | chore | 🟢 ready | any | P10-020 | - |
| P10-022 | CI: the binary of each OS runs `zenarch doctor` on a clean machine (milestone M10-B) | test | 🟢 ready | any | P10-021, P5-033 | - |
| P10-023 | Signing and notarisation of the binaries (board Q22: certificates and accounts) | chore | 🙋 board | board | P10-021 | [Q22](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P10-024 | Docs: install from the single file, with checksums | docs | 🟢 ready | any | P10-022 | - |
| P10-025 | Server: the UI files read from the binary's own assets when ZenArch runs as one file, from disk otherwise; same headers and path checks | feat | 🟢 ready | any | P10-021 | [design](../docs/design/P10-020-single-file.md) |

## C. Many humans (M10-C)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P10-040 | Many humans: identities, roles (owner, approver, viewer), multi-approval, sign-in; the identity and connection manager keeps who and how, never a password | design | ✅ done | any | - | [design](../docs/design/P10-040-many-humans.md) |
| P10-041 | Core: human identities and roles in the control state, owner source only, audited | feat | 🟢 ready | any | P10-040, P3-010 | - |
| P10-042 | Server: sign-in per human on the wider listener; the audit source names the human | feat | 🟢 ready | any | P10-041, P6-003 | - |
| P10-043 | Policy: multi-approval rules (how many approvers for a level or a kind of action), defaults as the board picks (Q23) | feat | 🟢 ready | any | P10-048, P2-032 | [Q23](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P10-044 | Card: the approvals so far and who still has to approve | feat | 🟢 ready | any | P10-043, P2-007 | - |
| P10-045 | Identity and connection manager: each connection with its tool, account name, sign-in kind and where its credential lives (the OS store or the tool), never the credential | feat | 🟢 ready | any | P10-040, P5-011 | - |
| P10-046 | Test: two people approve one action; one approval alone is not enough; a viewer cannot approve (milestone M10-C) | test | 🟢 ready | any | P10-042, P10-044 | - |
| P10-047 | Docs: `docs/many-humans.md` (roles, multi-approval, the connection manager) | docs | 🟢 ready | any | P10-046, P10-045 | - |
| P10-048 | Core: the multi-approval tally (pure): how many approvers a level or kind needs, distinct humans only, a deny ends it | feat | 🟢 ready | any | P10-041 | [design](../docs/design/P10-040-many-humans.md) |

## D. Edge nodes (M10-D)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P10-060 | Edge nodes: a node on another machine reports to the cockpit (data plane); policy and audit stay in the cockpit (control plane); pairing, transport, what a cut-off node does | design | ✅ done | any | - | [design](../docs/design/P10-060-edge-nodes.md) |
| P10-061 | Node: a report-only mode of `zenarch` that forwards its events to a paired cockpit through the `/connect` routes | feat | 🟢 ready | any | P10-060, P10-066, P5-013 | - |
| P10-062 | Commands to a node, after the cockpit's policy engine, signed and audited on both sides (board Q24) | feat | 🙋 board | any | P10-061, P2-032 | [Q24](../docs/design/BOARD_QUESTIONS_P6_P10.md) |
| P10-063 | UI: each node on the network map, linked only to the centre | feat | 🟢 ready | any | P10-061, P1-050 | - |
| P10-064 | Test: a second process as a remote node reports to the cockpit; an unsigned command is refused (milestone M10-D) | test | 🟢 ready | any | P10-061 | - |
| P10-065 | Docs: `docs/edge-nodes.md` | docs | 🟢 ready | any | P10-064 | - |
| P10-066 | Core: connection kind `node` and the pure forward queue of a node (order, cap, count of dropped events) | feat | 🟢 ready | any | P10-060, P5-011 | [design](../docs/design/P10-060-edge-nodes.md) |

## E. Phase exit (M10-E)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P10-080 | The maintainers decide that phase 10 is complete (exit condition) | test | 🙋 board | board | P10-007, P10-022, P10-046, P10-064 | - |
