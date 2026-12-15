# P1-064: connect Claude Code from the cockpit in one click

Task [P1-064](../../tasks/phase-1.md), easy install. Status: design, written 15/12/2026 by the cloud run `lead-review`. The board answered L1 with A on 15/12/2026; the build rows are ready.

## Problem
Today the user connects Claude Code from a terminal: `zenarch setup` shows the change to Claude Code's user `settings.json` (hooks, status line wrapper, the lock hook, the reply allow rules), and `--yes` writes it after a backup. `zenarch channel` does the same for the channel plugin and asks one administrator question for the managed settings. A user who only opens the cockpit never sees these commands. The board wants it in one click, but the server only reads Claude Code's files today.

## What already exists
- `planInstall()` and `planRemove()` in `src/adapters/claude-code/setup.ts`: pure, they return the new settings and a list of changes in plain words.
- `writeSettings()`: a backup `settings.json.zenarch-backup-<stamp>`, then an atomic write. An unreadable file is left alone.
- Every write route of the server already checks the token, Host, Origin, same origin, JSON and size (`src/server/write.ts`), and audits.

## Options
| Option | Verdict |
|---|---|
| A. A "Connect Claude Code" card: the server shows the plan from `planInstall()`; the human clicks Connect; the server writes only that plan, after a backup | **Recommended** |
| B. The card shows the two commands to copy into a terminal; the server never writes | Safe, but not one click, and a non-technical user is lost |
| C. Write at the first start of the cockpit, without asking | Refused: the human must see the change first |
| D. Also run the administrator step (managed settings) from the browser | Refused: a UAC or sudo prompt started by a web request is a surprise and cannot work for sudo. That step stays with the installer and `zenarch channel` |

## Recommendation (option A)
1. **Show first.** `GET /api/connect-claude` returns the plan: the list of changes, the file it touches (`~/.claude/settings.json`, shown only in the local UI) and a plan id, the SHA-256 of the current file text and the planned text. No change: the card says "Claude Code is connected".
2. **Write on click.** `POST /api/connect-claude { plan }`, human source only, through the shared write checks. The server reads the file again and builds the plan again: if the plan id differs (the file changed meanwhile), it refuses with 409 and the card shows the new plan. Otherwise `writeSettings()` makes the backup and writes.
3. **Keep a backup and offer undo.** The answer names the backup. An "Undo" button restores that backup the same way (show, then click), only while the file still matches what ZenArch wrote.
4. **Audit.** `claude.connect` and `claude.connect-undo`, with the list of changes and no path or file content.
5. **The MCP entry.** The channel plugin of P1-071 and P1-072 already carries the MCP server. The card adds no hand-registered `zenarch` server, which would shadow the plugin (docs/chat.md). When the plugin is missing, the card shows `zenarch channel --yes` to copy, because that step needs the administrator.
6. **Policy engine.** Once P2-032 is merged, the write is an action of level L2 from the human source; an agent source is refused.

## Security
- The browser never sends a path or settings text: the server builds both.
- Other keys and other hooks stay as they are (`planInstall()` keeps them; tested already).
- Same-origin and token checks as every write route; no wider binding.
- No key, no token, no `ANTHROPIC_BASE_URL`, no change to how Claude Code runs (AGENTS.md rule 4).

## Tests (for the build)
- The plan shown equals the plan written; a file changed between show and click gives 409 and writes nothing.
- A backup exists after the write; undo restores it byte for byte; undo after a later change is refused.
- An unreadable settings file is left alone and the card says why.
- A request with another Origin, no token or an agent source writes nothing.
- Live check on the board PC (Windows, Git Bash), then macOS and Linux [TO VERIFY].

## Board question
**L1. How does the cockpit connect Claude Code?**
- A. One click after the plan is shown, with a backup and undo; the administrator step stays with the installer (recommended).
- B. Only show the commands to copy.
- C. Leave it to the installers.

Your answer: **A. One click after the plan is shown, with a backup and undo; the administrator step stays with the installer.** (board 15/12/2026)

## Split (after the answer)
Rows P1-102 to P1-105 in [tasks/phase-1.md](../../tasks/phase-1.md): the plan route, the write route with backup and audit, the card in the UI, undo and the docs.
