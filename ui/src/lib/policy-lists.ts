// The two lists of the policy in Settings (P2-114): the personal deny list (GET/POST /api/policy/deny) and
// the remembered "always allow" approvals (GET/POST /api/policy/approvals). The server takes a removal only
// from the human and writes it to the audit log. Parsing is pure and drops what is not well formed.
export interface DenyItem { tool?: string; text: string }
export interface ApprovalItem { id: string; project: string; tool: string; command: string; ts: string }
export type Result<V> = { ok: true; value: V } | { ok: false; why?: string };

const str = (v: unknown): v is string => typeof v === "string" && v !== "";
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

export function parseDeny(v: unknown): DenyItem[] | undefined {
  const list = rec(v)["entries"];
  if (!Array.isArray(list)) return undefined;
  return list.flatMap((e) => {
    const o = rec(e);
    if (!str(o["text"])) return [];
    return [str(o["tool"]) ? { tool: o["tool"], text: o["text"] } : { text: o["text"] }];
  });
}

export function parseApprovals(v: unknown): ApprovalItem[] | undefined {
  const list = rec(v)["approvals"];
  if (!Array.isArray(list)) return undefined;
  return list.flatMap((e) => {
    const { id, project, tool, command, ts } = rec(e);
    return str(id) && str(project) && str(tool) && str(command) && str(ts) ? [{ id, project, tool, command, ts }] : [];
  });
}

async function call<V>(path: string, parse: (v: unknown) => V | undefined, body: unknown, doFetch: typeof fetch): Promise<Result<V>> {
  let res: Response;
  try {
    res = await doFetch(path, body === undefined
      ? { credentials: "same-origin" }
      : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return { ok: false };
  }
  let json: unknown;
  try { json = await res.json(); } catch {
    // silent: not JSON: the status below gives the reason
  }
  if (!res.ok) {
    const e = rec(json)["error"];
    return { ok: false, why: str(e) ? e.slice(0, 200) : `HTTP ${res.status}` };
  }
  const value = parse(json);
  return value === undefined ? { ok: false } : { ok: true, value };
}

export const DENY_API = "/api/policy/deny";
export const APPROVALS_API = "/api/policy/approvals";

export const fetchDeny = (doFetch: typeof fetch = fetch) => call(DENY_API, parseDeny, undefined, doFetch);
export const fetchApprovals = (doFetch: typeof fetch = fetch) => call(APPROVALS_API, parseApprovals, undefined, doFetch);
/** Remove deny entry `index`; the server checks that its text is still `text`, so a stale screen removes nothing. */
export const removeDenyItem = (index: number, text: string, doFetch: typeof fetch = fetch) => call(DENY_API, parseDeny, { op: "remove", index, text }, doFetch);
export const addDenyItem = (text: string, doFetch: typeof fetch = fetch) => call(DENY_API, parseDeny, { op: "add", entry: { text } }, doFetch);
export const removeApprovalItem = (id: string, doFetch: typeof fetch = fetch) => call(APPROVALS_API, parseApprovals, { op: "remove", id }, doFetch);
