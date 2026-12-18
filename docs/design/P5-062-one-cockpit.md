# P5-062: one cockpit for every agent, bot and platform

Task [P5-062](../../tasks/phase-5.md). Status: design, written 18/12/2026. Board decision of 18/12/2026: ZenArch is the board's one control interface, so the board stops switching between each agent, bot and platform.

## Problem
The agents-repo plugin (P5-051 to P5-059) shows the shared agents repo read-only: cloud agents, missions and `needs-board` Issues. The board still has to open GitHub to answer an Issue, open a task or claim one, open each platform to reach an agent, and open a terminal to ask a gateway model. The shared repo also grew: scopes (personal, lab, shared), a chain (`reports_to`), costs, listening schedules, standing permissions and domains with owners and executors.

## Rules that do not change
- The shared repo stays the source of truth. ZenArch reads it, shows it and acts on it through `gh`, signed in by the human; it never keeps a copy of repo content on disk and never reads or stores the token (hard rule 4, design P5-051).
- Everything goes through ZenArch (hard rule 14): an act on a repo is an action, through the policy engine and the audit log. The audit keeps the repo, the kind and the Issue number, never the text.
- Gateway models are helpers only: never the main model of an agent, never the lead. Their answer is an untrusted draft and keeps a model warning (evidence level E1 in the shared repo).
- Light: no new dependency, no new timer beyond the plugin's 5-minute read.

## What the repo has now (read 18/12/2026)
- `REGISTRY.md`: `Agent | Scope | Role | Status | Reaches | Reports to | Card`. Columns may be added at the end, never removed.
- Cards `agents/<agent>-<scope>.md`: new frontmatter fields `account`, `model`, `scope`, `reports_to`, `cost` (free, subscription, metered), `listens` (yes or no), `interval` (for example `every 60 min`), `standing_permissions` (a list).
- `DOMAINS.md`: `Domain | Scope | Owner | Executors | Reports to | Notes`; executors are a comma list or `all`.
- Labels: `needs-board`, `ready` (any able agent may claim), `proposal`, `question`, `handoff`. `fetch-local` (a request that the board's PC fetches something) [TO VERIFY: not a label yet on 18/12/2026; read when it exists].

## Design
1. **Settings card (P5-060).** The human names the repos to read: add, remove, the names only. Human only, audited (`agents-repos.save` with the names).
2. **More fields (P5-063, P5-064).** The registry parser keeps the new columns and frontmatter fields; a new pure parser reads `DOMAINS.md`. The plugin also fetches `DOMAINS.md`.
3. **Health (P5-065).** Pure: an agent whose `last_seen` is older than its interval plus one day is `stalled`; `listens: no` or no interval gives `manual` (no alarm); no `last_seen` gives `unknown`. Dates only, the clock is passed in.
4. **More Issues (P5-066).** Besides `needs-board`, the plugin reads open Issues labelled `ready`, `proposal` and `fetch-local`: number, title, labels, assignees, URL, created, author. Never the body.
5. **Cockpit view (P5-067).** Cloud agents grouped by scope, with reports to, cost, listening and health; a Domains table; a Proposals list; a Ready list.
6. **Act from the cockpit (P5-068, P5-069).** A new action kind `repo.act` with four verbs: `comment` (answer a `needs-board` Issue, comment on a `proposal`), `create` (a new Issue labelled `ready`), `assign` (assign or claim: add an assignee) and `label` (add or remove one of the known labels). Target: a configured repo. Run with `gh api --method POST|DELETE` on `repos/<repo>/issues...` only, arguments without a shell, the body passed through stdin, the same `ghProgram` as the read. The route is `POST /api/agents-repo/act`, a write (local UI only, not on the phone, not for agents through MCP). The plugin reads again after a success.
7. **Telegram alerts (P5-061).** After each read, every `needs-board` or `fetch-local` Issue not seen before goes to each paired Telegram chat: one message, title and link only, through the send gate. "Seen" lives in memory: the first read after a start only sends Issues created after the start, so nothing from the repo is written to disk.
8. **Gateway panel (P5-070, P5-071).** One panel lists OmniRoute (primary) and FreeLLMAPI (backup) with up or down and their models, from the existing detection (`/api/assistant/detect`). The board picks a saved gateway and a model, types a task and sends it once (`POST /api/gateways/ask`, a write, no stream, 120 s limit). The answer is shown as an untrusted draft with the model warning; it is kept in memory only and can be copied. The audit keeps the gateway id, the model and the sizes, never the text.
9. **Open this agent (P5-072).** Each cloud agent gets a link to its platform when the card's `platform` names a web host (`muse.ai`, `chatgpt.com`): ZenArch builds `https://<host>` from a host pattern, never a URL taken whole from the repo. A CLI platform gets no link.

## Not now
- Editing kanban files from the cockpit (needs a commit; the Issue verbs cover the board's daily acts).
- Sending a gateway answer into a repo under the model's name (the lead does it; later row).
- Discord or Slack (refused by the board for now, CONNECTIONS.md).

## Split
Rows P5-060, P5-061 and P5-063 to P5-074 in [tasks/phase-5.md](../../tasks/phase-5.md). Urgent: P5-060, P5-061, P5-068, P5-069, P5-070, P5-071.
