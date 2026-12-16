# Phase 2: Decision room (current phase)

Every decision through one card. Scope and exit condition: [ROADMAP.md](../ROADMAP.md), phase 2. Rules and columns: [README.md](README.md). Part 2.1 (cockpit chat, #115) is built.

Exit condition: 100% of permission requests in watched sessions go through Needs-you for a week; every deny-list case refused in both modes; emergency stop under one second; a written and tested rule for replacing a lead session by a fresh one, with the core writing the hand-over brief.

## A. Decision hook ([#177](https://github.com/REZGUI-FOUNDATION/ZenArch/issues/177))

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-001 | Sensor `decide.mjs`: PermissionRequest hook, waits for an answer, fails open | feat | ✅ done | any | - | #180 |
| P2-002 | Server: list pending requests (read only, expired ones hidden) | feat | ✅ done | any | P2-001 | #177 |
| P2-003 | Server: write an answer (allow or deny + message) through the write-route checks, temp file + rename | feat | ✅ done | any | P2-002 | #177 |
| P2-004 | Live stream: an event when a request appears or is answered | feat | ✅ done | any | P2-002 | #177 |
| P2-005 | Audit: every answer in the hash-chained audit log with its source | feat | ✅ done | any | P2-003 | #177 |
| P2-006 | Clean expired pending and answer files at server start and every minute | chore | ✅ done | any | P2-002 | #177 |
| P2-007 | UI: the decision card (tool, short input, session, project, time left) with Allow and Deny | feat | ✅ done | any | P2-003, P2-004 | #177 |
| P2-008 | UI: deny with an optional message to the agent | feat | ✅ done | any | P2-007 | #177 |
| P2-009 | Test: fake hook, card, answer, hook output, end to end | test | ✅ done | any | P2-007 | #177 |
| P2-010 | Live check in a real Claude Code session: the native prompt is not delayed while the hook waits | test | ✅ done | day | P2-001 | #177 |
| P2-011 | `zenarch setup` installs the decision hook (shows the change; `--yes` writes) | feat | ✅ done | any | P2-010 | #177 |
| P2-012 | Docs: `docs/decisions.md` (how a request reaches the card, failing open, privacy) | docs | ✅ done | any | P2-007 | #177 |
| P2-013 | UI: count decision cards in the header, the Needs you tile and the side badge, as the Needs you panel does (P1-081) | bug | ✅ done | any | P2-007 | #177 |

## B. Risk per action (L0-L4)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-020 | Define L0-L4 for agent actions, with examples (board 15/12/2026) | design | ✅ done | board | - | [design](../docs/design/P2-030-policy-engine.md) |
| P2-021 | Core: classify a tool request into L0-L4 (pure, table driven) | feat | ✅ done | any | P2-020 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-022 | Test fixtures: classification of common tools (shell, edit, write, web fetch, MCP tools) | test | ✅ done | any | P2-021 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-023 | Card shows the risk level with its shape and word, not colour alone | feat | ✅ done | any | P2-021, P2-007 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-024 | Card shows the effect (what changes) and the source (who asked) of each command | feat | ✅ done | any | P2-007 | - |

## C. Policy engine and modes

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-030 | Policy engine contract: request in, allow / deny / ask out, with rule and reason | design | ✅ done | any | - | [design](../docs/design/P2-030-policy-engine.md) |
| P2-031 | Fixed deny list v1: six cases D1 to D6 (board 15/12/2026) | design | ✅ done | board | P2-030 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-032 | Core: policy engine module (pure) with the fixed deny list D1 to D6; it cannot be replaced by a plugin | feat | ✅ done | any | P2-021, P2-030, P2-031 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-033 | `normal` and `godmode`: what each mode allows without asking (board 15/12/2026) | design | ✅ done | board | P2-020, P2-030 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-034 | Core: modes in settings and in the policy engine | feat | ✅ done | any | P2-032, P2-033 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-035 | Test: every deny-list case refused in both modes (exit condition) | test | ✅ done | any | P2-034 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-036 | The decision hook asks the policy engine first: allow when the engine allows, else the card | feat | ✅ done | any | P2-034, P2-003 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-037 | Audit: every policy decision with its rule, mode and source; the server moves the hook's inbox lines to the audit log | feat | ✅ done | any | P2-032 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-038 | UI: mode switch in the godmode bar, with a clear word for the current mode | feat | ✅ done | any | P2-034 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-039 | Docs: `docs/policy.md` (modes, deny list, what never changes) | docs | ✅ done | any | P2-034 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-110 | Sensor: `policy.mjs`, a `PreToolUse` hook that prints only `deny` or `ask`, works with no server, and stays in the hook speed budget | feat | ✅ done | any | P2-034 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-111 | Core: splits compound shell commands (Bash and PowerShell) into parts for the classifier; what cannot be split is L2 or higher | feat | ✅ done | any | P2-020 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-112 | Core: personal deny list in `control/deny.json`, human source only, audited, empty at start | feat | ✅ done | any | P2-032 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-113 | Core and card: "always allow" for the same command in the same project, never for L3, human source only | feat | ✅ done | any | P2-032, P2-007 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-114 | UI: Settings lists for the personal deny list and the remembered approvals, with remove | feat | ✅ done | any | P2-112, P2-113 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-115 | Core and UI: the three days of watching: fixed list enforced, asks only counted, then the human turns the policy on | feat | ✅ done | any | P2-110, P2-037 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-116 | Setup: `zenarch setup --policy` (off by default until the live check P2-117) adds the policy hook with `onFailure: "block"` and the `permissions.deny` rules of D1 and D2 | feat | ✅ done | any | P2-110, P2-035 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-117 | Live check on a real PC: deny and ask in both modes, and the time the hook adds to each call. Normal mode, deny: checked 16/12/2026 ([policy.md](../docs/policy.md)). Ask in normal mode, the stop and the added time: checked the same day (median 157 ms on a dual-core i3, 93 of them Node starting). Left: one live session in godmode, and an answer typed in the native prompt | test | 🙋 board | board | P2-115, P2-116, P2-118, P2-119 | [design](../docs/design/P2-030-policy-engine.md) |
| P2-118 | How the decision hook knows an answer came from the server and not from an agent (#331); must be settled before the hooks are installed | design | ✅ done | any | P2-030 | [design](../docs/design/P2-118-answer-proof.md) |
| P2-119 | Answer proof: the server signs each answer with a key made at start (`decisions/answer.key`); the decision hook obeys only a matching mac and logs a refused answer | feat | ✅ done | any | P2-118 | [design](../docs/design/P2-118-answer-proof.md) |
| P2-120 | `zenarch doctor` reads who can open the data home on Windows and warns when another user or group can; tested on the Windows runner | feat | ✅ done | any | - | #332 |
| P2-121 | `zenarch token rotate`: a new server token, old cookies refused, an audit line; a shorter cookie life renewed while the UI is open | feat | ✅ done | any | - | #333 |
| P2-122 | Policy: a read of `decisions/answer.key` or `auth-token` is a D2 case, in the hook and in the `permissions.deny` rules of setup | feat | ✅ done | any | P2-116, P2-119 | [design](../docs/design/P2-118-answer-proof.md) |

## D. Needs-you tab

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-040 | Needs-you tab layout: two options for the board (R-40) | design | ✅ done | board | - | [design](../docs/design/P2-decisions.md) |
| P2-041 | UI: Needs-you tab, one list of decisions and waiting sessions, oldest first | feat | ✅ done | any | P2-040, P2-007 | [design](../docs/design/P2-decisions.md) |
| P2-042 | Count of open decisions in the tab name and the page title | feat | ✅ done | any | P2-041 | [design](../docs/design/P2-decisions.md) |
| P2-043 | Keyboard: allow, deny and next with single keys, shown in the shortcuts help | feat | ✅ done | any | P2-041 | [design](../docs/design/P2-decisions.md) |
| P2-044 | Phone layout of the decision card | feat | ✅ done | any | P2-041 | [design](../docs/design/P2-decisions.md) |
| P2-045 | Script: share of permission requests answered from Needs-you over the last 7 days (from the audit) | feat | ✅ done | any | P2-005 | - |

## E. Emergency stop

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-050 | What the stop does and never does (it never kills the agent tools, rule 9) | design | ✅ done | board | - | [design](../docs/design/P2-decisions.md) |
| P2-051 | Core and server: stop = deny every pending request and every new one until resume | feat | ✅ done | any | P2-050, P2-036, P2-110 | [design](../docs/design/P2-decisions.md) |
| P2-052 | CLI: `zenarch halt` and `zenarch resume` | feat | ✅ done | any | P2-051 | [design](../docs/design/P2-decisions.md) |
| P2-053 | UI: stop button, always visible, one confirm, resume | feat | ✅ done | any | P2-051 | [design](../docs/design/P2-decisions.md) |
| P2-054 | Test: stop takes effect in under one second (exit condition) | test | ✅ done | any | P2-051 | [design](../docs/design/P2-decisions.md) |

## F. Lead session and hand-over brief

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-060 | When to wake the lead session, and the brief format | design | ✅ done | board | - | [design](../docs/design/P2-decisions.md) |
| P2-061 | Core: build the brief from the situation report (pure, Markdown) | feat | ✅ done | any | P2-060 | [design](../docs/design/P2-decisions.md) |
| P2-062 | Wake the lead session with the brief (uses the existing launch) | feat | ✅ done | any | P2-061 | [design](../docs/design/P2-decisions.md) |
| P2-063 | The rule for replacing a lead session by a fresh one as its context grows | design | ✅ done | board | P2-060 | [design](../docs/design/P2-decisions.md) |
| P2-064 | Core: write the hand-over brief between the old and the new lead session | feat | ✅ done | any | P2-063, P2-061 | [design](../docs/design/P2-decisions.md) |
| P2-065 | Test: the replacement rule and the hand-over brief (exit condition) | test | ✅ done | any | P2-064 | [design](../docs/design/P2-decisions.md) |

## G. Situation report

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-070 | The situation report lists pending decisions with their age | feat | ✅ done | any | P2-002 | - |
| P2-071 | MCP: a read-only tool that lists pending decisions | feat | ✅ done | any | P2-002 | - |
| P2-072 | The situation report shows the risk level of each pending decision | feat | ✅ done | any | P2-021, P2-070 | - |

## H. Daily Review (simple)

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-080 | What the simple Daily Review shows (board picks from a short list) | design | ✅ done | board | - | [design](../docs/design/P2-decisions.md) |
| P2-081 | Core: daily summary from the journal and the audit (decisions, sessions, quota) | feat | ✅ done | any | P2-080 | [design](../docs/design/P2-decisions.md) |
| P2-082 | UI: Daily Review view | feat | ✅ done | any | P2-081 | [design](../docs/design/P2-decisions.md) |
| P2-083 | Save the Daily Review as a Markdown file in the data home | feat | ✅ done | any | P2-081 | [design](../docs/design/P2-decisions.md) |

## I. Attention manager

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-090 | Five attention levels, quiet hours and "why now?" (board approves) | design | ✅ done | board | - | [design](../docs/design/P2-decisions.md) |
| P2-091 | Core: the attention level of each alert (pure) | feat | ✅ done | any | P2-090 | [design](../docs/design/P2-decisions.md) |
| P2-092 | Settings: quiet hours | feat | ✅ done | any | P2-091 | [design](../docs/design/P2-decisions.md) |
| P2-093 | UI: "why now?" on every alert | feat | ✅ done | any | P2-091 | [design](../docs/design/P2-decisions.md) |
| P2-094 | Test: quiet hours hold back alerts below the chosen level | test | ✅ done | any | P2-092 | [design](../docs/design/P2-decisions.md) |

## J. Phase exit and release

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P2-100 | One week with every permission request through Needs-you (exit condition) | test | 🙋 board | board | P2-011, P2-041, P2-045 | - |
| P2-101 | Release 0.2.0, a public preview of phases 2 to 6: changelog, notes, package (board 16/12/2026: released before the week of P2-100, so everyone can try it) | chore | ✅ done | board | - | - |
