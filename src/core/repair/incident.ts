// The record of a repair (P6-096): one journal type, `repair.incident`. The Health page (P6-099) reads it and the
// learning (P6-100) counts it. Every record is a whole picture of one try, keyed by `incident`, `try` and `remedy`: the
// newest record of a key wins, and a key whose last record still says `started` was cut short (the process died).
// It holds codes, numbers and short words only: no message, no error text, no secret, no path. `cleanEvidence`
// already dropped anything else from the evidence.
import { randomBytes } from "node:crypto";

import { Journal, type JournalRecord } from "../journal.ts";
import type { CheckState, Evidence, Symptom } from "./check.ts";
import type { RepairLevel } from "./levels.ts";

export const INCIDENT = "repair.incident";

export type IncidentResult =
  | "started" // written before anything changes
  | "repaired" // the same check that found the fault now says ok
  | "rolled-back" // a step failed or the check still saw the fault; what changed was put back
  | "rollback-failed" // and putting back failed too: the human must look
  | "asked" // waits for the human
  | "declined" // the human said no
  | "refused" // the policy engine said no
  | "set-aside" // out of tries or out of remedies: ZenArch stops trying this part
  | "told"; // nothing to do but tell the human

export interface Incident {
  v: 1;
  /** One fault of one part, from the moment it was seen until the part is sound. */
  incident: string;
  /** 1, 2, 3... inside the incident; 0 when nothing was tried. */
  try: number;
  part: string;
  state: CheckState;
  symptom: Symptom;
  evidence: Evidence;
  cause: string;
  /** The remedy of this try, or null. */
  remedy: string | null;
  steps: { step: string; ok: boolean; ms: number }[];
  level: RepairLevel | null;
  result: IncidentResult;
  /** Who let it run: ZenArch alone, the human's yes, or nobody. */
  allowed: "alone" | "human" | "no";
  /** The rule of the policy engine, or `tries`, `remedies`, `disk` for a stop inside the repair engine. */
  rule: string | null;
  /** What the check said afterwards; null when it was not asked. */
  after: { state: CheckState; symptom: Symptom | null } | null;
  ms: number;
}

export const newIncident = (): string => `inc-${randomBytes(4).toString("hex")}`;

/** Write one record. A journal that cannot be written never stops a repair. */
export function writeIncident(home: string, data: Incident, at: Date): void {
  try {
    new Journal(home).append(INCIDENT, data, { source: "zenarch", at });
  } catch {
    // silent: a full disk or a closed folder: the checks say so by themselves
  }
}

/** The newest picture of each try of each remedy, oldest first. Pure. */
export function foldIncidents(records: readonly JournalRecord[]): (Incident & { ts: string })[] {
  const out = new Map<string, Incident & { ts: string }>();
  for (const r of records) {
    const d = r.data as Incident;
    if (r.type !== INCIDENT || d?.v !== 1 || typeof d.incident !== "string") continue;
    const key = `${d.incident}/${d.try}/${d.remedy ?? ""}`;
    out.set(key, { ...d, ts: r.ts });
  }
  return [...out.values()];
}
