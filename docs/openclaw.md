# OpenClaw adapter: setup and limits

ZenArch can read the sessions of an [OpenClaw](https://github.com/openclaw/openclaw) gateway that runs on your own PC and show them next to your other agents. It only reads. Design: [docs/design/P5-001-second-orchestrator.md](design/P5-001-second-orchestrator.md). Checked against OpenClaw 2026.12.12 on 15/12/2026.

## Turn it on
The adapter is off by default. Start ZenArch with the gateway's address:

```bash
zenarch --openclaw ws://127.0.0.1:18789
```

Use the port your gateway listens on. Only `ws://` on this PC is accepted (`127.0.0.1`, `localhost` or `[::1]`); any other address is refused before a connection is made.

If your gateway runs in token mode (`openclaw gateway --auth token`), give ZenArch the same token once. It reads one line from standard input, so the token never appears in your shell history or the process list:

```bash
zenarch openclaw secret
```

`zenarch openclaw secret --remove` deletes it.

## What ZenArch keeps
- **A device key**, `openclaw-device.key` in the ZenArch home, owner-only, left out of `zenarch backup`. OpenClaw refuses any client that does not sign its connection with a device key, even when the gateway needs no password. On this PC the gateway accepts the key without a prompt. The key opens nothing else (board answer Q13).
- **The gateway token**, only if you set one: `openclaw-gateway.key` in the ZenArch home, owner-only, never logged, never sent to the browser and left out of `zenarch backup` (board answer Q10). Setting or removing it is written to the audit log, without the value.
- **Not kept:** the device token the gateway sends back after each connection. ZenArch signs each new connection instead.

## What it reads
Every 30 seconds ZenArch connects, asks `sessions.list` with the `operator.read` scope, and closes. The only methods it can send are `sessions.list` and `agents.list`; anything else is refused in the code. One `orchestrator.agents` record is written to the journal only when the list changes.

| OpenClaw session | ZenArch |
|---|---|
| has an active run | working |
| no active run | idle |
| archived | ended |

When the gateway cannot be reached, one "unreachable" record is written, and the first good read after it writes "reachable".

## Limits
- Read only: ZenArch never starts, stops or sends a message to an OpenClaw session.
- A failed run and a pending permission are not shown yet: no run failed while we recorded the test data, and the meaning of `permissionModePending` is [TO VERIFY].
- The default address `ws://127.0.0.1:18789` comes from OpenClaw's configuration docs [TO VERIFY]; `openclaw gateway --dev` listens on 19001.
- When it starts, the OpenClaw gateway itself tried to reach `telemetry.openclaw.ai` in our test. That is OpenClaw's own traffic, not ZenArch's; see OpenClaw's docs to turn it off.
