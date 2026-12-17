// Move the policy inbox to the audit log (P2-037). The hooks append lines to <home>/policy/inbox.jsonl; the
// server renames the file away, appends one audit entry per valid line (`policy.deny`, `policy.ask` or
// `policy.allow-remembered`) and deletes the moved file. A file left by a crash is moved first at the next run.
// The audit entry's time is the move time; the hook's own time is in the detail.
import { readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import path from "node:path";

import { AuditLog } from "./audit.ts";
import { inboxFile } from "../sensors/policy-inbox.mjs";

export const DRAIN_EVERY_MS = 2_000;
const LEVEL = /^L[0-4]$/;

/** The audit action of an inbox line, or undefined when the line is not one. */
function actionOf(entry: Record<string, unknown>): string | undefined {
  if (entry["decision"] === "deny") return "policy.deny";
  if (entry["decision"] === "ask") return "policy.ask";
  if (entry["decision"] === "allow" && typeof entry["rule"] === "string" && entry["rule"].startsWith("approval:")) return "policy.allow-remembered";
  return undefined;
}

/** Move every waiting inbox line to the audit log. Returns how many entries were written. */
export function drainPolicyInbox(home: string, now: Date = new Date()): number {
  const file = inboxFile(home);
  const dir = path.dirname(file);
  try {
    renameSync(file, path.join(dir, `inbox.${now.getTime()}.moving`));
  } catch {
    // silent: no new lines
  }
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".moving")).sort();
  } catch {
    return 0;
  }
  const audit = new AuditLog(home);
  let written = 0;
  for (const name of names) {
    const moving = path.join(dir, name);
    for (const line of readFileSync(moving, "utf8").split("\n")) {
      let entry: Record<string, unknown>;
      try {
        entry = JSON.parse(line) as Record<string, unknown>;
      } catch {
        // silent: an empty or torn line has nothing to audit
        continue; // an empty or torn line
      }
      const action = entry && typeof entry === "object" ? actionOf(entry) : undefined;
      if (action === undefined || typeof entry["level"] !== "string" || !LEVEL.test(entry["level"])) continue;
      const { session, tool, mode, source, hook, level, kind, rule, ts, counted } = entry;
      const actor = `${typeof source === "string" ? source : "agent"}${typeof session === "string" ? `:${session}` : ""}`;
      const detail = JSON.parse(JSON.stringify({ level, kind, rule, mode, hook, at: ts, counted })) as Record<string, unknown>;
      audit.append({ actor, action, ...(typeof tool === "string" ? { target: tool } : {}), detail }, { at: now });
      written++;
    }
    rmSync(moving, { force: true });
  }
  return written;
}

/** Drain at start and every two seconds; a failure never stops the server. */
export function startPolicyInbox(home: string, everyMs: number = DRAIN_EVERY_MS): { stop(): void } {
  const run = () => {
    try {
      drainPolicyInbox(home);
    } catch {
      // silent: the next run tries again; the lines stay in the moved file
    }
  };
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
