# Checking, accepting and rolling back a plugin

Before ZenArch loads a plugin from outside its own package, you check it, read the report, and accept it. ZenArch then remembers exactly what you accepted and refuses the plugin if any file changes. Design: [docs/design/P4-002-plugin-check.md](design/P4-002-plugin-check.md). Nothing here uses the network.

## 1. Check
```bash
zenarch plugins check ./my-plugin
```
One line per item, `ok`, `warn` or `FAIL`. Exit 1 when any line fails. `--json` prints the report as JSON.

| Item | Fails when |
|---|---|
| manifest | the `zenarch` field of `package.json` does not match the contract |
| tree | a file changed since you accepted it (a plugin never accepted shows a warning) |
| pins | a dependency version is not exact: `^1.2.3`, `~1`, `*`, `latest`, a git or URL source |
| install scripts | `preinstall`, `install`, `postinstall` or `prepare` is declared |
| secrets | a text file holds a key or token (the report names the file and the kind, never the secret) |
| license | the `license` field of `package.json` is missing. A license outside MIT, Apache-2.0, BSD-2-Clause, BSD-3-Clause, ISC and 0BSD is a warning: read it before you accept (board 15/12/2026, [Q2](design/BOARD_QUESTIONS_P45.md)) |
| permissions | never: the declared permissions are listed so you know what you accept; asking to start programs is a warning |

The tree is a sha256 over every file of the folder (only `.git/` is skipped). A link inside the folder is refused, never followed.

## 2. Accept
```bash
zenarch plugins accept ./my-plugin          # shows the report, writes nothing
zenarch plugins accept ./my-plugin --yes    # writes the lock line
```
The lock is `<home>/control/plugin-lock.json`, part of the control state (never rebuilt, kept in backups). Accepting is refused while any line other than `tree` fails. Each accept is written to the audit log (`plugin.accept`). A copy of the accepted folder is kept under `<home>/plugins/accepted/`.

## 3. Load
A third-party plugin loads only if its folder still hashes to its lock line. The check runs before any of its code runs. A changed plugin is refused and the change is audited (`plugin.check.mismatch`). Plugins inside the ZenArch package are trusted with the package and skip the lock.

## 4. Roll back
```bash
zenarch plugins rollback my-plugin --yes
```
The lock goes back to the version accepted before the current one, loaded from its kept copy. Your own plugin folder is not touched. One previous version is kept per plugin; the rollback is audited (`plugin.rollback`).

## What this does not do
- It does not prove who wrote the plugin: signed plugins come with the public registry (phase 8).
- It does not make a plugin safe to run. Read the permissions, and see [plugin isolation](plugin-isolation.md) for what running in its own process stops.
