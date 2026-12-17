// The policy screen's data (P2-115): GET /api/policy and its confirmed changes. Pure apart
// from fetch; the server checks the token, the origin and the human source.

export interface WatchRule { rule: string; counted: number; denied: number }
export interface PolicyView {
  watch: { state: "watching" | "on"; since?: string; daysLeft: number; ready: boolean; rules: WatchRule[] };
}
export type PolicyResult = { ok: true; view: PolicyView } | { ok: false; why: string };

/** A policy view from a response body; undefined when it is not one. */
export function parsePolicyView(v: unknown): PolicyView | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const w = (v as Record<string, unknown>)["watch"] as Record<string, unknown> | undefined;
  if (!w || (w["state"] !== "watching" && w["state"] !== "on") || !Array.isArray(w["rules"])) return undefined;
  return v as PolicyView;
}

async function call(init?: RequestInit, doFetch: typeof fetch = fetch): Promise<PolicyResult> {
  try {
    const res = await doFetch("/api/policy", { cache: "no-store", credentials: "same-origin", ...init });
    // silent: a body that cannot be read is judged by the HTTP status just after
    const body = (await res.json().catch(() => undefined)) as unknown;
    const view = res.ok ? parsePolicyView(body) : undefined;
    if (view) return { ok: true, view };
    const e = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : undefined;
    return { ok: false, why: typeof e === "string" ? e : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}

export const getPolicy = (doFetch?: typeof fetch) => call(undefined, doFetch);

/** One confirmed change, for example `{ op: "turn-on" }`. */
export const changePolicy = (change: Record<string, unknown>, doFetch?: typeof fetch) =>
  call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...change, confirm: true }) }, doFetch);
