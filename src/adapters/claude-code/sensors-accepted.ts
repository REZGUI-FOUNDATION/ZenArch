// What the human accepted about ZenArch's sensor entries (P6-098), in control/sensors-accepted.json. A repair puts
// entries back alone only when they are exactly the ones the human said yes to, so this keeps the SHA-256 of those
// entries (never a path or a command), or that the human removed them. Absent sensors are then a choice, not a fault.
import { createHash } from "node:crypto";

import { canonicalJson } from "../../core/audit.ts";
import { readDoc, writeDoc } from "../../core/control.ts";
import { planInstall } from "./setup.ts";
import type { SensorPaths } from "./setup.ts";

export const ACCEPTED_DOC = "sensors-accepted";
/** `yes`: these very entries. `changed`: others, so ZenArch moved or a new version wants more. `no`: removed by the human. */
export type Accepted = "yes" | "changed" | "no" | "unknown";

/** The hook entries this copy of ZenArch writes into empty settings, as one hash. */
function entriesHash(paths: SensorPaths): string {
  return createHash("sha256").update(canonicalJson(planInstall({}, paths).next["hooks"])).digest("hex");
}

/** Remember the human's yes (a hash) or removal. A record that cannot be written means "unknown", and that asks. */
export function recordAccepted(home: string, accepted: SensorPaths | false, now: Date = new Date()): boolean {
  try {
    const doc = accepted === false ? { v: 1, accepted: false, at: now.toISOString() } : { v: 1, accepted: true, entries: entriesHash(accepted), at: now.toISOString() };
    writeDoc(home, ACCEPTED_DOC, doc);
    return true;
  } catch {
    return false;
  }
}

/** At the uninstall: an earlier yes becomes a removal. With no record nothing is written, so no data folder appears. */
export function forgetAccepted(home: string): void {
  if (readAccepted(home, { observe: "", statusline: "" }) !== "unknown") recordAccepted(home, false);
}

export function readAccepted(home: string, paths: SensorPaths): Accepted {
  try {
    const d = readDoc(home, ACCEPTED_DOC) as { v?: unknown; accepted?: unknown; entries?: unknown } | undefined;
    if (d?.v !== 1) return "unknown";
    if (d.accepted === false) return "no";
    return d.accepted !== true ? "unknown" : d.entries === entriesHash(paths) ? "yes" : "changed";
  } catch {
    return "unknown";
  }
}
