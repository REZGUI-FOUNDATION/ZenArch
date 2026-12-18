// The names of the agents repos the human set (P5-060): GET /api/agents-repo gives `names`, POST /api/agents-repo/repos
// saves the whole list. Names only: the UI never sends or keeps repo content here.
export const REPO_NAME = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
export const MAX_REPOS = 10;

export async function readNames(doFetch: typeof fetch = fetch): Promise<string[] | undefined> {
  try {
    const res = await doFetch("/api/agents-repo", { credentials: "same-origin", cache: "no-store" });
    const body: unknown = res.ok ? await res.json() : undefined;
    const names = (body as { names?: unknown } | undefined)?.names;
    return Array.isArray(names) ? names.filter((n): n is string => typeof n === "string") : undefined;
  } catch {
    // silent: a read: no answer means the card shows nothing to change
    return undefined;
  }
}

export async function saveNames(repos: string[], doFetch: typeof fetch = fetch): Promise<{ ok: true; names: string[] } | { ok: false; why?: string }> {
  try {
    const res = await doFetch("/api/agents-repo/repos", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ repos }) });
    if (!res.ok) return { ok: false, why: `HTTP ${res.status}` };
    const names = ((await res.json()) as { names?: unknown }).names;
    return Array.isArray(names) ? { ok: true, names: names.filter((n): n is string => typeof n === "string") } : { ok: false };
  } catch {
    // silent: the card says the server did not answer
    return { ok: false };
  }
}

/** The Telegram alerts switch (P5-075): the state and counts only, never a chat id. */
export type AlertsState = "off" | "no-chat" | "waiting" | "ready";
export interface Alerts { on: boolean; state: AlertsState }
const STATES: readonly string[] = ["off", "no-chat", "waiting", "ready"];

export function toAlerts(value: unknown): Alerts | undefined {
  const a = value as { on?: unknown; state?: unknown } | null | undefined;
  return typeof a?.on === "boolean" && typeof a.state === "string" && STATES.includes(a.state) ? { on: a.on, state: a.state as AlertsState } : undefined;
}

export async function readAlerts(doFetch: typeof fetch = fetch): Promise<Alerts | undefined> {
  try {
    const res = await doFetch("/api/agents-repo", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? toAlerts(((await res.json()) as { alerts?: unknown }).alerts) : undefined;
  } catch {
    // silent: a read: no answer means the switch is not shown
    return undefined;
  }
}

export async function saveAlerts(on: boolean, doFetch: typeof fetch = fetch): Promise<Alerts | undefined> {
  try {
    const res = await doFetch("/api/agents-repo/alerts", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ on }) });
    return res.ok ? toAlerts(((await res.json()) as { alerts?: unknown }).alerts) : undefined;
  } catch {
    // silent: the card says the server did not answer
    return undefined;
  }
}
