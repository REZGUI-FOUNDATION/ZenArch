// The jump box (Ctrl+K, #88): one list of places (tabs) and of sessions and agents, filtered by what the
// user types. Pure. Every word typed must appear in the label or the detail, in any case.
import type { TabId } from "./prefs.ts";
import type { Kind, Row } from "./rows.ts";

export interface Target { key: string; label: string; detail?: string; kind?: Kind; href: string }

export function targets(tabs: readonly { id: TabId; label: string }[], rows: readonly Row[]): Target[] {
  const out: Target[] = tabs.map((x) => ({ key: `t:${x.id}`, label: x.label, href: `#${x.id}` }));
  for (const r of rows) {
    const t: Target = { key: r.key, label: r.name, kind: r.kind, href: r.key.startsWith("s:") ? "#sessions" : "#agents" };
    const detail = [r.where, r.id].filter((x) => x !== undefined).join(" · ");
    if (detail !== "") t.detail = detail;
    out.push(t);
  }
  return out;
}

export function filter(list: readonly Target[], query: string, max = 12): Target[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w !== "");
  const hits = list.filter((x) => {
    const text = `${x.label} ${x.detail ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  return hits.slice(0, max);
}
