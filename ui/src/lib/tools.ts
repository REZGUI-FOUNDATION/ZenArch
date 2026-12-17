// The tools found on this computer (P6-145): the rows the server sends (src/core/tool-discovery.ts), checked here, and the
// calls of the + button. Pure apart from the calls. Product names come from the server's data, never from this file (rule 8).

export type ToolState = "ready" | "needs" | "error" | "absent";
export interface ToolRow {
  id: string;
  name: string;
  role: string;
  found: "running" | "installed" | "absent";
  via: string[];
  supported: boolean;
  connected: boolean;
  state: ToolState;
  needs?: string;
  code?: string;
  address?: string;
  url: string;
  hidden: boolean;
  detail?: { companies?: string[]; count?: number };
}
export type Failure = { error: string; code?: string };

const STATES = new Set(["ready", "needs", "error", "absent"]);
const FOUND = new Set(["running", "installed", "absent"]);

export function parseTool(raw: unknown): ToolRow | undefined {
  const r = raw as Record<string, unknown> | null;
  if (r === null || typeof r !== "object") return undefined;
  const { id, name, role, found, via, supported, connected, state, url, hidden } = r;
  if (typeof id !== "string" || typeof name !== "string" || typeof role !== "string" || typeof url !== "string") return undefined;
  if (typeof found !== "string" || !FOUND.has(found) || typeof state !== "string" || !STATES.has(state)) return undefined;
  if (!Array.isArray(via) || typeof supported !== "boolean" || typeof connected !== "boolean") return undefined;
  const row: ToolRow = { id, name, role, found: found as ToolRow["found"], via: via.filter((v): v is string => typeof v === "string"), supported, connected, state: state as ToolState, url, hidden: hidden === true };
  if (typeof r["needs"] === "string") row.needs = r["needs"];
  if (typeof r["code"] === "string") row.code = r["code"];
  if (typeof r["address"] === "string") row.address = r["address"];
  const d = r["detail"] as { companies?: unknown; count?: unknown } | undefined;
  if (d !== undefined && typeof d === "object" && d !== null) {
    row.detail = {
      ...(typeof d.count === "number" ? { count: d.count } : {}),
      ...(Array.isArray(d.companies) ? { companies: d.companies.filter((c): c is string => typeof c === "string") } : {}),
    };
  }
  return row;
}

/** What the person sees and can do for each row. Pure. */
export function shown(rows: readonly ToolRow[], withHidden: boolean): ToolRow[] {
  return rows.filter((r) => r.found !== "absent" && (withHidden || !r.hidden));
}
/** The ones "Connect all" would connect: ready, supported, not connected yet, and not the one that shows its plan first. */
export function connectable(rows: readonly ToolRow[], planFirst: string): ToolRow[] {
  return rows.filter((r) => r.found !== "absent" && r.supported && r.state === "ready" && !r.connected && !r.hidden && r.id !== planFirst);
}

async function post(path: string, body: unknown): Promise<{ ok: true; json: Record<string, unknown> } | ({ ok: false } & Failure)> {
  try {
    const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (r.ok) return { ok: true, json };
    return { ok: false, error: typeof json["error"] === "string" ? json["error"] : String(r.status), ...(typeof json["code"] === "string" ? { code: json["code"] } : {}) };
  } catch {
    return { ok: false, error: "the server did not answer" };
  }
}

export async function searchTools(): Promise<{ rows: ToolRow[] } | Failure> {
  const r = await post("/api/tools/search", {});
  if (!r.ok) return { error: r.error, ...(r.code === undefined ? {} : { code: r.code }) };
  const list = r.json["tools"];
  return { rows: Array.isArray(list) ? list.flatMap((x) => parseTool(x) ?? []) : [] };
}
export async function addTool(by: { address: string } | { folder: string }): Promise<{ row: ToolRow } | Failure> {
  const r = await post("/api/tools/add", by);
  if (!r.ok) return { error: r.error, ...(r.code === undefined ? {} : { code: r.code }) };
  const row = parseTool(r.json["tool"]);
  return row === undefined ? { error: "the answer was not what the page reads" } : { row };
}
export async function connectTool(id: string): Promise<{ row: ToolRow } | Failure> {
  const r = await post("/api/tools/connect", { id });
  if (!r.ok) return { error: r.error, ...(r.code === undefined ? {} : { code: r.code }) };
  const row = parseTool(r.json["tool"]);
  return row === undefined ? { error: "the answer was not what the page reads" } : { row };
}
export async function hideTool(id: string, hidden: boolean): Promise<boolean> {
  return (await post("/api/tools/hide", { id, hidden })).ok;
}
