# The zenarch commands (الأوامر)
<!-- Made by scripts/handbook.mjs from src/cli/main.ts. Do not edit by hand: change the code and run `node scripts/handbook.mjs`. -->

Type these in a terminal. With no command: start ZenArch in the background and open the browser (--no-open, --verbose). Options: `-v` or `--version` prints the version, `-h` or `--help` shows the list.

## zenarch status
Print the situation report (read only). Type `zenarch status`.

## zenarch serve
Run the server in this terminal (foreground). Type `zenarch serve`.

## zenarch stop
Stop the background server. Type `zenarch stop`.

## zenarch restart
Stop the background server and start it again (same port, no new tab). Type `zenarch restart`.

## zenarch repair
Show what is wrong and what ZenArch would do; --yes repairs, --json prints JSON. Type `zenarch repair`.

## zenarch channel
Set up the Claude Code channel plugin, only when channels are available for your account; the default chat needs nothing (--yes writes; --no-admin adds only the skill and tools, with no administrator prompt). Type `zenarch channel`.

## zenarch setup
Connect Claude Code (shows the change; --yes writes it). Type `zenarch setup`.

## zenarch doctor
Check Node, data home, sensors, port and UI. Type `zenarch doctor`.

## zenarch mcp
Read-only MCP server over stdio. Type `zenarch mcp`.

## zenarch shortcut
Add or remove the ZenArch desktop icon: on or off. Type `zenarch shortcut`.

## zenarch autostart
Start ZenArch at login: on, off or status (--yes writes). Type `zenarch autostart`.

## zenarch demo
Serve fake demo data with a live writer. Type `zenarch demo`.

## zenarch run
Record an auto run: start or end (the blue glow of the map). Type `zenarch run`.

## zenarch task
Add, move or list tasks; writes go through the policy engine as an agent. Type `zenarch task`.

## zenarch halt
Emergency stop: deny every pending request and new action (no server needed). Type `zenarch halt`.

## zenarch resume
Resume after a stop: refused here, the human uses the cockpit button. Type `zenarch resume`.

## zenarch telegram
Set or remove the Telegram bot token (read from standard input): token [--remove]. Type `zenarch telegram`.

## zenarch token
Make a new server token: rotate (old browser cookies are refused). Type `zenarch token`.

## zenarch audit
Check the audit log's hash chain: verify (read only). Type `zenarch audit`.

## zenarch plugins
Check a plugin folder, or accept it into the lock (--yes writes). Type `zenarch plugins`.

## zenarch backup
Copy the data home to a new folder (keys left out). Type `zenarch backup`.

## zenarch restore
Restore a checked backup; the current data is kept aside (--yes writes). Type `zenarch restore`.

## zenarch bridge
Run a tool and forward its bridge events to ZenArch (ZENARCH_CONNECTION). Type `zenarch bridge`.

## zenarch openclaw
Set the OpenClaw gateway token from standard input: secret [--remove]. Type `zenarch openclaw`.

## zenarch forget
Forget one session's data; the audit keeps that it happened (--yes writes). Type `zenarch forget`.

## zenarch metrics
ZenArch's numbers from its own records: first reply, verified success, human help, repairs; --json prints JSON (read only). Type `zenarch metrics`.

## zenarch tools
Look for the tools already on this PC: address, command, folder; --json prints JSON (read only). Type `zenarch tools`.

## zenarch update
Check for a newer version (--yes installs). Type `zenarch update`.

## zenarch uninstall
Undo autostart, the icon and our Claude Code hooks (--yes writes). Type `zenarch uninstall`.

## zenarch help
Show this help, or answer a question from the handbook: help [question]. Type `zenarch help`.
