# P5-051: the shared agents repo plugin

Task [P5-051](../../tasks/phase-5.md). Status: design, written 18/12/2026. Board decision of 18/12/2026: urgent, the board already uses such a repo every day.

## Problem
Agents from several vendors (an interactive session on the PC, cloud assistants, review bots) share one private Git repository as their base: a registry, one card per agent, mission kanbans and Issues. The board reads it on GitHub, apart from the cockpit. ZenArch should show it in the cockpit, next to the local sessions, and put the Issues that wait for the board in "Needs you", so the board keeps one inbox.

The repository stays the source of truth. ZenArch reads it, shows it and acts locally; it never keeps a copy of its content on disk.

## What is read (the format, as it is used on 18/12/2026)
- `REGISTRY.md`: one Markdown table, columns `Agent | Role | Status | Reaches | Card`; `Card` links to `agents/<name>.md`. Columns are matched by header name, not position; extra columns are ignored (`Scope` and `Reports to`, P5-063, are read by name).
- `agents/<name>.md` (not `_TEMPLATE.md`): YAML frontmatter with `name`, `display_name`, `platform`, `role`, `registered`, `last_seen` (dates `YYYY-MM-DD`), and a `## Access` table `Resource | Read | Write | Status | Tested on`, where `Status` is `verified` or `unverified`.
- `missions/<mission>/kanban.md`: sections `## To claim`, `## In progress`, `## Done`; each task is `### T-01 <title>` followed by `- Field: value` lines (`From`, `To`, `Authority`, `Base`, `Scope`, `Owner`, `Result`, `Review: <agent>, cycle n/3`, `Updated: YYYY-MM-DD`; two fields may share a line).
- Open Issues with the label `needs-board`.
Any other file is never read. A file that does not parse gives what it can and a note; it never stops the rest.

## Options for the access
1. **The `gh` tool the human already signed in to.** ZenArch starts `gh api` with a list of arguments, without a shell, as `share-gh.ts` already does (P6-107). The token stays in the operating system's secret store, where `gh` keeps it; ZenArch never reads, asks for or stores it.
2. A token pasted into ZenArch and kept in its home. Breaks hard rule 4 ("never asks for or stores tokens") and adds a secret to guard.
3. A local clone. A copy on disk: refused by the board decision.

## Recommendation: option 1
- Only `gh api --method GET` on `repos/<owner>/<name>/...` of a configured repository; the path is built by ZenArch from an allow-list, never from repo content. The token variables of ZenArch's own environment are removed, as in `share-gh.ts`, so only the human's own sign-in counts.
- No `gh`, or not signed in: the panel says so with the one command to run (`gh auth login`); nothing else is tried.

## Design
- **Settings**: `control/agents-repos.json`, `{ "repos": ["owner/name", ...] }`, none by default (the plugin reads nothing until the human names a repo). Each name must match `^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$`. Written by the human (by hand or a later Settings card, P5-060).
- **Pure parsers** (`src/core/`): `agents-registry.ts` (P5-052) turns `REGISTRY.md` and the cards into agent cards; `mission-kanban.ts` (P5-053) turns a kanban into tasks. No I/O, no dates from the clock.
- **Plugin** (`src/adapters/agents-repo/`, P5-054): per repo, one call for the tree of the default branch (`git/trees/HEAD?recursive=1`); when its sha is the same as last time, the files are not fetched again. Otherwise it fetches `REGISTRY.md`, `agents/*.md` and `missions/*/kanban.md` (raw), at most 40 files and 256 KB each. Then one call for the open `needs-board` Issues (number, title, URL, created, author login; never the body). Every 5 minutes and on demand; one refresh at a time.
- **Memory only**: the result lives in one object in the server process. Nothing goes to the journal, the index, the audit log, the problem log or any file: a restart forgets it and reads again. Failures keep only a state word (`ok`, `lost`, `no-gh`, `not-signed-in`) and the time.
- **Route** (P5-054): `GET /api/agents-repo` gives the repos with their agents, missions, Issues, state and the time of the last read; `POST /api/agents-repo/refresh` reads now (shared write checks). Local UI only: not on the phone routes, not in the MCP tools, the CLI, the copied report or the assistant's facts. The content is private (sensitivity S2).
- **Needs you** (P5-055): each open `needs-board` Issue is one ask (`reason: "board-issue"`) with the repo, the title and a link to the Issue; it is answered on GitHub, never from ZenArch.
- **UI**: the Agents tab gets "Cloud agents" from the registry next to the local sessions, with platform, role, verified access and last seen (P5-056); a Missions panel shows one kanban per mission, three columns, owner and review cycle, each card linking to the file on GitHub (P5-057). Design skills: impeccable, emil-design-eng, animation-performance; no new motion beyond the existing ones.

## Security
- GET only, configured repos only, arguments without a shell, a timeout of 30 s, output capped at 1 MB per call.
- No token in ZenArch, no copy on disk, no content in logs: the acceptance test (P5-058) reads every file of the data home after a refresh and fails if a marker from the fake repo appears.
- Rendered as text: names and titles from the repo are shown with `<bdi>`, never as HTML; links are built by ZenArch (`https://github.com/<repo>/blob/HEAD/<path>`, the Issue URL only if it starts with `https://github.com/<repo>/issues/`).

## Tests
Parsers on the real formats above, with broken lines; the plugin with a fake `gh` program (a script given as the command, as in the `share-gh` tests); the route; the acceptance in P5-058.

## Split
Rows P5-052 to P5-059 in [tasks/phase-5.md](../../tasks/phase-5.md); P5-060 (a Settings card to name the repos) added by this design.
