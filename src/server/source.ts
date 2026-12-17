// Where the server's read-only data comes from (part 1.8, #61): the journal and the quota file.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isValidSessionId } from "../core/chat.ts";
import { sessionCost } from "../core/cost.ts";
import { listPending } from "../core/decisions.ts";
import { Journal, utcDay } from "../core/journal.ts";
import type { JournalRecord } from "../core/journal.ts";
import { resolveInside } from "../core/paths.ts";
import { buildSitrep, sitrepWindow } from "../core/sitrep.ts";
import { openHumanSteps } from "../core/steps.ts";
import { readTasks } from "../core/tasks.ts";
import type { Sitrep } from "../core/sitrep.ts";

/** The journal records of the days that overlap [from, to]. Bad lines are skipped here. */
export function recordsSince(home: string, from: Date, to: Date): JournalRecord[] {
  const journal = new Journal(home);
  const first = utcDay(from);
  const last = utcDay(to);
  const out: JournalRecord[] = [];
  for (const day of journal.days()) {
    if (day >= first && day <= last) out.push(...journal.read(day).records);
  }
  return out;
}

/** The parsed rate-limits.json, or undefined when it is missing or unreadable. */
export function readRateLimits(home: string): unknown {
  const file = resolveInside(home, "sensors/rate-limits.json");
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // silent: no readable file: the report shows that piece as absent
    return undefined;
  }
}

/** The status line copy of one session (P1-045), or undefined. The id is checked by the caller. */
export function readSessionLine(home: string, session: string): unknown {
  const file = resolveInside(home, `sensors/lines/${session}.json`);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    // silent: no readable file: the report shows that piece as absent
    return undefined;
  }
}

/** The situation report for the last 24 hours, as the server shows it. `paths`: add each session's full folder path,
 * only for the local UI (the page and its live stream on 127.0.0.1); the MCP tools, the CLI and the copied report leave it out.
 * `steps`: add the open human steps; the local UI and a paired phone, which answers them (P6-016, P6-018). */
export function currentSitrep(home: string, now: Date = new Date(), paths = false, steps = paths): Sitrep {
  const { from, to } = sitrepWindow(now);
  const report = buildSitrep(recordsSince(home, from, to), { from, to, rateLimits: readRateLimits(home), paths, decisions: listPending(home, to), home: homedir(), costOf: (id) => sessionCost(isValidSessionId(id) ? readSessionLine(home, id) : undefined) });
  if (!steps) return report;
  // Human steps (P3-053) are the human's own work: only the human's screens get them, never the MCP tools or the CLI.
  const open = openHumanSteps(readTasks(home).tasks, to);
  return open.length === 0 ? report : { ...report, humanSteps: open };
}
