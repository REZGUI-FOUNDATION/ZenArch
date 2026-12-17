// The inbox view's data (P6-045, design docs/design/P6-041-inbox.md): GET /api/inbox, the channels to filter by,
// the three groups and the read mark. Pure apart from fetch. The titles come masked from the server; the screen
// never shows a body.
import { OFFLINE, whyOf } from "./why.ts";

export type ItemKind = "decision" | "step" | "message" | "webhook" | "capture";
export interface ArrivedItem { id: string; kind: ItemKind; channel: string; title: string; at: string; label: string; todo: boolean; read: boolean }
export interface Arrived { items: ArrivedItem[]; more: number }

const KINDS: readonly string[] = ["decision", "step", "message", "webhook", "capture"];

/** The inbox from a response body, without the broken rows; undefined when it is not an inbox. */
export function parseArrived(v: unknown): Arrived | undefined {
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : undefined;
  if (!o || !Array.isArray(o["items"])) return undefined;
  const items = o["items"].filter((i): i is ArrivedItem => {
    const r = typeof i === "object" && i !== null ? (i as Record<string, unknown>) : {};
    return typeof r["id"] === "string" && typeof r["kind"] === "string" && KINDS.includes(r["kind"]) && typeof r["channel"] === "string" && typeof r["title"] === "string" && typeof r["at"] === "string" && typeof r["todo"] === "boolean" && typeof r["read"] === "boolean";
  });
  return { items, more: typeof o["more"] === "number" ? o["more"] : 0 };
}

/** The channels present, in order of first appearance, each once. */
export const channelsOf = (items: readonly ArrivedItem[]): string[] => [...new Set(items.map((i) => i.channel))];

/** A channel id split into its family and name: `channel:telegram` is the family `channel`, the name `telegram`. */
export function splitChannel(id: string): { family: "decisions" | "steps" | "channel" | "hook" | "capture" | "other"; name: string } {
  if (id === "decisions" || id === "steps") return { family: id, name: "" };
  const i = id.indexOf(":");
  const family = id.slice(0, i);
  return i > 0 && (family === "channel" || family === "hook" || family === "capture") ? { family, name: id.slice(i + 1) } : { family: "other", name: id };
}

/** Everything, or one channel. */
export const filterChannel = (items: readonly ArrivedItem[], channel: string | undefined): ArrivedItem[] => (channel === undefined ? [...items] : items.filter((i) => i.channel === channel));

/** The three groups of the design: to do, unread, read. The order inside each group is the server's. */
export function groupsOf(items: readonly ArrivedItem[]): { todo: ArrivedItem[]; unread: ArrivedItem[]; read: ArrivedItem[] } {
  return { todo: items.filter((i) => i.todo), unread: items.filter((i) => !i.todo && !i.read), read: items.filter((i) => !i.todo && i.read) };
}

export type MarkResult = { ok: true } | { ok: false; why: string };

async function fail(res: Response): Promise<string> {
  // silent: the error body only gives a better reason; the status is shown when it cannot be read
  return whyOf(res.status, await res.json().catch(() => undefined));
}

export async function fetchArrived(doFetch: typeof fetch = fetch): Promise<Arrived | undefined> {
  try {
    const res = await doFetch("/api/inbox", { cache: "no-store", credentials: "same-origin" });
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return res.ok ? parseArrived(await res.json().catch(() => undefined)) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

/** Mark one message, webhook or capture read or unread. A decision or step cannot be marked: the server refuses. */
export async function markArrived(id: string, read: boolean, doFetch: typeof fetch = fetch): Promise<MarkResult> {
  try {
    const res = await doFetch("/api/inbox/read", { method: "POST", cache: "no-store", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, read }) });
    return res.ok ? { ok: true } : { ok: false, why: await fail(res) };
  } catch {
    return { ok: false, why: OFFLINE };
  }
}
