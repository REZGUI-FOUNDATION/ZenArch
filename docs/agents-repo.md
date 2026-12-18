# Connect your agents repo

Many teams give their agents one shared private Git repository: a registry of who is who, one card per agent, a kanban per mission, and Issues for the questions that wait for the human. ZenArch can read that repo and show it in the cockpit, so the board has one inbox. Reading never changes anything. The only writes are the acts you press yourself (see "Act from the cockpit"). Designs: [design/P5-051-agents-repo.md](design/P5-051-agents-repo.md) and [design/P5-062-one-cockpit.md](design/P5-062-one-cockpit.md).

The repo stays the source of truth. ZenArch never keeps a copy of it on disk, and never reads or stores a GitHub token (hard rule 4). Every act goes through `gh`, signed in by you.

What the cockpit shows: the Needs you inbox, the cloud agents, the domains, the Ready and Proposals lists, the missions and the gateway panel. The names of the repos are set in Settings.

## What the repo should contain
ZenArch reads only these things. Any other file is never asked for.

**`REGISTRY.md`**: one Markdown table with the columns `Agent`, `Role`, `Status`, `Reaches` and `Card`, and optionally `Scope` and `Reports to`. Columns are matched by their header name, not by position, so they may come in any order (the shared repo puts `Scope` second); extra columns are ignored. Only `Agent` is required.

```markdown
| Agent | Role | Status | Reaches | Card |
|---|---|---|---|---|
| Claude Code | lead; technical | registered 2026-12-18 | GitHub, local PC | [card](agents/claude-code.md) |
```

**`agents/<name>.md`**: one card per agent. A frontmatter block, then an `## Access` table. `agents/_TEMPLATE.md` is skipped.

```markdown
---
name: claude-code
display_name: Claude Code
platform: Claude Code
role: lead
projects: [agents-core]
registered: 2026-12-18
last_seen: 2026-12-18
scope: lab
reports_to: lead
cost: subscription
listens: yes
interval: every 60 min
standing_permissions: [read-repo]
---

## Access
| Resource | Read | Write | Status | Tested on |
|---|---|---|---|---|
| GitHub agents-core | yes | yes | verified | 2026-12-18 |
| Google Drive | | | unverified | |
```

**`missions/<mission>/kanban.md`**: one kanban per mission, with the sections `## To claim`, `## In progress` and `## Done`.

```markdown
# Kanban - first mission

## To claim
### T-01 Write the first report
- From: lead  To: reviewer
- Scope: the report of week 1
- Owner:
- Review: reviewer, cycle 1/3
- Updated: 2026-12-18
```

The cards may also carry `account` and `model`. `cost` is `free`, `subscription` or `metered`. `listens` is `yes` or `no`. `interval` counts when it starts with a number and a unit (`every 60 min`, `1h`, `every 60 minutes, 08:00-22:00`) or with `daily` or `hourly`; any other text is kept as it is and gives no health alarm.

**`DOMAINS.md`**: one Markdown table with the columns `Domain`, `Scope`, `Owner`, `Executors`, `Reports to` and `Notes`. `Executors` is a comma list or `all`. Columns are matched by name, in any order; extra columns are ignored.

**Issues**: an open Issue with the label `needs-board` waits for the human. Open Issues with the labels `ready`, `proposal` and `fetch-local` are read too. Pull requests are left out.

A file that does not parse gives what it can, plus a note. It never stops the rest.

## Connect it
1. Install the [GitHub CLI](https://cli.github.com/) (`gh`).
2. Sign in once:
   ```bash
   gh auth login
   ```
   The token stays in the store `gh` itself uses on your computer. ZenArch never reads it, asks for it or stores it. It also removes `GH_TOKEN`, `GITHUB_TOKEN` and the enterprise token variables from the environment of the `gh` it starts, so only your own `gh` sign-in counts.
3. Name the repos in the **Agents repos** card in Settings. Write each name as `owner/name`, then press Add. Remove works the same way. Only you can change the list, and each change is audited with the names. No repo is read until you name one.
   The card saves the list in `control/agents-repos.json` inside the ZenArch data home (`~/.zenarch`, or the folder in `ZENARCH_HOME`):
   ```json
   { "repos": ["owner/name"] }
   ```
   A name that does not match is ignored. The number of repos read is capped.
4. The new list is used at the next read: wait for the next read, or use the Refresh button. No restart is needed.

Your `gh` account must be able to read the repo. To act on it (comment, assign, create) it must be able to write Issues.

## What exactly is read
ZenArch starts `gh api --method GET` with a list of arguments (no shell), only on `repos/<owner>/<name>/...` of a repo you named. It never sends anything else.

| Call | Gives |
|---|---|
| `git/trees/HEAD?recursive=1` | The file list of the default branch, filtered to the four paths above, with sizes |
| `contents/<path>` (raw) | The text of `REGISTRY.md`, each card and each kanban |
| `issues?labels=<label>&state=open&per_page=50` | For each open Issue with `needs-board`, `ready`, `proposal` or `fetch-local`: number, title, link, created date, author login, labels and assignee logins |

- **Never the body of an Issue**, and never a comment, a pull request or any other file.
- **Limits:** at most 40 files per repo; a file over 256 KB is skipped; a call times out after 30 seconds; up to 50 Issues are read. When a limit cuts something, a note says so.
- **When:** at start, then every 5 minutes, and when you press Refresh. One read runs at a time.
- **Saving calls:** when the tree has not changed since the last read, the files are not fetched again; only the Issues are.
- A link to an Issue is kept only if it starts with `https://github.com/<owner>/<name>/issues/`.

## What is never stored
Everything lives in the memory of the running server.
- No file, no journal, no problem log entry and no log line holds anything from the repo. An audit entry of an act keeps only ids, never text (see below).
- A restart forgets it all and reads again.
- Only the names of the repos you wrote in `control/agents-repos.json` are on disk.

## Agents, health and domains
Cloud agents are grouped by scope: personal, lab, shared, then others. Each card shows who the agent reports to, its cost, whether it listens (and how often), and its health. The health comes from `last_seen` and `interval`, with the clock passed in:

| Health | Meaning |
|---|---|
| `ok` | Seen within its interval plus one day |
| `stalled` | Not seen for longer than that. It stands out on the card. |
| `manual` | The agent does not listen, or has no interval. No alarm. |
| `unknown` | It has never been seen, or it has no card |

A table lists the domains: domain, scope, owner, executors and who it reports to.

## Ready tasks and proposals
Two lists show the open Issues labelled `ready` (any able agent may claim one) and `proposal`. Each row shows the title, the labels, the assignees and a link to GitHub. Titles and labels are shown as text, never as HTML. Comment and Claim sit on each row.

## Platform links
A card that names a web host in its `platform` (for example `muse.ai`) gets an "Open this agent" link. ZenArch builds `https://<host>` from the first word that looks like a host. It never uses a URL taken whole from the repo. A command line platform (for example Claude Code CLI) gets no link.

## Act from the cockpit
You can act on a repo you named in Settings, from the cockpit, without opening GitHub. The verbs:

- **comment**: answer a `needs-board` Issue, or comment on a proposal or a ready task.
- **create**: a new Issue with the label `ready`.
- **assign**: assign an Issue to a GitHub login. Claim is assign with the login you type.
- **label**: add or remove one label.

How it works:
- Only you can act, from the local page. The route is a write route: not on the phone, and not for agents through MCP.
- An act is an action. It goes through the policy engine and is audited. The audit keeps the repo, the verb, the Issue number, and the label or login. It never keeps a title or a text.
- ZenArch runs `gh api` on `repos/<owner>/<name>/issues` only. The arguments are a list (no shell) and your text goes in on standard input, never in an argument or a log.
- If `gh` fails, ZenArch shows a short refusal and keeps your text in the form. The error text of `gh` is dropped, because it can name an account.
- After a success the repo is read again.

## Telegram alerts
A new `needs-board` Issue or `fetch-local` request can reach your paired Telegram chats. Each alert is one message: the title on one line and the link. Nothing else of the repo.

- It goes through the send gate, and ZenArch needs the autonomy allow rule for agent `agents-repo` and kind `send-message`. Without that rule nothing is sent. The switch "Telegram alerts for these repos" in Settings, Agents, writes or removes that rule (you only, audited), through the autonomy rules.
- What was already sent is remembered in memory only. After a restart, the first read sends only Issues created after the start, so old ones are not repeated.
- ZenArch keeps a chat id only as a hash, except while this switch is on. Then the Telegram chat id needed to send is kept in `repo-alerts-chat.key` in the ZenArch home (owner-only, never logged, journaled, audited or sent to the browser), learned from the paired chat's next message, so alerts survive a restart. Turning the switch off, or revoking the chat, deletes it. Until a paired chat has written one message, the state is "waiting for a message to the bot".

## Gateway panel
The Agents tab lists the local gateways (OmniRoute first, FreeLLMAPI as the backup) with up or down and their models. They come from the same detection as the connect screen. See [local-model.md](local-model.md).

You can pick a saved gateway and a model, type a task and send it once. The answer is shown as an **untrusted draft** with a model warning. It is not a decision, and the gateway model is never the lead. Gateway models are helpers only.

- The answer is kept in memory and can be copied. It is not stored.
- The audit keeps the gateway id, the model and the sizes. It never keeps the text.
- There is no stream and the wait has a time limit.

## States and what to do
Each repo has one state.

| State | Meaning | What to do |
|---|---|---|
| `ok` | The last read worked | Nothing |
| `no-gh` | ZenArch did not find the `gh` program | Install GitHub CLI, then Refresh |
| `not-signed-in` | `gh` says it needs you to sign in | Run `gh auth login`, then Refresh |
| `lost` | Anything else: no network, a timeout, the repo name is wrong, your account cannot read it, or the answer was not understood | Check the name and your access (`gh api repos/owner/name`), then Refresh |

When a read fails, ZenArch keeps the last good data and shows it under the new state, with the time of the last good read. Before the first good read there is nothing to show.

If `control/agents-repos.json` is damaged, no repo is read until you fix it. [TO VERIFY] whether the cockpit tells you; the code returns a note that the plugin does not show yet.

## Who sees it
The content of the repo is private (sensitivity S2). It is served only by the local cockpit routes `GET /api/agents-repo` and `POST /api/agents-repo/refresh`, to the page on this PC. The refresh, the repos list, the act route `POST /api/agents-repo/act` and the gateway ask route are write routes and go through the shared write checks.

It is not on the phone, not in the MCP tools, not in the CLI, not in the copied report and not in the facts given to a chat model. [TO VERIFY] for the phone: no phone route uses it in the code today; a test (P5-058) is planned.

## Turn it off
Remove the names in the Agents repos card in Settings. At the next refresh nothing is read and the memory of the old repos is cleared. The plugin also stops when the server stops.
