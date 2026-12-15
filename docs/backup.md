# Backup, restore and forget

ZenArch keeps all its data in one folder on your PC, the data home (`~/.zenarch`, or `ZENARCH_HOME`). Three commands look after it. Nothing here sends data off the PC: you pick the folder, and you copy it elsewhere yourself if you want to. Design: [design/P4-007-backup-forget.md](design/P4-007-backup-forget.md).

## Back up

```bash
zenarch backup <folder> [--home <dir>]
```

- Writes a new folder `<folder>/zenarch-backup-<UTC time>/` with a copy of the data home and `backup.json`.
- `backup.json` lists every file with its size and sha256. It is written last: a backup without it is incomplete.
- Only reads the data home. The backup folder must be outside it.
- A link inside the data home stops the backup; links are never followed.
- Left out on purpose:
  - `index.db*`: the index is rebuilt from the journal.
  - `*.key`: local gateway keys stay only in the data home (AGENTS.md rule 4). Enter them again after a restore on another PC.
  - `server.json`, `auth-token`, `*.tmp`, `*.lock`: running state and the server token of this PC.

## Restore

```bash
zenarch restore <backup folder> [--yes] [--home <dir>]
```

- Without `--yes` it checks the backup and says what it would do. Nothing is written.
- It checks every file against `backup.json` first; a missing or changed file stops the restore.
- It refuses while ZenArch runs (`server.json` present). Stop ZenArch first.
- The current data home is renamed `<home>.before-restore-<UTC time>`, never deleted. Remove it yourself once the restore looks right.
- Gateway keys (`*.key`) of the current home are copied into the restored one.
- The restore is written to the audit log (`backup.restore`, with counts only).

## Forget a session

```bash
zenarch forget <session id> [--yes] [--home <dir>]
```

The board can do the same from the screen: `POST /api/sessions/forget` with `{ "session": "<id>", "confirm": true }`. Like every write route it needs the server token and a same-origin request. No plugin, agent or MCP tool can call it (rule 14).

- Without `--yes` the command only says what it would remove.
- Removed: the session's journal lines (each day file is rewritten through a temp file), its chat and uploads, its pending and answered decision files, and its status-line file. The index is dropped and rebuilds without the session.
- Kept: the audit log. Its hash chain must stay valid, so it is never rewritten. Audit entries name a session and an action, never the content of a chat. The forget itself is audited (`forget.session`, with counts only).
- The server reads the journal on each request, so the session leaves the screen at the next refresh.
- Not touched: files outside the data home, such as the agent tool's own transcripts. Remove those with the tool itself.
- A backup made before the forget still holds the session. Delete old backups too if you need it gone everywhere.
