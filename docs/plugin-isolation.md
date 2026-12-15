# Plugin isolation

A plugin that runs isolated lives in its own Node process, started by ZenArch under Node's permission model. This page says what that stops, what it does not stop, and how a plugin asks for access. Design: [docs/design/P4-001-plugin-isolation.md](design/P4-001-plugin-isolation.md). Third-party plugins (the ones you check and accept) always run isolated; plugins bundled with ZenArch run in the core's process (board 15/12/2026, [Q1](design/BOARD_QUESTIONS_P45.md)). An isolated plugin keeps its data in `<home>/plugins-data/<name>/`, and cannot provide or require services yet.

## How it works
- The core forks `src/core/plugin-child.mjs` with `--permission` and a short list of grants (`src/core/plugin-flags.ts`), a heap cap (`--max-old-space-size`, 128 MB by default) and an environment that holds only `PATH` (and `SystemRoot` on Windows). No ZenArch variable and no token reaches the child.
- The child loads the plugin and gives it `on`, `emit` and `onDispose`. Each call is a message to the core. The core owns the event bus: a message larger than 64 KB, an event the core does not list for that plugin, or a payload that fails the event's schema is dropped and reported (`src/core/plugin-host.ts`). A plugin never talks to another plugin (AGENTS.md rule 14).
- `modify`, `guard`, `provide` and `inject` are not available to an isolated plugin yet. A manifest that lists `provides` or `requires` is refused.
- Disabling the plugin sends `dispose`, waits 2 seconds, then kills the process. A process that exits on its own is "crashed": it is started again at most 3 times, after 1, 2 and 4 seconds, and each crash is written to the audit log (`src/core/plugin-supervisor.ts`). After that it stays crashed until you enable it again.

## What a plugin may touch
| Access | Granted |
|---|---|
| Read its own folder and its data folder | always |
| Write its data folder (`<home>/plugins-data/<name>/`) | always |
| Read another place | only with `"read:<absolute path>"` or `"read:~/<path>"` in `permissions.fs` |
| Write a sub-folder of its data folder | only with `"write:<relative path>"` in `permissions.fs`; a path that leaves the data folder is refused |
| Start programs | only when `permissions.exec` is not empty (then `--allow-child-process`, a wide grant the plugin card shows) |
| Native addons, WASI, worker threads | never |

Other `permissions.fs` entries are free text: they are shown to you and grant nothing.

## What it does not stop
- **Node documents its permission model as a seat belt for code you trust, not a sandbox against hostile code.** ZenArch never calls an isolated plugin "sandboxed". Install only plugins you trust, and read the plugin check report first (task P4-002).
- **Network.** Node 24's permission model does not limit network access [TO VERIFY for later Node lines]. `permissions.net` is shown, not enforced.
- **CPU.** A busy plugin can still use a core; only memory is capped.

## Check it yourself
`node --test test/plugin-isolation.test.ts` starts a plugin that tries four writes: its data folder and a declared sub-folder work; a folder outside and its own code file are refused with `ERR_ACCESS_DENIED`.
