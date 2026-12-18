# Adapters

An adapter lets ZenArch read one tool. It is a small plugin: it reads the tool's own signals, turns them into ZenArch's records, and writes them to the journal. It never drives the tool. To write one, start from [templates/adapter/](../templates/adapter/README.md).

## The four families
| Family | What it is | Example in this repository | Records it writes |
|---|---|---|---|
| Harnesses (interactive agent sessions) | One agent working in a terminal or editor | `src/adapters/claude-code/` (hooks and session files) | `hook.*` lines from the sensor, session entries |
| Orchestrators (agent companies) | Many agents with roles, issues and runs | `src/adapters/paperclip/`, `src/adapters/openclaw/` ([setup](openclaw.md)) | `orchestrator.agents`, `orchestrator.unreachable`, `orchestrator.reachable` |
| Providers and gateways | Models and the routers in front of them | the local model gateway (`docs/local-model.md`) | settings and audit entries |
| Bots and other tools | Anything that can report its own state | the bridges: `/connect`, `zenarch bridge`, the REST bridge | `bridge.event`, `bridge.heartbeat`, `bridge.unreachable`, `bridge.reachable` |

## Signals an adapter may read
- The tool's **official read API** on this PC (loopback only), as its docs describe it.
- The tool's **official hooks** or **event stream**, through a sensor in `src/sensors/` (no dependencies, fails open).
- Files the tool writes for this purpose (session files, status files), read only.
- The bridge event format v1 (`src/core/bridge-event.ts`) for tools that report themselves.

Never the text on a screen (AGENTS.md rule 13), never a model guess, and never a key or token (rule 4).

## A bridge instead of an adapter
A tool you control can report itself with no adapter: it sends `{ "v": 1, "state": "working" | "idle" | "stuck" | "needs-you", "message"?: "...", "at"?: "<UTC time>" }`.
- Over HTTP: `POST /connect/events` and `/connect/heartbeat` with its own connection token in `x-zenarch-connection`. To get that token, the tool sends `POST /connect/pair` with `{"name", "kind"}` and shows the six-digit code it gets back. The same code and the tool's name appear on the connections screen; once you confirm, the tool's `POST /connect/pair/claim` with `{"pairing": id}` returns the token, once (board 15/12/2026, Q7). A pairing not confirmed within 5 minutes expires.
- Over stdout: run it as `ZENARCH_CONNECTION=<token> zenarch bridge -- <command>`; only lines in the event format are forwarded.
- Over a status URL on this PC: the REST bridge plugin polls it (GET, loopback only).

## Fixtures
Tests run on a recorded reply of the real tool, with private data removed. The Paperclip and OpenClaw adapters have recorders: `node scripts/paperclip-fixture.ts` and `node scripts/openclaw-fixture.mjs`. For a new tool, record one reply by hand, remove names, ids you do not need, keys and text, and keep the shape. Never invent a field the tool does not send; write [TO VERIFY] where you are not sure.

## Levels and the kit (P6-154)
Each adapter manifest carries `certification: { level }`: **experimental**, **compatible**, **verified** or **deprecated**.
- `node scripts/adapter-kit.mjs` runs each shipped adapter on its fixtures and prints seven checks: it finds sessions, reads events, survives a cut, a repeated and a late event, maps states, never leaks a secret, and keeps a decision as a decision. A check with no fixture says "no fixture".
- **compatible** means every check passed. A check that fails, or has no fixture, keeps the adapter **experimental**. The fixtures built by hand are in `test/fixtures/adapter-kit/` and say where their shape comes from.
- **verified** also needs `live: { date, evidence }` in the manifest and the same live check in `docs/verified.json` (state `live`, id `adapter-<name>`, see `docs/VERIFIED.md`). No adapter has one yet.
- `node scripts/adapter-kit.mjs --check` fails when a manifest has no level, claims more than the kit shows, or says experimental while every check passes. It runs in `npm test`.
- Settings lists the level of each shipped adapter (`GET /api/adapters`), and the map shows it in the panel of a tool.

## Checklist before a pull request
- Client: GET only, loopback only, timeout, redirects refused, no credentials.
- Normalizer: allow-list; unknown status words map to idle, never working.
- Plugin: journals on change only; one outage record and one recovery record; declared permissions match what it touches.
- Tests: the four of the template, on your fixture.
- A comment with the docs page and the date you read it.
