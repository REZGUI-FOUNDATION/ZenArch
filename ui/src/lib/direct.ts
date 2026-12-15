// Direct links of the network map (P1-076): a torii-red link from the centre straight to an agent deep in a
// tool while the assistant is in direct contact with it. It is drawn straight, but it is still a route
// through ZenArch (AGENTS.md rule 14): the request passes the event bus, the policy engine and the audit
// log like any other; the line only shows who the assistant talks to. Pure, no DOM.
// The signal is the report's `contacts` (P1-077): a cockpit chat message to one session, recorded on the bus,
// in the audit log and in the journal.
import type { Sitrep } from "./api.ts";
import { isLive } from "./contact.ts";
import type { MapLayout } from "./map.ts";

export interface DirectLink { key: string; label: string; x: number; y: number }

/** Row key to the time (ms) of its latest direct contact; a bad time is skipped. Old servers send no list. */
export function directFrom(s: Partial<Pick<Sitrep, "contacts">>): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of s.contacts ?? []) {
    const t = Date.parse(c.at);
    if (Number.isFinite(t)) out.set(c.target, t);
  }
  return out;
}

/** One link per node the assistant contacted in the last minute; inside a closed hub it ends on the hub. */
export function directLinks(m: MapLayout, direct: ReadonlyMap<string, number>, now: number, open: (hub: string) => boolean): DirectLink[] {
  const hubs = new Map(m.hubs.map((h) => [h.key, h]));
  const out: DirectLink[] = [];
  for (const n of m.nodes) {
    if (!isLive(direct.get(n.key), now)) continue;
    const h = hubs.get(n.hub);
    const end = open(n.hub) || h === undefined ? n : h;
    out.push({ key: n.key, label: n.label, x: end.x, y: end.y });
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
