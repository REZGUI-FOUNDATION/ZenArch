// The Budgets card in Settings (P4-061): GET /api/budgets lists the rules, POST replaces the list. The server
// checks every rule again and audits the change; this file only reads the answers and builds the next list. No DOM.
export const METRICS = ["tool-calls", "minutes", "limit-5h-percent"] as const;
export type Metric = (typeof METRICS)[number];
export interface Budget { agent?: string; project?: string; metric: Metric; limit: number; action: "warn" | "stop" }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The rules of the server's answer; malformed entries are left out. Pure. */
export function parseBudgets(v: unknown): Budget[] {
  const list = isObj(v) ? v["rules"] : undefined;
  if (!Array.isArray(list)) return [];
  const out: Budget[] = [];
  for (const r of list) {
    if (!isObj(r) || !(METRICS as readonly unknown[]).includes(r["metric"]) || typeof r["limit"] !== "number" || !(r["limit"] > 0)) continue;
    if (r["action"] !== "warn" && r["action"] !== "stop") continue;
    const rule: Budget = { metric: r["metric"] as Metric, limit: r["limit"], action: r["action"] };
    if (typeof r["agent"] === "string") rule.agent = r["agent"];
    if (typeof r["project"] === "string") rule.project = r["project"];
    out.push(rule);
  }
  return out;
}

export type Draft = { scope: "all" | "project" | "agent"; name: string; metric: Metric; limit: string; action: "warn" | "stop" };

/** The rule a form describes, or the key of what is wrong. Pure. */
export function ruleOf(d: Draft): { ok: true; rule: Budget } | { ok: false; why: "name" | "limit" } {
  const limit = Number(d.limit.trim());
  if (d.limit.trim() === "" || !Number.isFinite(limit) || limit <= 0 || (d.metric === "limit-5h-percent" && limit > 100)) return { ok: false, why: "limit" };
  const name = d.name.trim();
  if (d.scope !== "all" && (name === "" || name.length > 200)) return { ok: false, why: "name" };
  const rule: Budget = { metric: d.metric, limit, action: d.action };
  if (d.scope === "project") rule.project = name;
  if (d.scope === "agent") rule.agent = name;
  return { ok: true, rule };
}

export type Saved = { ok: true; rules: Budget[] } | { ok: false; why: string };

export async function fetchBudgets(doFetch: typeof fetch = fetch): Promise<Budget[] | undefined> {
  try {
    const res = await doFetch("/api/budgets", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? parseBudgets(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

/** Replace the list. The server's reason is kept for a refusal; "" means it did not answer. */
export async function saveBudgets(rules: Budget[], doFetch: typeof fetch = fetch): Promise<Saved> {
  let res: Response;
  try {
    res = await doFetch("/api/budgets", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ rules, confirm: true }) });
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
  if (res.ok) return isObj(body) && Array.isArray(body["rules"]) ? { ok: true, rules: parseBudgets(body) } : { ok: false, why: `HTTP ${res.status}` };
  return { ok: false, why: isObj(body) && typeof body["error"] === "string" ? body["error"].slice(0, 200) : `HTTP ${res.status}` };
}
