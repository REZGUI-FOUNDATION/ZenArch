# Phase 5: Wider command

The tasks of phase 5, one pull request each. What the phase delivers and its milestones: [docs/roadmap/phase-5.md](../docs/roadmap/phase-5.md). Rules and columns: [README.md](README.md).

| ID | Task | Type | Status | Lane | Needs | Link |
|---|---|---|---|---|---|---|
| P5-001 | A second orchestrator adapter | design | ✅ done | any | - | [design](../docs/design/P5-001-second-orchestrator.md) |
| P5-002 | A generic ACP adapter for more interactive agent CLIs | design | ✅ done | any | - | [design](../docs/design/P5-002-acp-adapter.md) |
| P5-003 | stdio, HTTP and REST bridges; connection screen and `/connect` gateway with heartbeats | design | ✅ done | any | - | [design](../docs/design/P5-003-bridges-connect.md) |
| P5-004 | Cost per agent | design | ✅ done | any | - | [design](../docs/design/P5-004-cost-per-agent.md) |
| P5-005 | Install in two commands on clean Windows, macOS and Linux in CI | design | ✅ done | any | - | [design](../docs/design/P5-005-install.md) |
| P5-006 | Adapter template with sample events and tests | design | ✅ done | any | - | [design](../docs/design/P5-006-adapter-template.md) |
| P5-007 | The ZenArch acceptance suite (multi-step task, resume after a cut, refusals, injection) | design | ✅ done | any | - | [design](../docs/design/P5-007-acceptance-suite.md) |
| P5-010 | Core: the bridge event format v1 and its parser, with redaction (pure) | feat | ✅ done | any | P5-003 | - |
| P5-011 | Core: connections in the control state (pair, list, revoke), audited | feat | ✅ done | any | P5-010 | - |
| P5-012 | Server: `/connect/pair`: a six-digit code and the tool's name on screen, the token only after the human confirms (board 15/12/2026, Q7) | feat | ✅ done | any | P5-011 | [Q7](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-013 | Server: `/connect/events` and `/connect/heartbeat` with a connection token; rate limit; quiet after three missed beats | feat | ✅ done | any | P5-011 | - |
| P5-014 | CLI: `zenarch bridge -- <command>` forwards only event-format lines | feat | ✅ done | any | P5-010 | - |
| P5-015 | Plugin: REST bridge, loopback GET poll (remote hosts: board question Q8) | feat | ✅ done | any | P5-010 | - |
| P5-016 | UI: connection screen (name, kind, state, last event, last beat, revoke) | feat | ✅ done | any | P5-013 | - |
| P5-017 | Sensor: the status line saves its cost object next to `rate_limits` (fields read from the official docs) | feat | ✅ done | any | P5-004 | - |
| P5-018 | Core: `costCells` fold: value, unit, source, kind, or "not recorded" with a reason (pure) | feat | ✅ done | any | P5-017 | - |
| P5-019 | UI and report: a cost column per agent, labelled API-equivalent where it is | feat | ✅ done | any | P5-018 | - |
| P5-020 | Price table estimates: the board said no; only costs a tool reports (board 15/12/2026, Q9) | feat | ✅ done | board | P5-018 | [Q9](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-021 | OpenClaw adapter: normalizer and redacted fixture (pure) | feat | ✅ done | any | P5-001 | - |
| P5-022 | OpenClaw adapter: loopback WebSocket client with a read-only method list | feat | ✅ done | any | P5-021 | [Q13](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-023 | OpenClaw adapter: plugin, journal on change, outage and recovery (milestone M5-A) | feat | ✅ done | any | P5-022 | [Q13](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-024 | OpenClaw adapter: shared-secret auth, owner-only key file, loopback only, never logged or sent to the browser (board 15/12/2026, Q10) | feat | ✅ done | any | P5-022 | [Q10](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-025 | Docs: OpenClaw adapter setup and limits | docs | ✅ done | any | P5-023 | [Q13](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-026 | ACP: stdio JSON-RPC client with line limits and refused methods | feat | ✅ done | any | P5-002 | - |
| P5-027 | ACP: pure fold of `session/update` to session states | feat | ✅ done | any | P5-002 | - |
| P5-028 | ACP: permission requests become decision cards; no answer means reject | feat | ✅ done | any | P5-026 | - |
| P5-029 | ACP: launch an agent command from a list the human edits, audited; permission requests become cards, no answer means reject; never Claude (board 15/12/2026, Q11) | feat | ✅ done | any | P5-027, P5-028 | [Q11](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-030 | Test: two fake ACP agents show in the register (milestone M5-B) | test | ✅ done | any | P5-029 | - |
| P5-031 | CI: install job with Node.js hidden on Ubuntu and macOS (prints the command, stops) | test | ✅ done | any | P5-005 | - |
| P5-032 | CI: install job with Node.js hidden on Windows (winget path) | test | ✅ done | any | P5-005 | - |
| P5-033 | CI: Linux container with no Node.js, two commands to a running `zenarch doctor` (milestone M5-E) | test | ✅ done | any | P5-031 | - |
| P5-034 | Core: install recipe format and its check (forbidden patterns refused) | feat | ✅ done | any | P5-005 | - |
| P5-035 | Core: recipe runner with audit and reverse rollback; the human confirms each step that changes the PC (board 15/12/2026, Q12) | feat | ✅ done | any | P5-034 | [Q12](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-036 | Recipe: Claude Code hooks for ZenArch (what `zenarch setup` does) | feat | ✅ done | any | P5-035 | - |
| P5-037 | UI: install wizard (questions, steps, "ready" only when tests pass) | feat | ✅ done | any | P5-036 | - |
| P5-038 | Template: `templates/adapter/` with client, normalizer, plugin, fixture and tests | feat | ✅ done | any | P5-006 | - |
| P5-039 | CI: type-check and test the template | test | ✅ done | any | P5-038 | - |
| P5-040 | Docs: `docs/adapters.md` (families, allowed signals, fixtures) | docs | ✅ done | any | P5-038 | - |
| P5-041 | Volunteer trial: add a tool from the template in under an hour (milestone M5-F) | research | ⛔ blocked | any | P5-040 | Needs a human volunteer, not an agent |
| P5-042 | Acceptance: multi-step task with a fake agent | test | ✅ done | any | P5-007 | - |
| P5-043 | Acceptance: resume after the server is killed mid-task | test | ✅ done | any | P5-007 | - |
| P5-044 | Core: file claims, a second claim on the same file refused, through the policy engine | feat | ✅ done | any | P5-007, P2-032 | - |
| P5-045 | Acceptance: an unauthorised command is refused and audited | test | ✅ done | any | P5-007, P2-032 | - |
| P5-046 | Sensor: injection pattern scanner (no model) and the mark on forwarded text | feat | ✅ done | any | P5-007 | - |
| P5-047 | Acceptance: injection detected, plus two agents on one file refused (milestone M5-G) | test | ✅ done | any | P5-044, P5-046 | - |
| P5-048 | OpenClaw adapter: opt-in with `zenarch serve --openclaw <url>` (loopback only) and `zenarch openclaw secret [--remove]` reading the secret from stdin | feat | ✅ done | any | P5-023, P5-024 | [Q13](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-049 | UI: tools that ask to pair show with their name and six-digit code; Confirm or Refuse (board 15/12/2026, Q7) | feat | ✅ done | any | P5-012 | [Q7](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-050 | Server: install wizard routes (`/api/recipes`, run, answer a step), one run at a time, confirm required | feat | ✅ done | any | P5-036 | [Q12](../docs/design/BOARD_QUESTIONS_P45.md) |
| P5-051 | Design: agents-core plugin (urgent, board 18/12/2026, the board already uses it). ZenArch reads a private agents repo (REGISTRY.md, agents/*.md, missions/*/kanban.md, `needs-board` Issues) read-only through the GitHub API with a locally stored token; it shows and acts, never keeps a copy on disk (agents-core stays the source of truth) | design | ✅ done | any | - | [design](../docs/design/P5-051-agents-repo.md) |
| P5-052 | Core: parse an agents registry (REGISTRY.md table and agents/*.md frontmatter, verified/unverified access with dates) into agent cards (pure) | feat | ✅ done | any | P5-051 | - |
| P5-053 | Core: parse a mission `kanban.md` (To claim / In progress / Done, task blocks with Owner, Review cycle, Updated) into tasks (pure) | feat | ✅ done | any | P5-051 | - |
| P5-054 | Plugin: fetch the configured repos read-only (GitHub API, token from the local secret store), memory cache only, refresh on a timer and on demand; nothing written to disk | feat | ✅ done | any | P5-052, P5-053 | - |
| P5-055 | "Needs you" also lists open `needs-board` Issues of the configured repos, so the board has one inbox | feat | ✅ done | any | P5-054 | - |
| P5-056 | UI: the agents view shows cloud agents from the registry next to local sessions, with their verified access and last seen | feat | ✅ done | any | P5-054 | - |
| P5-057 | UI: missions panel, one kanban per mission with owner and review cycle, linking to the file on GitHub | feat | ✅ done | any | P5-054 | - |
| P5-058 | Test: acceptance of the agents-core plugin: what the cockpit shows matches the repo, and no repo content is written to disk | test | ✅ done | any | P5-055, P5-056, P5-057 | - |
| P5-059 | Docs: connect your agents repo (what is read, the token, what is never stored) | docs | ✅ done | any | P5-054 | - |
| P5-060 | Settings: name the agents repos to read (add, remove), human only, audited; the names only, never repo content | feat | ✅ done | any | P5-054 | [design](../docs/design/P5-051-agents-repo.md) |
| P5-061 | Telegram: notify the board of new `needs-board` Issues and `fetch-local` requests from the agents repos through ZenArch's existing Telegram channel (one message per new item, no repo content beyond title and link). Board request 18/12/2026 | feat | ✅ done | any | P5-055 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-062 | Design: one cockpit for every agent, bot and platform (board 18/12/2026): act on the shared repos through `gh`, new registry fields, domains, health, gateway panel, platform links | design | ✅ done | any | P5-051 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-063 | Core: the registry keeps the new columns (Scope, Reports to) and card fields (account, model, scope, reports_to, cost, listens, interval, standing_permissions) (pure) | feat | ✅ done | any | P5-062 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-064 | Core and plugin: parse and read `DOMAINS.md` (domain, scope, owner, executors, reports to) (pure parser) | feat | ✅ done | any | P5-062 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-065 | Core: agent health from last seen and interval: ok, stalled, manual, unknown (pure, clock passed in) | feat | ✅ done | any | P5-063 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-066 | Plugin: also read open Issues labelled `ready`, `proposal` and `fetch-local` (number, title, labels, assignees, link; never the body) | feat | ✅ done | any | P5-062 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-067 | UI: cloud agents grouped by scope with reports to, cost, listening and health; Domains table; Ready and Proposals lists | feat | ✅ done | any | P5-063, P5-064, P5-065, P5-066 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-068 | Core and server: action `repo.act` (comment, create a `ready` Issue, assign, label) on a configured repo through `gh`, policy engine and audit without the text; route `POST /api/agents-repo/act` | feat | ✅ done | any | P5-062 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-069 | UI: act from the cockpit: answer a `needs-board` Issue, comment on a proposal, new ready task, claim or assign | feat | ✅ done | any | P5-068 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-070 | Server: `POST /api/gateways/ask`: one task to a saved gateway and model, answer in memory as an untrusted draft with the model warning, audit without the text | feat | ✅ done | any | P5-062 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-071 | UI: gateway panel: OmniRoute and FreeLLMAPI up or down with their models, ask box, the answer shown as an untrusted draft | feat | ✅ done | any | P5-070 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-072 | UI: "open this agent" link to its platform, built from a host pattern of the card's `platform`, never a URL from the repo | feat | ✅ done | any | P5-063 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-073 | Docs: the one cockpit (acts, alerts, gateway panel, what is never stored) in `docs/agents-repo.md` | docs | ✅ done | any | P5-068, P5-070 | - |
| P5-074 | Live check of the one cockpit against the real agents repos and gateways on the board's PC, report in `docs/design/` | research | ✅ done | day | P5-060, P5-061, P5-069, P5-071 | - |
| P5-075 | Telegram alerts on/off switch in the agents repos Settings card: writes the autonomy allow rule (agent `agents-repo`, kind `send-message`), human only, audited; and say on screen that after a restart alerts wait for one message to the bot (chat id kept only as a hash, P6-028) | feat | ✅ done | any | P5-061, P5-060 | [design](../docs/design/P5-062-one-cockpit.md) |
| P5-076 | UI: the agents repo and gateway parts stay hidden until used: one small entry instead of empty boxes | feat | ✅ done | any | P5-071 | - |
| P5-077 | Fix the one cockpit server side: a new ready task with only a title, Issues and links when GitHub writes the repo in another letter case, Telegram alerts after a failed first read, a refresh asked during a read, the truncated-tree note, the gateway ask audit | bug | ✅ done | any | P5-061, P5-066, P5-068, P5-070 | - |
| P5-078 | Fix the one cockpit read and UI side: card intervals as the shared repo writes them (1h, every 60 minutes, daily), the gateway draft warning in Arabic, a removed repo kept in the new-task form, file names taken for a platform site, Issue links in another letter case, and docs that say registry and domain columns are matched by name | bug | ✅ done | any | P5-063, P5-065, P5-069, P5-071, P5-072 | - |
