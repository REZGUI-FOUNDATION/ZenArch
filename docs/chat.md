# Cockpit chat with a Claude Code session

Talk to a running Claude Code session from the ZenArch cockpit. You type in the command bar; Claude answers above it. It uses Claude Code **channels**, which are a research preview: https://code.claude.com/docs/en/channels and https://code.claude.com/docs/en/channels-reference.

No Claude Code? You can also chat with a model behind your own local OpenAI-compatible gateway: see [local-model.md](local-model.md).

ZenArch never runs `claude -p` or the Agent SDK. The session is your own interactive Claude Code.

## Stop, errors and buttons (P6-136)
While a local reply streams, **Stop** replaces Send and keeps the text so far. An error is one plain sentence with one button that fixes it, and the raw text is behind **Details**. A model may suggest one button under its reply (open a page, check, repair, restart, connect Claude Code); restart and repair ask for one confirmation. When the gateway stops and another saved one answers, one card in the chat asks "Go on with Y?". Under the box only the model choice is visible; **More** opens the project, mode, branch and usage. All the codes and what each button does are in [local-model.md](local-model.md).

## After a connect (P6-134)
The first local chat of a gateway starts with two messages: the model's greeting, then the ZenArch check. The check is a card drawn from the message ZenArch wrote itself (`from: "zenarch"`, `data.rows`): it carries the mark and the words "ZenArch check", and its rows are in the language of the screen. A model cannot sign one. While Claude Code is off, the sensors row says "optional". Three starter questions show under the last message while the thread has no message of yours; pressing one sends it as your message.

## Requirements
- Claude Code with channels (tested on 2.1.346, Windows 11, 13/12/2026).
- The ZenArch MCP server registered in Claude Code, for example `claude mcp add zenarch -s user -- node <repo>/src/cli/zenarch.ts mcp`. `zenarch setup` does not register it [TO VERIFY for later versions].
- Team and Enterprise organizations must enable channels first.
- A terminal session. The flag works only in an interactive session. Desktop app sessions stay read only, and the cockpit says why.
- `zenarch serve` (or `zenarch demo`) running, to use the cockpit.

## First screen: choose your assistant
On first entry, before anything else, the cockpit asks which assistant you work with: **Claude Code (via channels)** or a **local model gateway** (endpoint, key, Test connection, model; see [local-model.md](local-model.md)). It asks whenever no choice is saved yet in `assistant.json`, even when the home already has sessions. Change it later in Settings or with the assistant switch in the chat bar.

## New chat from the cockpit
The chat bar has **New chat** next to the **Chats** picker.
- **Local model:** New chat starts a new conversation thread. Chats lists your earlier threads.
- **Claude Code:** New chat opens a dialog. Pick the working folder (the last one you used is the default; **Choose folder...** opens your system's folder dialog, so the browser never sends a path), then **Open terminal**. ZenArch opens a visible terminal in that folder running your own interactive `claude --dangerously-load-development-channels server:zenarch` with `ZENARCH_CHAT=1`: Windows Terminal if present, else PowerShell on Windows; Terminal on macOS; `x-terminal-emulator` (or gnome-terminal, konsole, xterm) on Linux. With no terminal found, the dialog shows the command to copy. Accept the development-channels warning in the terminal: the window is always in front, never minimized, and the cockpit says so. With the ZenArch channel plugin installed the line is `claude --dangerously-load-development-channels plugin:zenarch@zenarch-local`. It is `claude --channels plugin:zenarch@zenarch-local` only when the managed settings allow-list names the plugin and the installed plugin files match this ZenArch; otherwise the plain `--channels` flag would start Claude Code with no channel, because during the research preview it accepts only plugins on Anthropic's allowlist (https://code.claude.com/docs/en/channels, "Research preview", read 18/12/2026). Whether a personal Max account honors the managed allow-list is [TO VERIFY]. The cockpit waits for the new session to be "chat ready" and selects it.
- The launch is `POST /api/chat/launch` (folder index only), the folder dialog is `POST /api/chat/pick-folder`: start token, loopback Host and same-origin Origin checked, at most one launch per 5 s, each one audited (`chat.launch`, `chat.pick-folder`, no path). Never `claude -p`. The permission mode picked under the box is passed as `--permission-mode` (allow-listed); Bypass permissions (godmode, board amendment 14/12/2026) is offered only after a warning and audited. Folders you picked are kept in `launch.json` in the ZenArch home (at most 8).

## What "chat ready" means (18/12/2026)
A link file only says that the `zenarch mcp` process of the session runs. Claude Code can run it and still not register the channel (the warning not accepted, a channel it refuses, a stale plugin), and then a message sits in the inbox for ever. So ZenArch proves the channel with a round trip (`src/core/chat-ready.ts`): one hidden check message goes into the inbox, and the session is **ready** only when the outbox holds the answer (`zenarch_reply` with the token). The check and its answer are hidden from the chat log. State comes from these files only, never from screen text (rule 13):

| State | Meaning | What the cockpit says |
|---|---|---|
| `starting` / `checking` | linked, the check is out (first minute) | "Claude is still starting in its terminal window. Accept the warning there." |
| `no-answer` | no check answered after a minute; a new check goes every 30 s, ten at most | the likely causes and **Open a new chat** |
| `ready` | a check came back | green; "Connect a model" hides |
| `busy` | ready before, but a message of yours waited a minute | "Claude is busy with another task" |
| `off` | no live link | "This session has ended" and **Open a new chat** |

`GET /api/chat` carries `states` (and `state` for one session); `POST /api/chat/recheck` (a session id) sends one more check. The top bar says "Claude, no chat answering yet" (ochre) until one session is ready.

## Start a chat-ready session by hand
PowerShell:
```
$env:ZENARCH_CHAT = '1'; claude --dangerously-load-development-channels server:zenarch
```
bash:
```
ZENARCH_CHAT=1 claude --dangerously-load-development-channels server:zenarch
```
Claude Code shows "WARNING: Loading development channels". Choose "I am using this for local development". The flag has that name because ZenArch is not on the approved channel list; ZenArch is local code that you run yourself.

## How to chat
1. Open the cockpit. Press **New chat**, or pick a session with the "chat ready" tag in "Sessions and agents" or in **Chats**.
2. Type in the command bar and press Enter.
3. Claude's reply appears above the bar. A test reply came back in about 12 s.

## Permissions
In the default permission mode, Claude Code asks before each `zenarch_reply` call. `zenarch setup --yes` adds the allow rule `mcp__zenarch__zenarch_reply` to `permissions.allow` in your Claude Code user settings, so replies need no prompt. It adds only that one tool: no wildcard and no other ZenArch tool. `zenarch setup` without `--yes` shows the change first, and `zenarch setup --remove --yes` takes the rule out again.

Permission relay (approving tools from the cockpit) is not built yet. It is a later part.

## What is stored where
Under the data home (`~/.zenarch` or `ZENARCH_HOME`), one folder per session: `chat/<sessionId>/`.

| File | Holds | Written by |
|---|---|---|
| `link.json` | Process id, folder, start time. Exists while the session runs. | the MCP process |
| `inbox.jsonl` | Your messages (board to Claude) | the server |
| `outbox.jsonl` | Claude's replies (Claude to board) | the MCP process |

The audit log gets one `chat.send` entry per message you send: message id and length, never the text. See [PRIVACY.md](../PRIVACY.md).

## Attachments
You can attach files to a message (`POST /api/chat/upload`, then send the upload ids as `files` with the message).
- Up to 5 files per message, 10 MiB each.
- Types: images (png, jpg, jpeg, gif, webp; checked by their first bytes), text and code (txt, md, json, csv, yaml, xml, html, css, js, ts, py, rs, go, java, c, cpp, sh, sql, toml and similar; must be UTF-8), and pdf. Anything else is refused with 415.
- Files are kept in `<home>/chat-uploads/<session>/` (owner-only) until you clear them (`POST /api/chat/uploads/clear`) or delete the folder.
- A Claude session gets the local path of each file in the message and reads it with its own file tools.
- The local model gets text files inline (16000 characters each, 24000 for the message). Images go only if Settings, Local model, "Model accepts images" is on. PDF files are refused: use a Claude session.

In the cockpit, press the paperclip, drop files on the chat box, or paste an image into it. Each file uploads at once and shows a chip with its size and state; the x removes it. Images up to 2 MiB get a small preview. With only files and no text, the message is "(see attached files)". On the local model, images need Settings, Local model, "Model accepts images"; the box says so and holds the send until you turn it on or remove the image. Settings has "Clear uploads" (click twice) to delete every upload.

## Dictation
Settings, "Voice dictation" (off by default) adds a microphone button to the message box. It uses the speech service of your browser (Web Speech API): in Chrome and Edge your voice goes to the browser maker's servers to become text. ZenArch only receives the text you send and never the audio. The language follows the screen (Arabic: ar-DZ, English: en-US). It stops when you send, press Esc, or leave the page. Browsers without speech recognition show no button.

## Limits
- Plain text, 1 to 4000 characters per message. The request body is at most 16 KiB.
- Only a live session can receive messages. A session that ended has no `link.json`.
- Messages sent before a session started are not replayed to it.
- Old messages stay in the chat files. Delete `<home>/chat/<sessionId>/` to remove them.
- Replies go through the `zenarch_reply` tool. See [mcp.md](mcp.md), "Channel mode".

## Quiet start with the channel plugin (P1-047, P1-071)

A new chat loads the plugin (instead of a hand-registered server) when all of these hold (checked at each launch by `src/adapters/claude-code/channel-plugin.ts`, read only):

- The plugin `zenarch@zenarch-local` is installed and not disabled in Claude Code (a local marketplace whose `.mcp.json` runs `zenarch mcp`).
- No hand-registered MCP server named `zenarch` (user or project scope): Claude Code then suppresses the plugin's server as a duplicate (seen in a debug log, 14/12/2026). Remove it with `claude mcp remove zenarch -s user`.

It starts with `--channels` only when also the managed settings allow its channel (`channelsEnabled: true` and `{ "marketplace": "zenarch-local", "plugin": "zenarch" }` in `allowedChannelPlugins`; `managed-settings.json` in `C:\Program Files\ClaudeCode\` on Windows, `/Library/Application Support/ClaudeCode/` on macOS, `/etc/claude-code/` on Linux; writing it needs an administrator once) and the installed plugin files match. In every other case it uses the development flag and the person accepts the warning in the terminal. No launch is ever minimized (18/12/2026).

**The plugin follows the running install (18/12/2026).** Before each launch ZenArch compares the files of the local marketplace and the copy Claude Code keeps of the plugin (`installPath` in `~/.claude/plugins/installed_plugins.json`) with what the running ZenArch would write, and rewrites the ones that differ, so the plugin's `.mcp.json` runs the entry of the code that runs now (the `dist` CLI of the npm package, or the `src` file of a repository run). It writes only those files, never creates the installed folder, runs no `claude` command, and audits the write as `chat.plugin-sync` (file names only). [TO VERIFY: that Claude Code reads the cached copy again at the next start; if not, run `zenarch channel --yes` once.]

Under the plugin the reply tool is `mcp__plugin_zenarch_zenarch__zenarch_reply`; `zenarch setup --yes` allows it. Tried on Windows 11 with Claude Code 2.1.346 (14/12/2026); macOS and Linux not tried yet [TO VERIFY]. `zenarch channel --yes` installs the plugin (a local marketplace in `<home>/claude-marketplace` whose server runs `zenarch mcp`) and removes a hand-registered user `zenarch` server after a backup of `~/.claude.json`; it shows the plan first without `--yes`. It then merges `channelsEnabled: true` and the `zenarch-local` entry into the managed settings file with one administrator prompt (UAC on Windows, sudo elsewhere), after a backup made by the same elevated command; an unreadable file, a non-list allow-list or `channelsEnabled: false` set by an administrator is left alone. The installers run `zenarch channel --yes` when Claude Code is installed.

## Connect Claude Code from the cockpit (P1-102 to P1-105)
`zenarch setup` can also be done from Settings, in one click, after you see the change.
- `GET /api/connect-claude` shows the plan: the changes in plain words, the settings file they touch (shown only in the local cockpit), and a plan id (the SHA-256 of the file text now and the text planned). It writes nothing. A settings file that cannot be read or is not a JSON object gives the state `unreadable` with a reason that never quotes the file.
- `POST /api/connect-claude` with `{ plan }` writes only that plan. The server reads the file again and builds the plan again: another id gives 409 and the new plan, and nothing is written. It makes a backup `settings.json.zenarch-backup-<stamp>` first (the answer gives its name, not its folder) and writes the audit line `claude.connect` (the list of changes, no path, no content) before the file changes.
- **Undo.** After a connect, the `undo` part of the GET answer says whether the backup can be put back, and carries an id. `POST /api/connect-claude/undo` with `{ plan: <that id> }` restores the backup byte for byte, only while the settings file is still exactly what ZenArch wrote. If the file changed since, or the backup is gone or changed, the answer is 409 and nothing is written. When there was no settings file before, the undo removes the file under the same condition. The audit line is `claude.connect-undo` (no path, no content), written before the change.
- ZenArch keeps only hashes, the backup's base name and whether a file existed in `control/claude-connect.json` of its own home, never the settings text. The browser never sends a path or a backup name.
- Both writes are the actions `claude.connect` and `claude.connect-undo` of the human source, level L2: they pass the same checks as other human writes (start token, same origin, JSON), they are refused while ZenArch is halted, and they are not reachable from the phone listener or from an agent.
- The administrator step (the managed settings for the channel plugin) is not done here: run `zenarch channel --yes` in a terminal.

## Troubleshooting
- **No "chat ready" tag.** Check that `ZENARCH_CHAT=1` was set in the shell that started `claude`, and that the flag was used. In the session, run `/mcp` and check that `zenarch` is connected. Check that the cockpit and the session use the same data home.
- **Message sent, no answer.** The session may be busy. Messages queue until Claude can take them.
- **Claude answered in the terminal, not in the cockpit.** Tell it to answer with `zenarch_reply`, using the `chat_id` of the channel message.
- **The dialog about development channels does not appear or the flag is refused.** Your Claude Code may be too old, or your organization has not enabled channels [TO VERIFY].

## Working folder
The chat header shows the folder the session works in (its `cwd`, from `link.json`) while the session runs. "Open folder" asks the server (`POST /api/chat/open-folder` with the session id) to open it in your file manager: `explorer` on Windows, `open` on macOS, `xdg-open` on Linux, run without a shell. The route takes a session id, never a path, so it opens only the folder of a live session. Each open adds a `chat.open-folder` entry to the audit log (session id only, no path).

## Waiting (P6-146)
Every wait has one face: the ZenArch mark, with the arc sweeping over the three dots. It replaces the bouncing dots (from send to the first word), the spinners (send button, upload chip, Retry) and the plain "loading" lines of the first load, of each tab's first read and of the Settings cards.
- **When.** Nothing for the first 300 ms, so a quick answer never flashes. Then the mark, with words for a screen reader (`role="status"`). After 10 seconds a line says what it waits for. After a minute the sweep stops and the line says there is no answer: it never turns for ever.
- **How.** CSS only, on `transform` and `opacity`: a wedge of torii light turns behind a still mask of the arc, so no stroke is animated. With reduced motion the arc stays and the three dots change in turn. Sizes 16 to 96 px.
- **In the terminal.** `src/cli/waiting.ts` draws one line, redrawn in place, in `zenarch` (start), `stop`, `update` (the registry check) and `backup`. Only on a real terminal with colour: a pipe, CI, `NO_COLOR`, `TERM=dumb` and `--no-wait` get no redraw, only the command's own lines. The cursor is shown again at the end, on error and on Ctrl+C. `zenarch update --yes` leaves npm's own output alone while it installs.

## The chat in three sizes (P6-135)
The chat is above every tab, not only Command, and the sticky box at the bottom of Command is gone. It is mounted once for the whole cockpit (`ChatDock`), so a change of tab or of size keeps the conversation, the draft, the attachments and a reply that is still running.
- **Sizes.** `min`: a round button at the end of the screen with the mark, a dot for the state (a chat is open, one can be started, or nothing is connected) and a count of replies that came while it was folded. `side`: a panel beside the page; from 900 px wide the page makes room and is never covered, below that the panel floats over with space above it. `full`: the whole page.
- **First time.** `side` when a local model is on or a Claude chat is live, else `min`. After that the size you chose is kept in the browser (`chat` in the preferences).
- **Keys.** Ctrl or Cmd with a full stop opens the chat at the side or folds it; Escape in the full page goes back to the side. A change from the keyboard has no animation. Focus goes to the box on open and back to the button on close.
- **Motion.** Open and fold move only opacity and transform. The jump between side and full is not animated. With reduced motion only opacity changes.
- **Log.** It fills the panel and scrolls inside it; "jump to the latest" stays. In the full page it keeps a reading width.
- **Phone.** The same three sizes, as a sheet above the bottom bar (the full size covers it). A paired phone has no chat, as before: nothing about permissions changes.
- Target, chats, project menu, mode, model picker, attachments, voice, the usage line and New chat all work as in the old bar.
