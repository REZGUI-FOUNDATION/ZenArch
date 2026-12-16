// What the guardian writes down (P6-093): one journal record per try, in the shape of the repair incidents
// (`repair.incident`, P6-096), so the Health page and the learning read it like any other repair, and one audit line
// before each new start. Codes and numbers only: no message, no path. Loaded after the first failure, not before:
// the guardian stays small while nothing is wrong.
import { randomBytes } from "node:crypto";
import { AuditLog } from "../core/audit.ts";
import { Journal } from "../core/journal.ts";

export type Cause = "crashed" | "no-heartbeat" | "start-failed";

export interface ServerFault {
  incident: string;
  /** 1, 2, 3... inside one incident; 0 when no new start was made. */
  try: number;
  cause: Cause;
  /** The exit code of the server, or null (ended by a signal, or frozen). */
  code: number | null;
  ms: number;
  /** The human asked for this start on the safe page (P6-094). */
  human?: boolean;
}
/** "rolled-back" is the word of the incidents for "the fault is still there after this try". */
export type FaultResult = "started" | "repaired" | "rolled-back" | "set-aside";

export const newIncident = (): string => `inc-${randomBytes(4).toString("hex")}`;

/** Never throws: a full disk or a damaged audit log must not stop the new start. */
export function recordFault(home: string, f: ServerFault, result: FaultResult, at: Date = new Date()): void {
  const symptom = f.cause === "no-heartbeat" ? "server-frozen" : "server-stopped";
  const ok = result === "repaired";
  const tried = f.try > 0;
  if (result === "started" || result === "set-aside") {
    try {
      new AuditLog(home).append({ actor: f.human === true ? "board" : "zenarch:guardian", action: result === "started" ? "guardian.restart" : "guardian.gave-up", target: "server", detail: { incident: f.incident, try: f.try, cause: f.cause } }, { at });
    } catch {
      // The audit log has its own check and its own repair.
    }
  }
  try {
    new Journal(home).append(
      "repair.incident",
      {
        v: 1,
        incident: f.incident,
        try: f.try,
        part: "server",
        state: "broken",
        symptom,
        evidence: f.code === null ? {} : { code: f.code },
        cause: f.cause,
        remedy: tried ? "server-restart" : null,
        steps: tried && result !== "started" ? [{ step: "server.start", ok, ms: f.ms }] : [],
        level: tried ? 1 : null,
        result,
        allowed: !tried ? "no" : f.human === true ? "human" : "alone",
        rule: result === "set-aside" ? "tries" : null,
        after: result === "repaired" ? { state: "ok", symptom: null } : result === "rolled-back" ? { state: "broken", symptom } : null,
        ms: f.ms,
      },
      { source: "zenarch", at },
    );
  } catch {
    // Nothing to write to: the log of the server says it too.
  }
}
