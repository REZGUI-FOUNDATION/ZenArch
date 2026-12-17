// The "Connect Claude Code" card (P1-104): GET /api/connect-claude shows the plan, POST writes it, POST .../undo puts
// the backup back (P1-102, P1-103, P1-105). The card says "connected" only when the server said so. No DOM here.
export type Undo = { available: true; mode: "restore" | "remove"; id: string } | { available: false; reason: string };
export type Plan =
  | { state: "connected"; undo: Undo }
  | { state: "plan"; file: string; changes: string[]; planId: string; undo: Undo }
  | { state: "unreadable"; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const HEX = /^[0-9a-f]{64}$/;

function undoOf(v: unknown): Undo {
  if (isObj(v) && v["available"] === true && (v["mode"] === "restore" || v["mode"] === "remove") && typeof v["id"] === "string" && HEX.test(v["id"])) return { available: true, mode: v["mode"], id: v["id"] };
  return { available: false, reason: isObj(v) && typeof v["reason"] === "string" ? v["reason"].slice(0, 200) : "" };
}

/** The server's plan, or undefined when it does not have the expected shape (the card then says it could not read it). Pure. */
export function parsePlan(v: unknown): Plan | undefined {
  if (!isObj(v)) return undefined;
  if (v["state"] === "connected") return { state: "connected", undo: undoOf(v["undo"]) };
  if (v["state"] === "unreadable" && typeof v["reason"] === "string") return { state: "unreadable", reason: v["reason"].slice(0, 300) };
  if (v["state"] === "plan" && typeof v["file"] === "string" && typeof v["planId"] === "string" && HEX.test(v["planId"]) && Array.isArray(v["changes"]) && v["changes"].every((c) => typeof c === "string"))
    return { state: "plan", file: v["file"], changes: v["changes"] as string[], planId: v["planId"], undo: undoOf(v["undo"]) };
  return undefined;
}

export interface Group { key: "moved" | "observer" | "lock" | "decide" | "status" | "reply" | "other"; n: number }

/** The changes in a few plain lines: how many of each kind. `other` is what the card has no words for. Pure. */
export function groupChanges(changes: string[]): Group[] {
  const count = { moved: 0, observer: 0, lock: 0, decide: 0, status: 0, reply: 0, other: 0 };
  for (const c of changes) {
    if (/^update .* hook path$/.test(c)) count.moved++;
    else if (/observer hook$/.test(c)) count.observer++;
    else if (/lock hook$/.test(c)) count.lock++;
    else if (/decision hook$/.test(c)) count.decide++;
    else if (/status line/.test(c)) count.status++;
    else if (/reply tool/.test(c)) count.reply++;
    else count.other++;
  }
  return (Object.keys(count) as Group["key"][]).filter((k) => count[k] > 0).map((key) => ({ key, n: count[key] }));
}

export async function fetchPlan(doFetch: typeof fetch = fetch): Promise<Plan | undefined> {
  try {
    const res = await doFetch("/api/connect-claude", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? parsePlan(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

export type Done =
  | { ok: true; backup?: string }
  | { ok: false; why: string; plan?: Plan };

/** POST the id the human saw. A 409 carries the new plan; any other failure carries the server's reason. */
export async function postConnect(path: "/api/connect-claude" | "/api/connect-claude/undo", plan: string, doFetch: typeof fetch = fetch): Promise<Done> {
  let res: Response;
  try {
    res = await doFetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan }) });
  } catch {
    return { ok: false, why: "" };
  }
  let body: unknown;
  try {
    body = JSON.parse(await res.text());
  } catch {
    // silent: the error body only gives a better reason; the status is shown when it cannot be read
    body = undefined;
  }
  const o = isObj(body) ? body : {};
  if (res.ok && (o["written"] === true || o["undone"] === true)) return { ok: true, ...(typeof o["backup"] === "string" ? { backup: o["backup"] } : {}) };
  const newPlan = res.status === 409 && isObj(o["plan"]) ? parsePlan(o["plan"]) : undefined;
  const reason = isObj(o["undo"]) && typeof o["undo"]["reason"] === "string" && o["undo"]["reason"] !== "" ? o["undo"]["reason"].slice(0, 200) : undefined;
  return { ok: false, why: reason ?? (typeof o["error"] === "string" ? o["error"].slice(0, 200) : `HTTP ${res.status}`), ...(newPlan === undefined ? {} : { plan: newPlan }) };
}
