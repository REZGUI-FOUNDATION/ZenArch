// zenarch tools (P6-144): look for the tools already on this computer and print them as a table (--json for JSON).
// Read only: it asks fixed loopback addresses (GET), looks in the PATH folders and tests that data folders exist.
// It never runs a tool and never connects one; the cockpit's + button connects. See docs/tools-search.md.
import { buildConnectPlan } from "../server/connect-claude.ts";
import { codeLine } from "../core/problems.ts";
import { searchTools } from "../core/tool-discovery.ts";
import type { SearchOptions, ToolRow } from "../core/tool-discovery.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch tools [--json]";

const cell = (r: ToolRow): string => {
  const d = r.detail;
  const parts = [r.address, d?.count === undefined ? undefined : d.companies === undefined ? `${d.count} recent sessions` : `${d.count} companies`, d?.companies?.join(", ")].filter((x) => x !== undefined && x !== "");
  return parts.join(" | ");
};

/** The rows as a table: one line per tool. Pure. */
export function toolsTable(rows: readonly ToolRow[]): string {
  const head = ["tool", "found", "via", "state", "detail"];
  const body = rows.map((r) => [r.name, r.found, r.via.join("+") || "-", r.state + (r.needs === undefined ? "" : ` (${r.needs})`), cell(r)]);
  const width = head.map((_, i) => Math.max(head[i]!.length, ...body.map((b) => b[i]!.length)));
  const line = (c: string[]): string => c.map((x, i) => x.padEnd(width[i]!)).join("  ").trimEnd();
  return [line(head), ...body.map(line)].join("\n");
}

export async function runTools(args: string[], io: Io, options: SearchOptions = {}): Promise<number> {
  const json = args.includes("--json");
  if (args.some((a) => a !== "--json")) {
    io.err(USAGE);
    return 2;
  }
  try {
    // The terminal knows only Claude Code's connection (its settings file); the others are shown in the cockpit.
    const connected = options.connected ?? ((id: string) => id === "claude-code" && buildConnectPlan().state === "connected");
    const rows = await searchTools({ ...options, connected });
    io.out(json ? JSON.stringify(rows, null, 2) : toolsTable(rows));
    return 0;
  } catch {
    io.err(codeLine("ZEN-CONN-04", "zenarch tools"));
    return 1;
  }
}
