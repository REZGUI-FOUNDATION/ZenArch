// The early warning (P6-110, design docs/design/P6-090-self-repair.md, part 5): the same fault for the third time is a
// notice, also when each repair worked, because something keeps causing it. It counts the incidents ZenArch measured in
// the last days. A fault counts when it was repaired, or is there now: a restart in the middle of a fault opens a second
// incident for it, and that is no second time. It starts nothing. "Seen" starts the count again.
import { z } from "zod";

import { AuditLog } from "../audit.ts";
import { DamagedDocument, readDoc, writeDoc } from "../control.ts";
import type { Source } from "../control.ts";
import type { PartState, Symptom } from "./check.ts";
import type { SeenIncident } from "./history.ts";
import { actorOf } from "./share.ts";

export const WARN_AFTER = 3;
export const WARNINGS_DOC = "repair-warnings";
const MAX_SEEN = 100;

export interface RepairWarning { part: string; symptom: Symptom; cause: string; times: number; first: string; last: string; now: boolean }
type Seen = Record<string, string>;
const keyOf = (w: { part: string; symptom?: string; cause: string }): string => `${w.part}/${w.symptom}/${w.cause}`;
const schema = z.strictObject({ v: z.literal(1), seen: z.record(z.string(), z.iso.datetime()) });

function load(home: string): Seen {
  const d = readDoc(home, WARNINGS_DOC);
  if (d === undefined) return {};
  const parsed = schema.safeParse(d);
  if (!parsed.success) throw new DamagedDocument(WARNINGS_DOC);
  return parsed.data.seen;
}
/** A damaged record hides nothing: every warning shows again. */
export function readSeen(home: string): Seen {
  try {
    return load(home);
  } catch {
    return {};
  }
}

/** The faults that came three times, the newest first. `tries` is in any order. Pure. */
export function warningsFrom(tries: readonly SeenIncident[], parts: readonly PartState[], seen: Seen): RepairWarning[] {
  const faults = new Map<string, SeenIncident>(); // the last try of each incident, which says how it ended
  for (const t of tries) {
    const old = faults.get(t.incident);
    if (old === undefined || t.ts > old.ts || (t.ts === old.ts && t.try > old.try)) faults.set(t.incident, t);
  }
  const groups = new Map<string, RepairWarning>();
  for (const f of [...faults.values()].sort((a, b) => a.ts.localeCompare(b.ts))) {
    const open = f.result !== "repaired";
    const there = open && parts.some((p) => p.part === f.part && p.state !== "ok" && p.symptom === f.symptom);
    // The cause of a fault that was never cured is not proven, so it joins the group of its part and symptom.
    const same = open ? [...groups.values()].findLast((g) => g.part === f.part && g.symptom === f.symptom) : groups.get(keyOf(f));
    if (open && (!there || same === undefined || same.now)) continue;
    if (f.ts <= (seen[keyOf(same ?? f)] ?? "")) continue;
    if (same === undefined) groups.set(keyOf(f), { part: f.part, symptom: f.symptom, cause: f.cause, times: 1, first: f.ts, last: f.ts, now: false });
    else Object.assign(same, { times: same.times + 1, last: f.ts, now: open });
  }
  return [...groups.values()].filter((g) => g.times >= WARN_AFTER).sort((a, b) => b.last.localeCompare(a.last));
}

/** The human saw this warning: it comes back only after three more times. Audited first. */
export function markWarningSeen(home: string, source: Source, w: RepairWarning, at: Date): void {
  if (source.kind !== "human") throw new Error("only the human answers a warning");
  const { [keyOf(w)]: _old, ...rest } = load(home);
  new AuditLog(home).append({ actor: actorOf(source), action: "repair.warning.seen", target: w.part, detail: { symptom: w.symptom, times: w.times } }, { at });
  writeDoc(home, WARNINGS_DOC, { v: 1, seen: Object.fromEntries([...Object.entries(rest), [keyOf(w), w.last]].slice(-MAX_SEEN)) } as { v: number });
}
