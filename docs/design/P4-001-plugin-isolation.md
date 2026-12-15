# P4-001: third-party plugins in their own process

Task [P4-001](../../tasks/phase-4.md), milestone M4-A. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
`src/core/loader.ts` imports a plugin into the core's own process. A plugin can then read and write any file the user can, start programs and open sockets. The manifest already declares `permissions.fs`, `net`, `exec` and `actions` (`src/core/manifest.ts`), but nothing enforces them. Milestone M4-A is done when an undeclared write by a plugin is refused, in a test.

## Options
| Option | Isolation | Cost on a weak laptop | Verdict |
|---|---|---|---|
| A. `node:vm` context | None: the vm module is not a security boundary (Node docs) | Lowest | Refused |
| B. `worker_threads` | Shares the process; the permission flags apply to the whole process, not one worker | Low | Refused |
| C. One child process per plugin, `child_process.fork` with `--permission` and per-plugin `--allow-fs-read` / `--allow-fs-write` | Own memory, own crash, own permission set | One Node process each (tens of MB [TO VERIFY] on Node 24) | **Recommended** |
| D. OS sandbox (containers, seccomp, AppContainer) | Strongest | Heavy, per-OS, Docker is refused by rule 3 | Refused |

A quick check on Node 22 (15/12/2026): a forked child started with `--permission --allow-fs-read=<dir> --allow-fs-write=<dir>/data` wrote inside `data/` and got `ERR_ACCESS_DENIED` one folder up.

## Limits we state honestly
- Node documents the permission model as a seat belt for trusted code, not a sandbox against malicious code. ZenArch says so in its docs and never calls a plugin "sandboxed".
- Network: the permission model of Node 24 does not restrict network access [TO VERIFY: an `--allow-net` flag in a later Node line]. `permissions.net` stays declared and shown, not enforced, until Node can do it. The docs say so.
- Child processes and workers are refused unless the manifest lists `exec` entries; then `--allow-child-process` is granted and the card shows it as a wide permission.

## Recommendation
1. A pure function turns a manifest and two folders (the plugin folder, its data folder `<home>/plugins-data/<name>/`) into the Node flags: read the plugin folder and the shim, write only the data folder plus declared `fs` paths that stay inside the data root. No `--allow-addons`, no `--allow-wasi`, no worker unless declared.
2. A small zero-dependency child shim (`src/core/plugin-child.mjs`) loads the plugin and gives it a `PluginContext` whose `on`, `emit` and `onDispose` are messages over the IPC channel. `provide` and `inject` across processes come later (a request id per call); until then an isolated plugin that lists `requires` or `provides` is refused with a clear error.
3. The host side (`src/core/plugin-host.ts`) forks the child with the flags, a memory cap (`--max-old-space-size`, default 128 MB, set in config) and no shell. Every message from the child is checked with the event's zod schema and goes through the event bus; actions go through the policy engine and the audit log (rule 14). The child never gets a handle on another plugin.
4. Disable = send `dispose`, wait 2 s, then kill. A child that exits on its own is marked `crashed`, audited once, and restarted at most 3 times with a growing wait. A crash never takes the core down, and the core stopping never stops an agent tool.
5. Which plugins run isolated by default is a board question (BOARD_QUESTIONS_P45.md, Q1). The code does not depend on the answer: the loader takes an `isolate` flag.

## Entity changes
- Plugin state gains `crashed` next to `enabled` and `disabled`.
- Audit actions: `plugin.isolated.start`, `plugin.isolated.crash`, `plugin.isolated.denied` (an `ERR_ACCESS_DENIED` the child reports).

## Security under the policy engine and rule 14
- The IPC channel is the only way out of the child. The host owns the bus; the child sends facts (events) up and receives only the events it subscribed to.
- Payloads from the child are size-capped (64 KB per message) and schema-checked; a bad message is dropped and counted.
- The child's environment is cleared to a short allow-list (`PATH`, `SystemRoot` on Windows): no `ZENARCH_*` secrets, no tokens.

## Tests
- Flags: a manifest with no `fs` entries gives write access to the data folder only; a path that leaves the data root is refused.
- Child: an undeclared write is refused with `ERR_ACCESS_DENIED` and reported; a declared write works (milestone test).
- Host: a crashing child marks the plugin `crashed`, the host keeps running; disable kills a child that ignores `dispose`.

## Split
Rows P4-010 to P4-016 in [tasks/phase-4.md](../../tasks/phase-4.md).
