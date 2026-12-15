// The auto-run signal (P1-089): a real record that the assistant, or any session, carries tasks on its own
// without the board, for example a night run that takes tasks from the task board. A run has a start and an
// end, written by `zenarch run start` and `zenarch run end` through the event bus, the audit log and the
// journal (signals.ts). A run whose end never comes stops counting at its `until` time, so a crashed run
// never keeps the map blue. The fold is pure: records and the time come in as arguments.
import { z } from "zod";
import { defineEvent } from "./events.ts";
import type { JournalRecord } from "./journal.ts";
import { SIGNAL_SOURCE } from "./signals.ts";

const RUN_ID = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
const WORD = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,63}$/);

export const AUTORUN_START = defineEvent("autorun.start", z.object({ run: RUN_ID, by: WORD, task: WORD.optional(), until: z.iso.datetime() }));
export const AUTORUN_END = defineEvent("autorun.end", z.object({ run: RUN_ID }));
export type AutoRunStart = z.infer<typeof AUTORUN_START.schema>;

/** A run with no end is stale after this many minutes, unless its start asked for another limit. */
export const AUTORUN_DEFAULT_MINUTES = 120;
/** The longest limit a start may ask for. */
export const AUTORUN_MAX_MINUTES = 24 * 60;

/** One auto run that is active at the report time. */
export interface AutoRun {
  run: string;
  /** Who runs it, as the starter named it (for example "night-run"). */
  by: string;
  /** The task it carries, when the starter named one. */
  task?: string;
  startedAt: string;
  /** It stops counting at this time if no end arrives. */
  until: string;
}

/** The runs started at or before `to` that have no end yet and whose `until` is after `to`; oldest first. */
export function activeAutoRuns(records: Iterable<JournalRecord>, to: Date): AutoRun[] {
  const toMs = to.getTime();
  const open = new Map<string, AutoRun>();
  for (const r of records) {
    if (r.source !== SIGNAL_SOURCE || !(Date.parse(r.ts) <= toMs)) continue;
    if (r.type === AUTORUN_START.name) {
      const p = AUTORUN_START.schema.safeParse(r.data);
      if (!p.success) continue;
      const run: AutoRun = { run: p.data.run, by: p.data.by, startedAt: r.ts, until: p.data.until };
      if (p.data.task !== undefined) run.task = p.data.task;
      open.set(run.run, run);
    } else if (r.type === AUTORUN_END.name) {
      const p = AUTORUN_END.schema.safeParse(r.data);
      if (p.success) open.delete(p.data.run);
    }
  }
  return [...open.values()].filter((x) => Date.parse(x.until) > toMs).sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0));
}
