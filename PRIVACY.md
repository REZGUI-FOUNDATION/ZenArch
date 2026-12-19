# Privacy

ZenArch is a local cockpit above your AI agents. It reads what your agents do, and it can also act: it answers permission requests, keeps tasks, starts a chat, and can open a door for your phone. This page says what it reads, writes, keeps and sends.
It is written from the source code of `main`, not from memory. Where the code does not settle a fact, it says `[TO VERIFY]`.
ZenArch 0.2 is a **preview**. Some parts have not been tried live: see "Not tried live" at the end.

## Summary

- No telemetry. No analytics. No account. No automatic update (see Update checks).
- Everything is stored on your PC, in one folder you can delete (plus a few small entries outside it, listed below).
- Nothing leaves your PC unless you turned on a feature that needs it. The table "Outgoing connections" lists every one, with its default.
- Out of the box, the only connection is the server reading a local Paperclip on `127.0.0.1:3100` (turn it off with `--no-paperclip`).
- A few things are on after the first plain `zenarch` run (see "Outside the home folder"): an autostart entry and a desktop icon.
- It changes your agents' files and sessions only in ways you can see: Claude Code settings (when you connect), and the sessions you start from ZenArch.

## What ZenArch reads

- **Hook events from Claude Code.** After you connect Claude Code, it starts `src/sensors/observe.mjs` on 14 events (list: `OBSERVED_EVENTS` in `src/adapters/claude-code/setup.ts`). It reads the hook JSON from stdin (at most 1 MB).
- **Session transcripts.** The watcher reads `<Claude config dir>/projects/<project>/<session>.jsonl`. The config dir is `CLAUDE_CONFIG_DIR` or `~/.claude`. It keeps only a pointer per new line (session, project, file, offset, size, kind, time), never the text.
- **Status line.** `src/sensors/statusline.mjs` keeps the `rate_limits` object (your 5-hour and 7-day usage) and, per session, an allow-listed line: model name, effort, context percent and size, prompt cache state, and Claude Code's estimated session cost. No path, no prompt.
- **Claude Code settings.** `discover.ts` parses `settings.json` to see which keys exist. The connect plan reads it to show what would change.
- **Paperclip, if it runs locally**, and **OpenClaw, if you pass `--openclaw`**. See Network.
- **Your own input:** chat messages, attachments, captures (photos, voice notes, links), tasks, and the answers you give.

## What it writes and where

The home folder is `~/.zenarch` (on Windows `%USERPROFILE%\.zenarch`), or the absolute path in `ZENARCH_HOME`. Every path is checked to stay inside it (`resolveInside`, also through links).
On POSIX, folders are `0700` and files `0600`. On Windows, Node can only change the write permission, so these modes do not restrict access there. The home folder sits in your user profile, which Windows by default lets only you, administrators and the system read. `zenarch doctor` reads the folder's ACL and warns if others may read it; it never changes it.

| Path under the home folder | Holds |
| --- | --- |
| `events/YYYY-MM-DD.jsonl` | The journal, source of truth: one JSON line per event (hooks, adapters, bridges, webhooks, chat messages from a channel, as labels) |
| `sensors/` | `heartbeat.json`, `rate-limits.json`, `lines/<session>.json` (status line fields), `errors.log` (short redacted hook errors) |
| `adapters/claude-code/cursors.json` | Byte position in each transcript |
| `index.db` | SQLite index rebuilt from the journal; safe to delete |
| `audit/` | Hash-chained audit log (who did what; see below) |
| `control/` | Your decisions and state as JSON documents and logs: tasks, delegations, autonomy rules, policy, deny list, remembered approvals, budgets, stops, phones, paired chats, connections, bots, leads, locks, captures rules, repair and share state, plugin lock, and more. `control/last-good/` keeps the last good copy of each document |
| `decisions/` | Permission requests that wait (`pending/`) and their answers (`answers/`); `answer.key` signs the answers. Stale files are removed after a few minutes |
| `policy/inbox.jsonl` | What the policy hook decided; moved into the audit log by the server |
| `chat/<session>/` | Cockpit chat: `link.json`, `inbox.jsonl` (your messages, with text), `outbox.jsonl` (replies, with text). `chat/_local/` is the same for the local model |
| `chat-uploads/<session>/` | Chat attachments with a small metadata file (no content) |
| `captures/<id>/` | A capture: the photo or voice file, or a link and a note, plus metadata. A link is stored, never fetched. A note or link holding a secret is stored redacted |
| `briefs/`, `reports/`, `reviews/` | Hand-off briefs for tasks, task reports, review files |
| `push/vapid.json` | Phone notifications: the private key of this PC (see Secrets) |
| `control/tools.json` | The results you hid in the tool search, and the loopback address a tool was connected at (P6-144). Ids and addresses only: no key, no company name, no path |
| `assistant.json` | Your assistant choice, gateway endpoints and models. No secret |
| `problems.json` | The problems open now (P6-140): a code like `ZEN-DISK-01`, a count, the first and last time, and at most a short safe word (a part name or a reference). Never a message, a path, a key or text. A restart keeps it; it is rebuilt if you delete it |
| `update.json`, `update.log` | Update mode and last check; rollback commands |
| `logs/server.log` (and `.1`) | What the background server prints. Rotated at 1 MB. It holds the start URL with the server token (see Secrets) |
| `launch.json`, `launch/` | Folders you picked for New chat (at most 8), and on macOS and Linux the start script the terminal runs |
| `claude-marketplace/` | The local plugin folder made by `zenarch channel` |
| `plugins/`, `plugins-data/` | Plugin folders you accepted, and the data of an isolated plugin |
| `shortcut-added`, `managed-settings.next.json` | A marker that the first-run icon was added; the file `zenarch channel` copies to the managed settings |
| `config/config.json` | Your settings, only if you create it |

What the journal holds from a hook event: the whole payload Claude Code sends, after secret redaction, with every string cut at 2000 characters. It includes the working folder, the session id and the transcript path. Tool events carry the tool input, so file paths, commands and file contents can appear (truncated). The tool's answer (`tool_response`) is not kept: only its size, its keys and its yes/no and number fields (since 19/12/2026; older day files still hold it). `UserPromptSubmit` carries the prompt you typed, so your prompts are kept too, redacted and cut the same way. `decisions/pending/` holds the redacted tool input of a request that waits. **The journal is sensitive. Treat it like your shell history.**

The audit log has a reader and a hash check (`zenarch audit verify`). Entries name an actor, an action and counts or ids. They are written for the actions that pass through ZenArch (decisions, tasks, settings, phone, push, pairing, share, updates, forget, backup and more). Chat messages are never in it, only ids and lengths. It is never rewritten.

### Outside the home folder

ZenArch writes these places outside its home folder. Each one has a way back.

| Where | What | When | Undo |
| --- | --- | --- | --- |
| Claude Code `settings.json` (`CLAUDE_CONFIG_DIR` or `~/.claude`) | Observer hooks on 14 events, a status line wrapper, a file-lock hook (edits), a decision hook (permission requests), and the allow rules for the chat reply tool only. With `zenarch setup --policy` also the policy hook and deny rules. A copy `settings.json.zenarch-backup-<time>-<id>` is made first | `zenarch setup --yes`, or the Connect button after a confirmation | `zenarch setup --remove --yes`, the Undo button, or `zenarch uninstall --yes` |
| Autostart entry | Windows: `ZenArch.lnk` in the Startup folder. macOS: a LaunchAgent `.plist`. Linux: `~/.config/autostart/zenarch.desktop` | **On after the first plain `zenarch` run** (the run says so), or `zenarch autostart on --yes` | `zenarch autostart off --yes`, or `zenarch uninstall --yes` |
| Desktop icon | Windows: `ZenArch.lnk` on the desktop and in the Start menu. Linux: `.desktop` files. macOS: `~/Applications/ZenArch.app` | **Added by the first plain `zenarch` run** | `zenarch shortcut off`, or `zenarch uninstall --yes` |
| Claude Code plugins (`~/.claude/plugins`) and `~/.claude.json` | The local plugin `zenarch@zenarch-local` and its marketplace entry, made by the `claude` command. A hand-registered `zenarch` MCP server is removed after a backup `~/.claude.json.zenarch-backup-<time>` | `zenarch channel --yes` | `claude plugin uninstall zenarch@zenarch-local` and `claude plugin marketplace remove zenarch-local`. `zenarch uninstall` does not do this |
| Claude Code managed settings (Windows `C:\Program Files\ClaudeCode\managed-settings.json`; macOS `/Library/Application Support/ClaudeCode/`; Linux `/etc/claude-code/`) | `channelsEnabled: true` and our plugin in `allowedChannelPlugins`, merged into your file. A backup `managed-settings.json.zenarch-backup-<time>` is made first. This is a system-wide file | `zenarch channel --yes`, after one admin prompt (UAC or sudo) | Remove the two entries by hand (or restore the backup) with admin rights. `zenarch uninstall` does not do this |
| Your Second Brain folder | The code to write notes exists, but no screen or command sets the folder in this version [TO VERIFY] | n/a | n/a |
| Backups you make | A copy of the home folder where you say | `zenarch backup <folder>` | Delete the folder |

Without `--yes`, `zenarch setup`, `zenarch channel`, `zenarch autostart` and `zenarch uninstall` only show what they would change.

## Secrets ZenArch keeps

| Secret | File (under the home folder) | Notes |
| --- | --- | --- |
| Server token | `auth-token`, and `server.json` (with pid and port) | Needed to open the cockpit and to stop the guardian. Also printed once as the start URL, so it is in `logs/server.log` when the server runs in the background. `zenarch token rotate` makes a new one |
| Answer key | `decisions/answer.key` | New at each start. Signs the answers to permission requests |
| Local model keys | `local-model.key`, `local-model.<id>.key` | Only if you saved one. Never sent to the browser |
| Telegram bot token | `telegram-bot.key` | Only if you set it with `zenarch telegram token` |
| Telegram chat id for repo alerts | `repo-alerts-chat.key` | Only while you keep the switch "Telegram alerts for these repos" on. Needed to send an alert to a paired chat; chats elsewhere keep only a hash. Owner-only, never logged or sent to the browser. Deleted when you turn the switch off or revoke the chat |
| OpenClaw gateway token and device key | `openclaw-gateway.key`, `openclaw-device.key` | The token only if you set it. The device key is made when you use `--openclaw` |
| Web push key (VAPID) | `push/vapid.json` | Made when the first phone turns notifications on |
| Phone sign-ins, connection tokens, webhook tokens | `control/phones.json`, `control/connections.json` | Only a SHA-256 hash of each token. The phone's push address is also in `phones.json` |
| Paired chats | `control/chats.json` | A hash of each chat id, never the id |
| Outgoing webhook addresses | `control/hook-targets.json` | The full URL, which can hold a secret. No screen shows it back |
| HTTPS certificate and key for the phone door | `control/phone.json` | Only the two file paths, never the files |

All of these are created with mode `0600` on POSIX (the `.key` files and `vapid.json` are written with `0600` and a `chmod`). On Windows see the note above. Two points to know: `zenarch backup` leaves out `*.key`, `auth-token` and `server.json`, but it **does** copy `push/vapid.json` and the hash files, so keep backups private. And a hook or agent running as your user can read any of these files; the policy deny list refuses an agent reading `auth-token` and `answer.key` when the policy hook is on.

## Secret redaction

Before the journal is written, `src/sensors/secrets.mjs` replaces secrets with `[REDACTED:<type>]`. It covers:

- private key blocks, also when cut off;
- passwords and credentials inside URLs;
- keys and tokens of common services (Anthropic, OpenAI, GitHub, AWS, Slack, Google, Stripe, npm);
- JWTs, Bearer and Basic authorization values;
- values after names like `password`, `secret`, `api_key`, `access_token`.

Also, any field whose name ends in password, secret, token, apikey, authorization or cookie is replaced whole. The same scanner runs on captures, webhook bodies and the text in a decision card.
It errs on the side of hiding too much. It is pattern based, so it cannot catch every secret. A secret in a form it does not know can reach the journal. Do not rely on it as your only protection. Chat messages and attachments are **not** redacted.

## Network

### Listeners

| Listener | Where | Default | Protection |
| --- | --- | --- | --- |
| The cockpit server | `127.0.0.1`, port 3700 (or the next free one up to 3719) | On when ZenArch runs | Only loopback `Host` and `Origin`; cross-site requests refused; the server token or its cookie; strict Content Security Policy, `no-store`, `no-referrer`. A change is a `POST` on a fixed list of write routes (`WRITE_PATHS` in `guard.ts`), each with a same-origin check; the others answer GET and HEAD only. Any other bind address is refused in code |
| The tool door `/connect/*` | Same port | On | Does not take the server token. Takes a connection token (its own, per tool) and refuses any request with an `Origin`. A tool can only report; webhook tokens work only on `/connect/hook` |
| The phone door | A private address of this PC that you pick, port 3701 | **Off.** Only on if you turn it on in Settings | Only a private address on an interface of this PC (never public, wildcard or loopback). Every path but `/pair` needs the cookie of a paired phone. The start token is refused here. Short list of routes, 60 data requests a minute per phone. Plain HTTP unless you give a certificate (see [docs/phone.md](docs/phone.md)) |
| The guardian | A named pipe (Windows) or `guardian.sock` in the home folder (macOS, Linux); no network port | On when started with the guardian (the default for plain `zenarch`) | To stop it a caller must answer a random number with an HMAC made from the server token. Anyone on the PC who can open the pipe can read the process numbers it announces `[TO VERIFY on Windows: pipe permissions]` |
| The safe page | Same port as the server, served by the guardian when the server cannot start | Only after repeated failed starts | Same door and same write checks as the server; no plugin, no phone door, none of your data |
| `zenarch demo` | `127.0.0.1`, own folder in the temp directory | Only when you run it | Fake data; refuses your real home folder |

The cookie is `zenarch_token_<port>`: `HttpOnly`, `SameSite=Strict`, `Max-Age` 7 days, renewed while the cockpit is open. A paired phone's cookie lasts 30 days (`Secure` with HTTPS). The start URL holds the token in its query once; your browser history may keep that URL.

### Outgoing connections

This is every outgoing connection the code can make.

| To | When | What is sent | Default | Turn off |
| --- | --- | --- | --- | --- |
| Paperclip, `http://127.0.0.1:3100/api` (GET) | Every 30 s while ZenArch runs | Nothing about you; no key or cookie. Reads companies, agents, issues, runs, approvals; keeps allow-listed fields only | **On** (if Paperclip is not running, the adapter only records that it is unreachable) | `--no-paperclip` |
| OpenClaw gateway, `ws://` on loopback | Every 30 s | Reads `sessions.list` and `agents.list` with your device key (and the token, if you set one) | Off | Do not pass `--openclaw` |
| The tool search, loopback only (`POST /api/tools/search`, `zenarch tools`) | When you press Search this computer, Add by hand or `zenarch tools`; never by itself | One `GET` each on fixed places on 127.0.0.1 (Paperclip `:3100` health, then `/api/companies` for the names and the number of companies when it answers without a key; OpenClaw `:18789`), no key and no redirect. It looks in the PATH folders for the file names of known tools and never runs one. It tests that known data folders exist in your home. It reads names and counts only: the number of recent Claude Code sessions from the transcript file names and dates, never a conversation, a key or a file body. Nothing leaves this PC | Off | Do not press the button, do not run the command |
| Local model gateway, loopback only | When you turn it on or press Test connection, and for each local chat message. Also when the connect screen looks for gateways (`POST /api/assistant/detect`): one `GET /v1/models` each on 127.0.0.1 ports 31415, 3001, 20128, 11434 and 1234 and on your saved gateways, and one `GET /` on a place that answered, to confirm its kind; the saved key goes only to its own saved endpoint, never to a place that was only found. Also when you press Connect (`POST /api/assistant/connect`): one `GET /v1/models` and one chat request, the greeting, made of ZenArch's system message (counts only) and a fixed instruction, with no message of yours and no tool; up to two more if a model fails. While a cockpit page is open and the local model is on, one light `GET <endpoint>/models` of the active gateway every 60 s (20 s while it is down); when it is down, one such request to each other gateway you saved, with its own key, to offer it. Switching to another gateway happens only when you say yes (`POST /api/assistant/switch`), or always if you saved "always" | `GET <endpoint>/models`; `POST <endpoint>/chat/completions` with the last 20 messages of the local chat (at most 24000 characters), attachments you added, ZenArch's own system message (the assistant skill and, as counts only, the version, the gateway name, the model id and how many sessions work, wait for you or are stuck, and how many tasks are open), the results of the read-only tools the model calls (counts of sessions and tasks, what waits for you, recent activity; each held back if protected, at most 6000 characters), and your key in the `Authorization` header | Off | Settings. What the gateway does next is up to it; many forward to an online provider |
| Telegram, `https://api.telegram.org` | Only when you saved a bot token: a long poll about every 25 s, and replies | The bot token inside the URL (as Telegram requires). Out: only replies to a chat you paired (a decision answer, help text, or a message from the bots lead you allowed), through the send gate (ceiling S1). Telegram sees every message | Off | `zenarch telegram token --remove` |
| A browser maker's push service (the address your phone's browser gave) | Only for a phone that turned notifications on, when more things wait for you, at most once a minute | An **empty** message with a VAPID header. No text, no number. The service learns that your PC sent something to that phone, and when. Addresses that are IP numbers or local names are refused | Off | Turn it off on the phone, revoke the phone, or turn phone access off |
| GitHub, through `gh` on your PC | Only if you chose "Always share" in Help develop ZenArch, and a repair is ready. At most 3 a week | `gh auth status`, `gh issue list`, `gh issue create` under your name, on the project's public repository. The issue holds the exact file you could see before: fixed names and counts, no path, no name, no time, no message. ZenArch reads and stores no token and removes token variables from the `gh` environment | Off (the default is "Ask me each time") | Settings, Help develop ZenArch, "Never" or "Ask" |
| GitHub, in your browser | When you press Share, or "Report a problem" | Your browser opens the project's issue form. The shared file (at most about 6000 characters) or the version, OS and Node version are in the page address, so GitHub receives them when the page loads, before you press Submit. Nothing is sent by ZenArch itself | Only on your click | Do not press it |
| `registry.npmjs.org` (GET, `zenarch/latest`) | Only if update mode is `notify` or `auto` | Nothing about you. In `auto` mode npm then downloads the new version. `zenarch update`, when you run it, makes the same call | Off | `zenarch update --auto off` |
| ZenArch itself, `127.0.0.1` | `zenarch bridge`, finding a running server | Bridge events and the sign-in check, to the local server only | n/a | n/a |

These parts exist in the code, but nothing in this version starts them (no caller found in `src/`), so they send nothing: outgoing webhooks (`hook-targets.ts`), the REST bridge poller, the ACP agent launcher, the allow-listed fetch for the radar and registry (`fetch-listed.ts`) [TO VERIFY before each release].

Also outside ZenArch's own traffic:
- **Claude Code and its model provider.** A chat message, a task brief or a lead wake-up reaches a Claude Code session, so it goes to that session's provider, like anything you type there. The report that `zenarch mcp` returns may also go to the provider.
- **An unknown fault (only after a yes each time).** ZenArch shows the exact text first: codes, numbers and short words, no path, no message and no secret. It goes to a session you marked as lead, so it goes where that tool sends its work ([design](docs/design/P6-090-self-repair.md)).
- **Voice dictation** uses your browser (see below).
- **Sharing a repair:** a person reads each shared repair before it enters ZenArch; it reaches others only with a release, and there it asks first ([design](docs/design/P6-091-shared-learning.md)).
- The sensors and the Claude Code adapter use no network. `statusline.mjs` runs your own status line command if you had one, the same as before.

## The browser UI

- No call goes to another host. Fonts (Inter, IBM Plex Sans Arabic, JetBrains Mono) are bundled and served by the local server. No font CDN. The only `https://` links are the GitHub ones above, opened on your click.
- `localStorage` keys: `zenarch.prefs.v1` (your settings), `zenarch.layout.v1` (panel order) and `zenarch.review.v1` (review state). `sessionStorage` keeps an unsent draft. They hold no session data.
- A service worker caches only the page's own files (never `/api/`, `/pair` or `/connect/`). The browser registers it in a secure context: the local page on `127.0.0.1` and an HTTPS phone page. It is not registered on a plain HTTP phone page.
- Browser notifications are off until you tick the box in Settings and allow the browser prompt. They show only a count.
- The Activity panel gets a short, allow-listed feed: time, kind, 8 characters of the session id, project folder name, tool name, file name. Prompts, commands and tool output are not sent to it. The phone gets the report without full folder paths.

## The MCP server and CLI

`zenarch status` and `zenarch mcp` print the situation report. The MCP server talks only over stdio to the agent tool that started it and opens no network port. Without `ZENARCH_CHAT=1` it only reads. With it (channel mode), it also forwards cockpit chat, and offers task, lock and ask tools that only the session a task was handed to may call: each goes through the policy engine and the audit log ([docs/mcp.md](docs/mcp.md)). An agent that calls it may send the report to its model provider.

`zenarch demo` serves fake data from its own folder in the temp directory (marked with a `DEMO` file); it refuses your real home folder.

## Chat, attachments and voice

Chat with Claude needs Claude Code installed and signed in: the cockpit then runs your own `claude` headless (`claude -p`), with no terminal, one run per message. Advanced: when channels are available for your account, a session started with `ZENARCH_CHAT=1` or from New chat can answer through a channel (guide: [docs/chat.md](docs/chat.md)).

- **What it writes.** Each message you send goes to `chat/<session>/inbox.jsonl`, each reply to `outbox.jsonl`, in plain text, not redacted. Headless Claude uses the same thread files as the local model (`chat/_local/` and `chat/_local_<thread>/`), and keeps the id of each thread's Claude session in `control/claude-headless.json`. The audit entry holds ids and lengths, never the text. Old messages stay until you delete the folder or use Forget.
- **Where messages go.** To your own Claude Code (the headless run, or the channel session) and so to its provider. ZenArch sends nothing itself.
- **New chat launches a terminal (advanced).** `POST /api/chat/launch` opens a visible terminal on this computer that runs your interactive `claude` in a folder you picked with the system dialog. It never runs `claude -p`. It passes the model, effort and permission mode you chose; Bypass permissions (godmode) only when you pick it and confirm. The same applies to a task hand-off to a new session. It sends nothing over the network.
- **Attachments** are kept in `chat-uploads/<session>/` until you press "Clear uploads" or delete the folder. A Claude Code session reads an attached file through its own tools. With the local model, the content of a text file (and of an image, only if you turned on "Model accepts images") goes to your loopback gateway.
- **Voice dictation** is off by default (Settings; turn it off there at any time). It uses the speech service of your browser. In Chrome and Edge your voice is sent to the browser maker's servers to be turned into text; other browsers may differ [TO VERIFY]. ZenArch never receives the audio, only the text you then send.

## Phone, chat channels, webhooks and bridges

Details: [docs/phone.md](docs/phone.md), [docs/channels.md](docs/channels.md), [docs/webhooks.md](docs/webhooks.md), [docs/openclaw.md](docs/openclaw.md).

- **Phone.** Off by default. Pairing needs an 8-digit code shown on the PC (works once, 5 minutes, five wrong tries end it). A phone can read the report, answer a waiting request once, answer a step, mark the inbox, keep a capture and press Stop. Plain HTTP is not encrypted: on a shared network others could read what the phone shows. Revoke a phone in Settings; its next request is refused.
- **Telegram.** Off until you save a token. A chat counts only after you pair it by sending the code; other chats are dropped. Free text from a paired chat is journaled as a label (chat name, never the text); only if you turned forwarding on does it go to the bots lead's session. A decision of high risk (L3 and above) is never answered from a chat. A "needs you" notice to chats is built in code but not sent by the server in this version [TO VERIFY].
- **Incoming webhooks and bridges.** Nothing exists until you add a connection. A call adds one journal record (the body redacted and cut at 16 KiB for a webhook) and never acts. Webhooks and `/connect/*` are on the `127.0.0.1` door only.
- **Captures and inbox.** Kept in the home folder as above. ZenArch never fetches a link, transcribes a voice note or reads an image.
- **Leads and bots.** A lead session is an interactive Claude Code session you marked. ZenArch starts none by itself; it can open a visible terminal for a hand-off only after the policy allows it.

## Retention

ZenArch deletes very little by itself. There is no rotation, expiry or size limit on the journal, the audit log or the cursors. The journal grows by one file a day. Delete old day files by hand if you want; `index.db` is rebuilt.
What it does remove: stale decision files after a few minutes, the chat `link.json` when a session ends, files you clear (uploads, forgotten sessions), the old `server.log.1` when it rotates, and the index when it repairs it. `zenarch forget <session>` removes one session from the journal, chat, uploads and decision files; the audit log stays (its hash chain must stay valid), and old backups still hold the session.
The transcripts are Claude Code's, not ours. Claude Code deletes old ones after its own `cleanupPeriodDays` setting.

## How to remove everything

1. `zenarch uninstall --yes`: removes autostart, the icon and our Claude Code hooks (with a backup). Without `--yes` it only shows the plan.
2. If you used the chat plugin: `claude plugin uninstall zenarch@zenarch-local`, `claude plugin marketplace remove zenarch-local`, and remove our two entries from the managed settings file (admin rights).
3. `zenarch stop`, then `npm uninstall -g zenarch`.
4. Delete the home folder: `rm -rf ~/.zenarch` (PowerShell: `Remove-Item -Recurse -Force "$HOME\.zenarch"`), or the folder in `ZENARCH_HOME`.
5. Delete the backup files `settings.json.zenarch-backup-*` in your Claude config dir, `~/.claude.json.zenarch-backup-*`, and any `zenarch backup` folders, if you no longer want them. They hold copies of your old settings or data.
6. Revoke the phone (or the whole door) first if you paired one; in your browser clear site data for `127.0.0.1:3700` and for the phone address. If you shared repairs with `gh`, the issues stay in your GitHub account until you close them.

## Reporting a privacy problem

If ZenArch keeps or sends something this page does not list, that is a bug. Follow [SECURITY.md](SECURITY.md). Do not post it in a public issue if it exposes private data.

## Update checks

Update mode is `off` by default. `zenarch update` and the modes `notify` and `auto` send one plain GET to registry.npmjs.org for the latest version of the `zenarch` package and send nothing about you. Notify and auto check at most once a day, and auto mode runs `npm install -g zenarch@latest` and restarts the server, never while a write or chat ran in the last 30 seconds. The rollback command is written to `update.log` first, and each mode change is audited. Change the mode in Settings or with `zenarch update --auto on|notify|off`. `update.json` keeps the mode, the latest version number and the time of the last check.

## Not tried live

ZenArch 0.2 is a preview. This page was checked against the code and the tests, not against every real setup. These parts have **not** been tried live:

- macOS and Linux desktop integration (autostart, icon, folder dialog, terminal launch);
- a real phone (pairing, the camera and file picker, a real push notification, HTTPS with a real certificate);
- a real Telegram bot;
- a real GitHub share (`gh`), and the browser Share form with a real account;
- the Claude Code channel plugin with managed settings on a machine other than the author's [TO VERIFY];
- a real OpenClaw or Paperclip beyond the versions named in their guides.
