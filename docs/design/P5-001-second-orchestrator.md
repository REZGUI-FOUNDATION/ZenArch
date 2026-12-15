# P5-001: a second orchestrator adapter

Task [P5-001](../../tasks/phase-5.md), milestone M5-A. Status: design, written 15/12/2026 by the phase 5 cloud run.

## Problem
ZenArch reads one agent company today (Paperclip, `src/adapters/paperclip/`). Milestone M5-A asks for a second one next to it, with its agents and their status in a test. It must stay read only, loopback only, with no key in ZenArch unless the board allows it (rule 4).

## Candidate: OpenClaw gateway
Facts read 15/12/2026 from the project's docs on GitHub (docs.openclaw.ai was not reachable from the cloud run):
- The gateway is "the local control plane for sessions, tools, events, and channel connections" ([README](https://github.com/openclaw/openclaw/blob/main/README.md)).
- Transport: WebSocket, JSON text frames; the first frame is a `connect` request with a role and scope; frames are `req`, `res` and `event` ([transport.md](https://github.com/openclaw/openclaw/blob/main/docs/gateway/protocol/transport.md)).
- Reads: `sessions.list` (rows carry `hasActiveRun` and `activeRunIds`), `sessions.describe`, `sessions.subscribe`; events `sessions.changed`, `session.message`, `presence` ([rpc-session-control.md](https://github.com/openclaw/openclaw/blob/main/docs/gateway/protocol/rpc-session-control.md), [rpc-bootstrap-and-events.md](https://github.com/openclaw/openclaw/blob/main/docs/gateway/protocol/rpc-bootstrap-and-events.md)). `agents.list` exists; its shape [TO VERIFY].
- Auth: a shared secret in `connect.params.auth.token` or `auth.password`; `gateway.auth.mode: "none"` skips it ([auth.md](https://github.com/openclaw/openclaw/blob/main/docs/gateway/protocol/auth.md)). The default bind and port of the gateway [TO VERIFY]; the Control UI is shown at `http://127.0.0.1:18789` ([configuration.md](https://github.com/openclaw/openclaw/blob/main/docs/gateway/configuration.md)).

### Checked on a real gateway (15/12/2026)
OpenClaw 2026.12.12 from npm, run on loopback with `openclaw gateway --dev --bind loopback --auth none`, read with `scripts/openclaw-fixture.mjs` (P5-021). The protocol docs cited below are the copies shipped in that package, under `docs/gateway/protocol/`.
- Engines: Node `>=24.16.0 <25 || >=26.1.0`. `--bind` defaults to loopback; `--dev` uses port 19001.
- At start the gateway tried to reach `telemetry.openclaw.ai`; the cloud run's network blocked it. ZenArch never starts the gateway, but the setup doc (P5-025) must say so.
- Handshake: the gateway first sends the event `connect.challenge` with `{nonce, ts}`. `connect.params.client.mode` must be one of `webchat`, `cli`, `ui`, `backend`, `node`, `worker`, `probe`, `test`; the docs example `"operator"` is refused with `INVALID_REQUEST`.
- **A device identity is required even with auth `none`**: without one the answer is `NOT_PAIRED` (`DEVICE_IDENTITY_REQUIRED`). The client sends an Ed25519 public key and signs the challenge (payload v3, see `auth.md`). On direct loopback the pairing is approved without a prompt, and `hello-ok.auth.deviceToken` carries a token for that device. So reading OpenClaw means ZenArch keeps a private key, and maybe the token: board question Q13.
- `handshake.md` lets a "trusted local backend client" (`client.id: "gateway-client"`, mode `backend`) skip the device on loopback, but only with the shared gateway token, and it is "reserved for internal control-plane RPCs". ZenArch is not that client.
- `sessions.list` rows carry `key`, `sessionId`, `label`, `displayName`, `agentId`, `kind`, `hasActiveRun`, `activeRunIds`, `updatedAt`, `archived`, `abortedLastRun`, `permissionModePending` and more; no error field was seen (no run failed in the test). `agents.list` gives `{defaultId, agents: [{id, name, identity, workspace, model}]}`.
- Events seen: `sessions.changed` (reasons `create`, `send`, `participants`, `agent.input.settled`), `session.message`, `chat`. `sessions.subscribe` answers `{subscribed: true}`.

Other candidates were not surveyed in depth; [docs/comparison.md](../comparison.md) lists the projects we know.

## Options
1. **OpenClaw, read only, over its WebSocket protocol.** Node 22+ has a global `WebSocket`, so no new dependency [TO VERIFY that it is stable in Node 24 without a flag].
2. **Wait for an orchestrator with a plain HTTP read API.** Simpler client, but no candidate is known yet.
3. **Use the `/connect` gateway (P5-003)** and let each orchestrator push to us. Depends on each project adding it.

## Recommendation: option 1
- A `src/adapters/openclaw/` folder like Paperclip: `normalize.ts` (allow-list, status mapping: `hasActiveRun` → working, else idle; errors → stuck [TO VERIFY which field holds an error]), `client.ts` (loopback `ws://` only, read scope only [TO VERIFY the scope name], refuses any method not on a read list), `plugin.ts` (subscribe, journal one `orchestrator.agents` record per change, `orchestrator.unreachable` / `reachable` as P4-054).
- First version: only gateways in auth mode `none` on loopback. A shared secret is a board choice (question Q10).
- A recorded, redacted fixture and a loopback fake gateway for tests, like `scripts/paperclip-fixture.ts`.

## Entity changes
None: rows use `AgentSnapshot` from `src/core/agents.ts` with `source: "openclaw"`.

## Security under the policy engine and rule 14
Read only: the client sends only `connect` and the read methods on its list; any other method name is a bug caught by a test. Loopback only. Message text is redacted before the journal. No commands to OpenClaw until a later phase, and then only through the policy engine.

## Tests
Normalizer on the fixture; the client refuses a non-loopback URL and a non-read method; the plugin journals only on change and shows an outage, then recovery, against a loopback fake.

## Split
Rows P5-021 to P5-025 in [tasks/phase-5.md](../../tasks/phase-5.md). Shared secret: board question Q10. Device key and token: board question Q13.
