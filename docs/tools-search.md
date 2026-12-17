# Find the tools already on this computer (P6-144, P6-145)

ZenArch looks for the agent tools and sessions that are already on your PC, so you do not type their addresses. Design: [P6-139](design/P6-139-nothing-silent.md) part 2. It only looks. **Nothing connects by itself.**

## Where
- The cockpit: the **+** button on the network map and in Connections, then **Search this computer**.
- The terminal: `zenarch tools` prints a table, `zenarch tools --json` prints JSON. It is read only; it knows the connection of Claude Code only (its settings file), the other tools show their connection in the cockpit.

## What it looks at
Three signs, in this order. Each sign is a fixed place in `src/core/tool-signs.ts`, not a scan.
1. **An address answers.** One `GET` on 127.0.0.1, a short limit, no key, no cookie, redirects refused, the answer capped. A status of 200 is not enough: the answer must carry the tool's own sign.
2. **A command is on the PATH.** ZenArch looks in the PATH folders for the file name (with PATHEXT on Windows). It **never runs** the command.
3. **The tool's data folder exists** in your home. Existence only.

## What it reads
Existence, names and counts. For an agent company tool that answers without a key: the names and the number of its companies. For Claude Code: the number of sessions touched in the last 7 days, from the file names and dates ZenArch already lists. Never a key, a conversation or a file body. See [PRIVACY.md](../PRIVACY.md).

## The result of each tool
| Field | Meaning |
|---|---|
| `found` | `running` (an address answered), `installed` (a command or a folder), `absent` |
| `via` | the signs that agreed: `address`, `command`, `folder` |
| `supported` | an adapter exists. `false` is "found, not supported yet": ZenArch says so and never pretends |
| `connected` | ZenArch is connected to it now |
| `state` | `ready` (can be connected, or is), `needs` (see `needs`), `error`, `absent` |
| `needs`, `code` | in words, and a stable word: `start`, `adapter`, `refused`, `slow`, `redirect`, `too-large`, `bad-answer` |
| `detail` | `companies` (names) and `count` |

A tool that asks for a sign-in is `needs` with `refused`: ZenArch uses no key. A failure of the whole search is `ZEN-CONN-04`; a tool that does not accept the connection is `ZEN-CONN-03` ([problems](problems.md)).

## By hand
**Add by hand** asks one thing, an address or a folder, and checks it at once. An address must be `http://` (or `ws://` for a gateway) on this computer. A folder must exist and be the data folder of a known tool. If nothing is found it says so, with `ZEN-CONN-04`.

## Connect, hide
- **Connect** turns the adapter of one ready tool on at the address that answered, and keeps that address in `control/tools.json` for the next start. Claude Code connects through its own card, which shows the plan first and makes a backup. **Connect all that are ready** presses each of those buttons, one after the other.
- **Hide** keeps a result out of the list. The hidden ids are in `control/tools.json`; adding the tool by hand shows it again.
- Routes (PC only, same origin, audited by counts and ids): `POST /api/tools/search`, `/api/tools/add`, `/api/tools/connect`, `/api/tools/hide`.

## The table of signs
Read 17/12/2026. `[TO VERIFY]` marks a guess or a page that did not name the item. What could not be confirmed is left out.

| Tool (role) | Address | Command | Folder in the home |
|---|---|---|---|
| Claude Code (interactive agent session) | none | `claude` ([setup](https://code.claude.com/docs/en/setup)) | `.claude`, or `CLAUDE_CONFIG_DIR` ([settings](https://code.claude.com/docs/en/settings), [env vars](https://code.claude.com/docs/en/env-vars)); sessions in `projects/` ([sessions](https://code.claude.com/docs/en/sessions)) |
| Paperclip (agent company) | `http://127.0.0.1:3100`, `GET /api/health` with the key `deploymentMode` [TO VERIFY the key]; then `GET /api/companies` ([repo](https://github.com/paperclipai/paperclip) names port 3100) | `paperclipai` ([repo](https://github.com/paperclipai/paperclip)) | `.paperclip` [TO VERIFY] (not in its docs; seen on an install) |
| OpenClaw (agent gateway) | `http://127.0.0.1:18789`, `GET /` whose page names the product [TO VERIFY] ([configuration](https://github.com/openclaw/openclaw/blob/main/docs/gateway/configuration.md)) | `openclaw` ([repo](https://github.com/openclaw/openclaw), [docs/openclaw.md](openclaw.md)) | `.openclaw` [TO VERIFY] |
| Gemini CLI (interactive agent session, no adapter yet) | none | `gemini` [TO VERIFY] ([site](https://geminicli.com)) | `.gemini` ([configuration](https://geminicli.com/docs/reference/configuration/)) |
| OpenCode (interactive agent session, no adapter yet) | none | `opencode` [TO VERIFY] ([site](https://opencode.ai)) | `.config/opencode` ([config](https://opencode.ai/docs/config/)) |
| Codex CLI (interactive agent session, no adapter yet) | none | `codex` ([config](https://developers.openai.com/codex/config-basic)) | `.codex` ([config](https://developers.openai.com/codex/config-basic)) |

The model gateways (Ollama, LM Studio and the others) have their own look, [local-model.md](local-model.md).

## Add a tool to the table
One entry in `src/core/tool-signs.ts` with the page each sign came from, and the same row here. A tool with no adapter stays "found, not supported yet" until one exists ([adapters](adapters.md)). Tests use fake places only: `test/tool-discovery.test.ts`.
