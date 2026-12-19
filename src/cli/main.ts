// The zenarch command line: a small command table (part 1.10, #104).
// Add a command with one line in COMMANDS.
import { readFileSync } from "node:fs";
import { runAudit } from "./audit.ts";
import { runAutostart } from "./autostart.ts";
import { runBackup, runRestore } from "./backup.ts";
import { runChannel } from "./channel.ts";
import { runStart, runStop } from "./background.ts";
import { runRepair } from "./repair.ts";
import { runRestart } from "./restart.ts";
import { runMcp } from "./mcp.ts";
import { runPlugins } from "./plugins.ts";
import { runRun } from "./run.ts";
import { runDemo } from "./demo.ts";
import { runBridge } from "./bridge.ts";
import { runDoctor } from "./doctor.ts";
import { runHalt, runResume } from "./halt.ts";
import { runForget } from "./forget.ts";
import { runHelp } from "./help.ts";
import { runServe } from "./serve.ts";
import { runSetup } from "./setup.ts";
import { runShortcut } from "./shortcut.ts";
import { runStatus } from "./status.ts";
import { runOpenClaw } from "./openclaw.ts";
import { runTelegram } from "./telegram.ts";
import { runToken } from "./token.ts";
import { runMetrics } from "./metrics.ts";
import { runTools } from "./tools.ts";
import { runTask } from "./task.ts";
import { runUninstall } from "./uninstall.ts";
import { runUpdate } from "./update.ts";

export interface Io {
  out(s: string): void;
  err(s: string): void;
}

type Command = { summary: string; run: (args: string[], io: Io) => Promise<number> | number };

const COMMANDS: Record<string, Command> = {
  status: { summary: "Print the situation report (read only)", run: runStatus },
  serve: { summary: "Run the server in this terminal (foreground)", run: runServe },
  stop: { summary: "Stop the background server", run: runStop },
  restart: { summary: "Stop the background server and start it again (same port, no new tab)", run: (args, io) => runRestart(args, io) },
  repair: { summary: "Show what is wrong and what ZenArch would do; --yes repairs, --json prints JSON", run: (args, io) => runRepair(args, io) },
  channel: { summary: "Set up the Claude Code channel plugin, only when channels are available for your account; the default chat needs nothing (--yes writes; --no-admin adds only the skill and tools, with no administrator prompt)", run: (args, io) => runChannel(args, io) },
  setup: { summary: "Connect Claude Code (shows the change; --yes writes it)", run: runSetup },
  doctor: { summary: "Check Node, data home, sensors, port and UI", run: runDoctor },
  mcp: { summary: "Read-only MCP server over stdio", run: runMcp },
  shortcut: { summary: "Add or remove the ZenArch desktop icon: on or off", run: runShortcut },
  autostart: { summary: "Start ZenArch at login: on, off or status (--yes writes)", run: runAutostart },
  demo: { summary: "Serve fake demo data with a live writer", run: runDemo },
  run: { summary: "Record an auto run: start or end (the blue glow of the map)", run: (args, io) => runRun(args, io) },
  task: { summary: "Add, move or list tasks; writes go through the policy engine as an agent", run: (args, io) => runTask(args, io) },
  halt: { summary: "Emergency stop: deny every pending request and new action (no server needed)", run: (args, io) => runHalt(args, io) },
  resume: { summary: "Resume after a stop: refused here, the human uses the cockpit button", run: (args, io) => runResume(args, io) },
  telegram: { summary: "Set or remove the Telegram bot token (read from standard input): token [--remove]", run: (args, io) => runTelegram(args, io) },
  token: { summary: "Make a new server token: rotate (old browser cookies are refused)", run: (args, io) => runToken(args, io) },
  audit: { summary: "Check the audit log's hash chain: verify (read only)", run: runAudit },
  plugins: { summary: "Check a plugin folder, or accept it into the lock (--yes writes)", run: runPlugins },
  backup: { summary: "Copy the data home to a new folder (keys left out)", run: runBackup },
  restore: { summary: "Restore a checked backup; the current data is kept aside (--yes writes)", run: runRestore },
  bridge: { summary: "Run a tool and forward its bridge events to ZenArch (ZENARCH_CONNECTION)", run: runBridge },
  openclaw: { summary: "Set the OpenClaw gateway token from standard input: secret [--remove]", run: (args, io) => runOpenClaw(args, io) },
  forget: { summary: "Forget one session's data; the audit keeps that it happened (--yes writes)", run: runForget },
  metrics: { summary: "ZenArch's numbers from its own records: first reply, verified success, human help, repairs; --json prints JSON (read only)", run: (args, io) => runMetrics(args, io) },
  tools: { summary: "Look for the tools already on this PC: address, command, folder; --json prints JSON (read only)", run: (args, io) => runTools(args, io) },
  update: { summary: "Check for a newer version (--yes installs)", run: runUpdate },
  uninstall: { summary: "Undo autostart, the icon and our Claude Code hooks (--yes writes)", run: (args, io) => runUninstall(args, io) },
  help: { summary: "Show this help, or answer a question from the handbook: help [question]", run: (args, io) => runHelp(args, io) },
};

export function usage(): string {
  const rows = Object.entries(COMMANDS).map(([name, c]) => `  ${name.padEnd(11)}${c.summary}`);
  return ["Usage: zenarch [command] [options]", "", "With no command: start ZenArch in the background and open the browser (--no-open, --verbose).", "", "Commands:", ...rows, "", "Options:", "  -v, --version  Print the version", "  -h, --help     Show this help"].join("\n");
}

export function version(): string {
  const file = new URL("../../package.json", import.meta.url);
  return (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
}

export async function main(argv: string[], io: Io): Promise<number> {
  const [name, ...rest] = argv;
  if (name === "--help" || name === "-h") return (io.out(usage()), 0);
  if (name === "--version" || name === "-v") return (io.out(version()), 0);
  if (name === undefined || name.startsWith("--")) return runStart(argv, io);
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (command === undefined) {
    io.err(`Unknown command: ${name}\n${usage()}`);
    return 2;
  }
  return command.run(rest, io);
}
