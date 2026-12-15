// Signals ZenArch records about the assistant itself (P1-089 auto run; more later). Each one goes through
// the event bus first, where the payload is checked against its zod schema, then one listener writes it to the
// audit log (who did it) and to the journal (so the situation report and the map can read it). Rule 14: no
// signal reaches the screen any other way. The policy engine joins this route in phase 2.
import { AuditLog } from "./audit.ts";
import { EventBus } from "./events.ts";
import type { EventDef } from "./events.ts";
import { Journal } from "./journal.ts";
import type { JournalRecord } from "./journal.ts";

/** The journal source of every signal recorded here. */
export const SIGNAL_SOURCE = "zenarch";

/** Emit `payload` on a bus whose listener audits it, then journals it. Throws if either write fails. */
export async function recordSignal<T>(home: string, event: EventDef<T>, payload: T, who: { actor: string; target?: string }, at: Date = new Date()): Promise<JournalRecord> {
  const errors: unknown[] = [];
  const bus = new EventBus((error) => errors.push(error));
  let record: JournalRecord | undefined;
  bus.on(event, (value) => {
    // Audit first: when the audit log refuses (a broken tail), nothing is shown on screen either.
    new AuditLog(home).append({ actor: who.actor, action: event.name, ...(who.target !== undefined ? { target: who.target } : {}), detail: value }, { at });
    record = new Journal(home).append(event.name, value, { source: SIGNAL_SOURCE, at });
  });
  await bus.emit(event, payload);
  if (errors.length > 0) throw errors[0];
  if (record === undefined) throw new Error(`signal ${event.name} was not recorded`);
  return record;
}
