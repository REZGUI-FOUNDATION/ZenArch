# Run log: live check of the one cockpit [P5-074]

Date: 18/12/2026. Checked: `origin/main` at `e40167ff` (Settings card, #746). Server from a worktree, `node src/cli/zenarch.ts serve --port 3791 --no-open --no-guardian --no-paperclip`, with `ZENARCH_HOME` set on the same command line to a temporary folder. The board's copy on port 3700 was not touched (it answered 401 before and after). `gh` used the board's own sign-in. Nothing was created, commented, assigned or labelled on the real repos.

Write calls used `curl` against `http://127.0.0.1:3791` with the headers `x-zenarch-token: <start token>`, `Origin: http://127.0.0.1:3791` and `content-type: application/json` (see `src/server/guard.ts`).

## Results
| # | Task | Check | Result |
|---|---|---|---|
| 1 | P5-060 | `POST /api/agents-repo/repos` with `["REZGUI-FOUNDATION/agents-core","REZGUI-FOUNDATION/rezguilab"]` then `GET /api/agents-repo` and `POST /api/agents-repo/refresh` | pass: both repos `state: "ok"`; agents-core has 9 agent cards (Claude Code, Muse personal, Muse lab, Pally personal, Pally lab, Duet, ChatGPT, Gateway models, Gemini) and 9 domains; rezguilab has 0 agents, 2 missions and 4 `needsBoard` Issues; `fetchLocal` is empty for both (the label does not exist yet); `notes` empty; `readAt` moves on refresh; `names` echoes the two names |
| 2 | no repo content on disk | `grep -rIl` over the whole temp home for "Muse Spark", "chief of staff", "Claude Code", "Identity v4", "knowledge-harvest", "claude-code-personal" | pass: none found. Only the repo names appear (`control/agents-repos.json`, `control/last-good/agents-repos.json`, and the audit entry `agents-repos.save` with before/after names) |
| 3 | P5-068 refusal | `POST /api/agents-repo/act` on `REZGUI-FOUNDATION/ZenArch` (not configured), verbs `comment` and `label` | pass: HTTP 422 `Refused: this repo is not one of the repos named in Settings.`; audit `action.deny` keeps `kind`, `repo`, `verb`, `number`, `label`, `rule`, `why`, `level`; the comment text sent (`x`) is not in the audit |
| 3b | | a first call with a wrong field name (`issue` instead of `number`) | pass: 422 `unknown field: issue`, audited as a deny |
| 4 | P5-070/071 | `POST /api/assistant/detect` | pass (run): OmniRoute 127.0.0.1:20128, FreeLLMAPI 127.0.0.1:31415 and :3001, Ollama and LM Studio all `absent`. No gateway ready, so no ask was made |
| 4b | | `POST /api/gateways/ask` with an unknown id | pass: 404 `no saved gateway has this id`; a body with the wrong field name gives 400. The real ask (draft, model warning, audit without prompt) is **not checked**: no gateway was up |
| 5 | P5-061 | no paired Telegram chat; server log and audit after all calls | pass: nothing sent; the log has only the start lines; the audit has 5 lines (watch start, repos save, 3 denies) and no send entry |
| 6 | UI | Built-in browser at `#agents` and `#settings` | pass: see below |

## UI seen (Arabic)
- Agents tab: "Cloud agents" with a Refresh button, a "new ready task" button, the two repos with the read time, 9 agent cards (state, platform, role, last seen, "access verified n of m", "open the card on GitHub"), "no agent in this registry yet" for rezguilab, the gateway panel (OmniRoute primary and FreeLLMAPI backup both "absent", a re-check button, "no saved and ready gateway, connect one first"), the Missions boards (knowledge-harvest and lims-study, with To claim / In progress / Done and the owner and review cycle).
- Settings: the agents repos card lists both names with a Remove button each, an input `owner/name` and an Add button, with the text that ZenArch reads through the user's `gh` and every change goes to the audit by names.

## Findings
1. Not checked: the gateway ask with a real model (no gateway running on the PC during the run). Re-run when OmniRoute is up.
2. The repo view has no `ready`, `proposal` or `fetch-local` lists yet beyond `needsBoard` and `fetchLocal` keys: P5-066 (Issues `ready` and `proposal`), P5-065 (health), P5-067 and P5-072 were still `ready` rows, so not expected. The UI shows a "new ready task" button already (P5-069).
3. In the rezguilab kanban, K-01 to K-05 show the same title ("Dump what you know about the lab"); this looks like the real data in `missions/knowledge-harvest/kanban.md`, not a parser bug [TO VERIFY].
4. `muse-lab` card: the note `registered is not a date YYYY-MM-DD` is returned and handled (card still shown). Expected.
5. The audit keeps repo names (config, not content). Acceptable under the design of P5-051.
6. A call with a field the route does not know (`issue`) is refused with a clear message; the real field is `number` (`src/core/repo-act.ts`).

No bug found in the code. The server was stopped at the end; only the temp home and its log were created.
