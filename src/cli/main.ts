// The zenarch command line: a small command table (part 1.10, #104).
// Add a command with one line in COMMANDS.
import { readFileSync } from "node:fs";
import { runMcp } from "./mcp.ts";
import { runDemo } from "./demo.ts";
import { runServe } from "./serve.ts";
import { runStatus } from "./status.ts";

export interface Io {
  out(s: string): void;
  err(s: string): void;
}

type Command = { summary: string; run: (args: string[], io: Io) => Promise<number> | number };

const COMMANDS: Record<string, Command> = {
  status: { summary: "Print the situation report (read only)", run: runStatus },
  serve: { summary: "Start the read-only local server", run: runServe },
  mcp: { summary: "Read-only MCP server over stdio", run: runMcp },
  demo: { summary: "Serve fake demo data with a live writer", run: runDemo },
  help: { summary: "Show this help", run: (_args, io) => (io.out(usage()), 0) },
};

export function usage(): string {
  const rows = Object.entries(COMMANDS).map(([name, c]) => `  ${name.padEnd(8)}${c.summary}`);
  return ["Usage: zenarch <command> [options]", "", "Commands:", ...rows, "", "Options:", "  -v, --version  Print the version", "  -h, --help     Show this help"].join("\n");
}

function version(): string {
  const file = new URL("../../package.json", import.meta.url);
  return (JSON.parse(readFileSync(file, "utf8")) as { version: string }).version;
}

export async function main(argv: string[], io: Io): Promise<number> {
  const [name, ...rest] = argv;
  if (name === undefined || name === "--help" || name === "-h") return (io.out(usage()), 0);
  if (name === "--version" || name === "-v") return (io.out(version()), 0);
  const command = Object.hasOwn(COMMANDS, name) ? COMMANDS[name] : undefined;
  if (command === undefined) {
    io.err(`Unknown command: ${name}\n${usage()}`);
    return 2;
  }
  return command.run(rest, io);
}
