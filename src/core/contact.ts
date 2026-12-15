// The direct-contact signal (P1-077): a real record that the centre (the board through the cockpit, or the
// assistant) contacted one specific agent directly, for example a cockpit chat message sent to one Claude Code
// session. The map draws a short red link from the centre to that agent for a minute. It is still a route
// through ZenArch (AGENTS.md rule 14): the contact is emitted on the event bus, audited, then journaled
// (signals.ts); the straight line only shows who was contacted. The fold is pure.
//
// Sources today: the cockpit chat (`via: "chat"`). Not a source yet: agents of an agent company, because the
// adapter is read only and an assignment made inside the orchestrator does not pass through ZenArch.
import { z } from "zod";
import { defineEvent } from "./events.ts";
import type { JournalRecord } from "./journal.ts";
import { SIGNAL_SOURCE } from "./signals.ts";

/** `target` is the row key of the agent on the map (`s:<session id>` for an interactive session). */
export const CONTACT_DIRECT = defineEvent("contact.direct", z.object({ target: z.string().regex(/^[as]:[A-Za-z0-9:._-]{1,200}$/), via: z.enum(["chat"]) }));

export interface DirectContact {
  /** Row key of the agent on the map. */
  target: string;
  via: "chat";
  /** Time of the latest contact. */
  at: string;
}

/** The latest contact of each target inside [from, to], sorted by target. */
export function directContacts(records: Iterable<JournalRecord>, from: Date, to: Date): DirectContact[] {
  const latest = new Map<string, DirectContact>();
  for (const r of records) {
    const t = Date.parse(r.ts);
    if (r.source !== SIGNAL_SOURCE || r.type !== CONTACT_DIRECT.name || !(t >= from.getTime() && t <= to.getTime())) continue;
    const p = CONTACT_DIRECT.schema.safeParse(r.data);
    if (!p.success) continue;
    const prev = latest.get(p.data.target);
    if (prev === undefined || prev.at <= r.ts) latest.set(p.data.target, { target: p.data.target, via: p.data.via, at: r.ts });
  }
  return [...latest.values()].sort((a, b) => (a.target < b.target ? -1 : a.target > b.target ? 1 : 0));
}
