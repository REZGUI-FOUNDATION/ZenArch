# Privacy

ZenArch is a local cockpit. It is read only, except the optional chat with a Claude Code session or with a local model gateway you run yourself (see Cockpit chat and Local model chat). This page says what it reads, writes and keeps.
It is written from the code. Where the code does not settle a fact, it says `[TO VERIFY]`.

## Summary

- No telemetry. No analytics. No account. No update check.
- Everything stays on your PC, in one folder you can delete.
- Unless you choose to share a repair (see Network), the only network traffic is on your own machine: the browser talking to the ZenArch server, the server reading a local Paperclip, and, only if you turn it on, the server talking to your own local model gateway (see Network).
- ZenArch never changes your agents' files or sessions. The one thing it changes in Claude Code is your settings file, and only when you run the setup command.

## What ZenArch reads

- **Hook events from Claude Code.** After you install the sensors, Claude Code starts `src/sensors/observe.mjs` on 14 events (list: `OBSERVED_EVENTS`, `src/adapters/claude-code/setup.ts:46`). It reads the hook JSON from stdin (at most 1 MB, `observe.mjs:23`).
- **Session transcripts.** The watcher reads `<Claude config dir>/projects/<project>/<session>.jsonl` (`watcher.ts`, `discover.ts`). The config dir is `CLAUDE_CONFIG_DIR` or `~/.claude`. It keeps only a pointer per new line (session, project, file, offset, size, kind, time), never the text (`plugin.ts:2`).
- **Status line numbers.** `src/sensors/statusline.mjs` keeps only the `rate_limits` object (your 5-hour and 7-day usage) and a time (`statusline.mjs:3`).
- **Claude Code settings.** `discover.ts` parses `settings.json` only to see which keys exist.
- **Paperclip, if it runs locally.** See Network.

## What it writes and where

The home folder is `~/.zenarch` (on Windows `%USERPROFILE%\.zenarch`), or the absolute path in `ZENARCH_HOME` (`src/core/paths.ts:11`). Every path is checked to stay inside it (`resolveInside`, also through links).
On POSIX, folders are `0700` and files `0600`. On Windows, Node can only change the write permission and has no owner, group or others (https://nodejs.org/api/fs.html#file-modes), so these modes do not restrict access there. The home folder sits in your user profile (`C:\Users\<you>`), which Windows by default lets only you, administrators and the system read.

| Path under the home folder | Holds | Written by |
| --- | --- | --- |
| `events/YYYY-MM-DD.jsonl` | The journal: one JSON line per event, source of truth | `observe.mjs`, adapters |
| `sensors/heartbeat.json` | Time, last event name, session id | `observe.mjs` |
| `sensors/rate-limits.json` | Your usage limits and a time | `statusline.mjs` |
| `sensors/errors.log` | Short, redacted error lines from the hook (300 chars max) | `observe.mjs` |
| `adapters/claude-code/cursors.json` | Byte position in each transcript | `cursor.ts` |
| `index.db` | SQLite index rebuilt from the journal; safe to delete | `index-db.ts` |
| `audit/YYYY-MM-DD.jsonl` | Hash-chained audit log (who did what) | `audit.ts` |
| `chat/<session>/` | Cockpit chat: `link.json` (pid, folder, start time; removed when the session ends), `inbox.jsonl` (your messages, with text), `outbox.jsonl` (Claude's replies, with text) | the server (inbox), the MCP process (link, outbox) |
| `chat/_local/` | Local model chat: `inbox.jsonl` (your messages, with text), `outbox.jsonl` (the model's replies, with text) | the server |
| `assistant.json` | Your assistant choice (Claude Code session or local model), the gateway endpoint, model and on/off switch. No secret | the server, from Settings |
| `local-model.key` | The gateway key, only if you saved one. Alone in its file, `0600` on POSIX | the server, from Settings |
| `chat-uploads/<session>/` | Chat attachments (#142): each file as `<id>-<name>` plus a `<id>.json` with its metadata (no content); owner-only | the server |
| `launch.json` | The working folders you picked with the folder dialog for New chat (at most 8, paths) | the server, from New chat |
| `launch/zenarch-chat.command` | macOS and Linux only: the small start script the terminal runs (folder and the `claude` command) | the server, from New chat |
| `config/config.json` | Your settings, only if you create it | you |

What the journal holds from a hook event: the whole payload Claude Code sends, after secret redaction, with every string cut at 2000 characters (`observe.mjs:23-24`). Claude Code's hook payloads include the working folder, the session id and the transcript path. Tool events also carry the tool input and output, so file paths, commands and file contents can appear (truncated). The `UserPromptSubmit` event carries the prompt you typed (field `prompt`, per the Claude Code hooks reference: https://code.claude.com/docs/en/hooks), so your prompts are kept too, redacted and cut the same way. The journal is therefore sensitive. Treat it like your shell history.

Outside the home folder, ZenArch writes one thing: Claude Code's `settings.json`, only when you run `zenarch setup --yes`. It adds the observer hooks, the status line wrapper and one allow rule, `mcp__zenarch__zenarch_reply` (the cockpit chat reply tool only, never a wildcard). Before it writes, it copies the old file to `settings.json.zenarch-backup-<time>-<id>` next to it (`setup.ts:198`).
Without `--yes`, `zenarch setup` only shows what it would change and writes nothing.

The audit log has a reader and a hash check (`/api/audit`). Each message you send from the cockpit chat adds an entry `chat.send` (message id, session id and length, never the text). Each message to a local model adds `chat.local.send` (message id, model name and length, never the text), and each Settings save adds `assistant.settings` (what changed, never the key or the endpoint). New chat adds `chat.pick-folder` (the folder dialog was opened) and `chat.launch` (the terminal kind), never the path. More actions will follow from phase 2 on.

## Secret redaction

Before the journal is written, `src/sensors/secrets.mjs` replaces secrets with `[REDACTED:<type>]`. It covers:

- private key blocks, also when cut off;
- passwords and credentials inside URLs;
- keys and tokens of common services (Anthropic, OpenAI, GitHub, AWS, Slack, Google, Stripe, npm);
- JWTs, Bearer and Basic authorization values;
- values after names like `password`, `secret`, `api_key`, `access_token`.

Also, any field whose name ends in password, secret, token, apikey, authorization or cookie is replaced whole (`isSecretKey`, `redactDeep`).
It errs on the side of hiding too much. It is pattern based, so it cannot catch every secret. A secret in a form it does not know can reach the journal. Do not rely on it as your only protection.

## Network

- The server binds `127.0.0.1` only (`BIND_HOST`, `http.ts:10`), default port 3700. Any other host is refused in code (`http.ts:58`).
- It accepts only loopback Host and Origin values, refuses cross-site requests, and answers only GET and HEAD (`guard.ts`), with these exceptions: `POST /api/chat`, `POST /api/chat/local`, `POST /api/assistant` and `POST /api/assistant/test` (see Cockpit chat and Local model chat).
- Access needs a random start token (`randomBytes(32)`, `http.ts:59`). It is printed once in your terminal and kept in memory only, not on disk. Opening the start URL swaps it for an `HttpOnly`, `SameSite=Strict` cookie `zenarch_token` (no `Expires` or `Max-Age`, so it is a session cookie under RFC 6265; some browsers restore session cookies when they reopen tabs).
- Every response carries a strict Content Security Policy (own files only, no framing), `no-store` and `no-referrer` (`guard.ts:62-84`).
- **Outgoing connections: one.** The Paperclip adapter sends GET requests to `http://127.0.0.1:3100/api` (companies, agents, issues, live runs, approvals), every 30 s by default (`client.ts`, `plugin.ts:37`). It refuses any non-loopback address, sends no key or cookie, and keeps only allow-listed fields: ids, names, roles, titles, statuses, the last heartbeat time, the manager id, and an error reason cut to 100 characters (`normalize.ts`). Start the server with `--no-paperclip` to turn it off.
- **Local model gateway (off by default).** Only when you turn it on in Settings, or press Test connection, the server sends requests to the OpenAI-compatible endpoint you typed: `GET <endpoint>/models` and `POST <endpoint>/chat/completions` with the last 20 messages of the local conversation (at most 24000 characters). The endpoint must be `127.0.0.1`, `::1` or `localhost`; any other host and any redirect are refused in code (`local-model.ts`, `local-model-client.ts`). Your key goes only in the `Authorization` header of those requests. It is never written to a log, the journal or the audit, and never sent back to the browser, which only learns whether a key is saved. Note: what your gateway does next is up to the gateway; many forward your messages to an online model provider. ZenArch never changes Claude Code's settings or `ANTHROPIC_BASE_URL`.
- **An unknown fault (only after a yes each time).** When ZenArch cannot repair itself, it can hand the fault to a lead session you marked. It shows you the exact text first: codes, numbers and short words, no path, no message and no secret. That session is your own agent tool, so the text goes where that tool sends its work ([design](docs/design/P6-090-self-repair.md)).
- **Sharing a repair (off until you say yes).** When ZenArch learned a repair that could help others, it shows you the exact file: fixed names and counts, no path, no name, no time and no message. With Share it opens the project's public form on GitHub in your browser, and you send it there yourself. Only if you choose "Always share" does ZenArch start `gh`, the GitHub tool you signed in to, to open a public issue under your name, at most 3 a week. It reads and stores no token. `control/share.json` keeps the list of what was sent, and one click turns it off. Nothing is counted when you refuse ([design](docs/design/P6-091-shared-learning.md)).
- The sensors and the Claude Code adapter use no network (`observe.mjs:5`, `statusline.mjs:6`, `plugin.ts:6`). `statusline.mjs` runs your own status line command if you had one, the same as before.

## The browser UI

- No call goes to another host: only `/api/sitrep`, `/api/stream`, `/api/activity` and `/api/audit` on the same origin. No `https://` address is in `ui/src`.
- Fonts (Inter, IBM Plex Sans Arabic, JetBrains Mono) are bundled npm packages served by the local server (`ui/src/fonts.css`). No font CDN.
- `localStorage` keys: `zenarch.prefs.v1` (your settings) and `zenarch.layout.v1` (panel order). They hold no session data.
- Browser notifications are off until you tick the box in Settings and allow the browser prompt. They show only a count of sessions waiting for you (`App.tsx:52`).
- The Activity panel gets a short, allow-listed feed: time, kind, 8 characters of the session id, project folder name, tool name, file name. Prompts, commands and tool output are not sent to the browser (`activity-route.ts:1`).

## The MCP server and CLI

`zenarch status` and the read-only MCP server (`zenarch mcp`, part 1.10) print the same situation report. The MCP server talks only over stdio to the agent tool that started it and opens no network port. Note: an agent that calls it may send that report to its model provider, like any other text in its context.

`zenarch demo` serves fake data from its own folder in the temp directory (marked with a `DEMO` file); it refuses your real home folder and reads none of your sessions.

## Cockpit chat

Chat is off unless you start a Claude Code session on purpose with `ZENARCH_CHAT=1` (guide: [docs/chat.md](docs/chat.md)).

- **What it writes.** The text of each message you send goes to `chat/<session>/inbox.jsonl`, and each reply from Claude to `outbox.jsonl`, in plain text, not redacted. The audit entry `chat.send` holds the message id and the length, never the text. Old messages stay until you delete the folder `chat/<session>/`.
- **Where messages go.** A message reaches the Claude Code session, so it goes to that session's model provider, like anything you type there. ZenArch itself sends nothing anywhere.
- **The one write route.** The server now accepts `POST /api/chat`. It needs the start token or cookie, a loopback Host, a same-origin Origin, a JSON body of at most 16 KiB and a live linked session (`chat-route.ts`). Every other path stays GET and HEAD only.
- **New chat launches a terminal.** `POST /api/chat/launch` opens a visible terminal on this computer that runs your interactive `claude` with the channel flag, in a folder you picked yourself with the system folder dialog (`POST /api/chat/pick-folder`). The browser sends only an index into `launch.json`, never a path. Same token, Host and Origin checks, one launch per 5 s, audited. It never runs `claude -p`. It passes the model, effort and permission mode you picked; Bypass permissions (godmode) is only used when you pick it and confirm the warning. It sends nothing over the network.

## Chat attachments

Files you attach in the chat are kept in `<home>/chat-uploads/<session>/` (the local model chat uses `_local`), readable by you only. They stay until you press "Clear uploads" or delete that folder. The audit log records the upload id, size and kind, never the file name or content. A Claude Code session reads an attached file from disk through its own file tools, so its content goes to that session's model provider like anything Claude reads. With the local model, the content of a text file (and of an image, only if you turned on "Model accepts images") goes to your loopback gateway and nowhere else. ZenArch itself sends nothing anywhere.

## Voice dictation

Off by default (Settings, Voice dictation; turn it off there at any time). Dictation uses the speech API that belongs to your browser. In Chrome and Edge your voice is sent to the browser maker's servers (Google or Microsoft) to be turned into text; other browsers may differ [TO VERIFY]. ZenArch never receives or stores the audio: it only receives the text that you then send, like any typed message.

## Retention

ZenArch deletes nothing by itself. There is no rotation, no expiry and no size limit on the journal, the audit log or the cursors (no delete call exists in `src/`). The journal grows by one file a day. Delete old day files by hand if you want. `index.db` is rebuilt from the journal.
The transcripts are Claude Code's, not ours. Claude Code deletes old ones after its own `cleanupPeriodDays` setting (`watcher.ts:6`).

## How to remove everything

1. Remove the sensors from Claude Code (gives your own status line back, keeps a backup):
   ```
   zenarch setup --remove --yes
   ```
   Without `--yes` it only shows what it would change.
2. Stop the server (Ctrl+C).
3. Delete the home folder: `rm -rf ~/.zenarch` (PowerShell: `Remove-Item -Recurse -Force "$HOME\.zenarch"`), or the folder in `ZENARCH_HOME`.
4. Delete the backup files `settings.json.zenarch-backup-*` in your Claude config dir, if you no longer want them. They hold a copy of your old settings.
5. In your browser, clear site data for `127.0.0.1:3700` (removes the two `localStorage` keys and the cookie).

## Reporting a privacy problem

If ZenArch keeps or sends something this page does not list, that is a bug. Follow [SECURITY.md](SECURITY.md). Do not post it in a public issue if it exposes private data.

## Update checks

ZenArch contacts registry.npmjs.org only when you run `zenarch update`, or when you set automatic checks to notify or on (`zenarch update --auto notify|on`; off by default). It sends a plain GET for the latest version of the zenarch package and sends nothing about you or your sessions. `update.json` in the home folder keeps only the mode, the latest version number and the time of the last check. `update.log` keeps the rollback command of each `zenarch update --yes`.

In notify or auto mode the running server checks at most once a day (at start if the last check is over 24 hours old, then once a day); in off mode it never checks. In auto mode, when a newer version exists, the server runs `npm install -g zenarch@latest` and restarts itself, never while a write or chat is in progress (it waits until none has run for 30 seconds). The rollback command is written to `update.log` before each install, and each mode change or install request is recorded in the audit log. You can change the mode from Settings (Updates: Off, Notify me, Install automatically; in notify mode a banner offers "Update now") or with `zenarch update --auto on|notify|off`.
