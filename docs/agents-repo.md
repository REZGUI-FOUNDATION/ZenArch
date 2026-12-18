# Connect your agents repo

Many teams give their agents one shared private Git repository: a registry of who is who, one card per agent, a kanban per mission, and Issues for the questions that wait for the human. ZenArch can read that repo and show it in the cockpit, so the board has one inbox. It only reads. Design: [design/P5-051-agents-repo.md](design/P5-051-agents-repo.md).

The repo stays the source of truth. ZenArch never writes to it, never keeps a copy of it on disk, and never reads or stores a GitHub token (hard rule 4).

Status on 18/12/2026: the reading, the local route and the refresh are built. The cockpit panels that show the result (Needs you, Agents, Missions) are tasks P5-055 to P5-057, and a Settings card to name the repos is P5-060. Until then you name the repos by hand, as below. [TO VERIFY] when those tasks are merged.

## What the repo should contain
ZenArch reads only these four things. Any other file is never asked for.

**`REGISTRY.md`**: one Markdown table with the columns `Agent`, `Role`, `Status`, `Reaches` and `Card`.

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

**Issues with the label `needs-board`**: an open Issue with this label is something that waits for the human. Pull requests are left out.

A file that does not parse gives what it can, plus a note. It never stops the rest.

## Connect it
1. Install the [GitHub CLI](https://cli.github.com/) (`gh`).
2. Sign in once:
   ```bash
   gh auth login
   ```
   The token stays in the store `gh` itself uses on your computer. ZenArch never reads it, asks for it or stores it. It also removes `GH_TOKEN`, `GITHUB_TOKEN` and the enterprise token variables from the environment of the `gh` it starts, so only your own `gh` sign-in counts.
3. Name the repos. Create `control/agents-repos.json` inside the ZenArch data home (`~/.zenarch`, or the folder in `ZENARCH_HOME`):
   ```json
   { "repos": ["owner/name"] }
   ```
   Write the name as `owner/name`. A name that does not match is ignored. At most 10 repos are read. No repo is read until you name one.
4. The new list is used at the next read: wait up to 5 minutes, or use the Refresh button. No restart is needed.

Your `gh` account must be able to read the repo. A Settings card to add and remove names is planned (P5-060).

## What exactly is read
ZenArch starts `gh api --method GET` with a list of arguments (no shell), only on `repos/<owner>/<name>/...` of a repo you named. It never sends anything else.

| Call | Gives |
|---|---|
| `git/trees/HEAD?recursive=1` | The file list of the default branch, filtered to the four paths above, with sizes |
| `contents/<path>` (raw) | The text of `REGISTRY.md`, each card and each kanban |
| `issues?labels=needs-board&state=open&per_page=50` | For each Issue: number, title, link, created date and author login |

- **Never the body of an Issue**, and never a comment, a pull request or any other file.
- **Limits:** at most 40 files per repo; a file over 256 KB is skipped; a call times out after 30 seconds; up to 50 Issues are read. When a limit cuts something, a note says so.
- **When:** at start, then every 5 minutes, and when you press Refresh. One read runs at a time.
- **Saving calls:** when the tree has not changed since the last read, the files are not fetched again; only the Issues are.
- A link to an Issue is kept only if it starts with `https://github.com/<owner>/<name>/issues/`.

## What is never stored
Everything lives in the memory of the running server.
- No file, no journal, no audit entry, no problem log entry and no log line holds anything from the repo.
- A restart forgets it all and reads again.
- Only the names of the repos you wrote in `control/agents-repos.json` are on disk.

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
The content of the repo is private (sensitivity S2). It is served only by the local cockpit routes `GET /api/agents-repo` and `POST /api/agents-repo/refresh`, to the page on this PC. The refresh is a write route and goes through the shared write checks.

It is not on the phone, not in the MCP tools, not in the CLI, not in the copied report and not in the facts given to a chat model. [TO VERIFY] for the phone: no phone route uses it in the code today; a test (P5-058) is planned.

## Turn it off
Remove the names from `repos` (or delete the file). At the next refresh nothing is read and the memory of the old repos is cleared. The plugin also stops when the server stops.
