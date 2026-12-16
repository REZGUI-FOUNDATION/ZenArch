# File locks

Two agent sessions should not edit the same file at the same time. ZenArch keeps one lock per file. A session takes the lock on its first edit, and any other session that tries to edit the file is refused until the lock is free. Design: [design/P3-005-locks.md](design/P3-005-locks.md).

**Status: installed and on.** `zenarch setup` adds the lock hook next to the other sensors, and `zenarch setup --remove` takes it away (board, 15/12/2026, Q7).

## Where the locks live
- Each lock is one file: `<home>/control/locks/<sha256 of the full path>.json`, holding `{ path, holder, taken, until }`. The holder is the session id.
- A lock lasts 10 minutes. Each edit by the holder renews it.
- An expired lock counts as free: the next session takes it over. A renewal, a take-over and a release happen behind a short-lived guard file (`<name>.json.guard`), one process at a time, so two sessions never win the same expired lock. A guard older than 10 seconds was left by a process that died, and is removed.
- The folder is control state (see [control-state.md](control-state.md)), so an index rebuild never touches it.
- Code: `src/sensors/locks.mjs`. It has no dependencies, so the hook can run it directly.

## The hook
`src/sensors/lock.mjs` is a Claude Code command hook. Claude Code runs it as `node <file>`, with the hook input on stdin.

- **PreToolUse on `Edit`, `Write` or `NotebookEdit`.** It takes or renews the lock of `tool_input.file_path` (for a notebook, `tool_input.notebook_path`).
  - If another session holds the lock, the hook prints a `deny` decision. The reason names the file and the time the lock ends, and it tells the agent to work on something else or ask the human.
  - A file outside the session's folder (`cwd`) is neither locked nor refused.
- **SessionEnd.** It releases every lock the session holds.
- **It fails open.** Bad input, a relative `ZENARCH_HOME`, any file error, or more than 1 second of run time: the hook prints nothing and exits 0, and Claude Code's normal permission flow goes on.
- **Speed.** It must stay within the hook budget that `node scripts/bench-hook.mjs` checks for the journal hook.

The input and output fields come from the Claude Code hooks reference, read on 15/12/2026: https://code.claude.com/docs/en/hooks ("PreToolUse decision control" and "SessionEnd").

## Claims by action
An agent can also claim a file before it edits it, with the action `lock.take` (the MCP tool `zenarch_lock_take`) and free it with `lock.release`. A claim is the same lock file as the hook's, so the two doors agree: a file claimed by one session is refused to the edit hook of another, and a file the hook locked is refused to another session's claim. The action passes the policy engine and the audit log like every action (docs/design/P3-040): with no autonomy rule for `call-mcp-tool` it asks, a `deny` rule refuses it and nothing is taken, and a refused claim on a held file ends as `action.fail` with the reason "another session holds this file". Only the holder renews or releases; a lock that ran out is taken over. `test/file-claims.test.ts` (P5-044) proves it for two agent sessions.

## See and release locks
The Sessions tab lists the locked files under the sessions table, grouped by the session that holds them, with the time each lock ends. **Release** removes a lock after you confirm. The session that held it may still be editing the file.

- `GET /api/locks`: the locks that have not run out. Each one gives an `id` (the hash in its file name), the file's name, its folder's last name, the holder and the times. The full path never leaves the server.
- `POST /api/locks/release` with `{ id }`: removes that lock. It passes the same checks as every write route (start token, same origin, JSON). Each release is one audit entry, `lock.release`, with the path and the holder.

## What `zenarch setup` adds
In Claude Code's user `settings.json`, next to the observer hooks:
- `PreToolUse` with the matcher `Edit|Write|NotebookEdit`, running `node "<zenarch>/src/sensors/lock.mjs"` (5 second timeout). It is not async, because its answer decides the edit.
- `SessionEnd`, running the same script (1 second timeout), to release the session's locks.

`zenarch setup` shows these changes first and writes them only with `--yes`, after a backup of the old file.
