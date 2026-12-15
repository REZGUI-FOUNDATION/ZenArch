// The lead cap row in Settings (P3-068): GET /api/agents/limits reads it, a POST changes it. The server
// takes the change only from the human and writes it to the audit log; the cap is a limit, never a permission.
export interface LeadSlots { cap: number; running: number; free: number; max: number }

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** The server's answer, or undefined when it is not one. Pure. */
export function parseSlots(v: unknown): LeadSlots | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const { cap, running, free, max } = o;
  return whole(cap) && whole(running) && whole(free) && whole(max) ? { cap, running, free, max } : undefined;
}

function errorOf(text: string): string | undefined {
  try {
    const e = (JSON.parse(text) as Record<string, unknown> | null)?.["error"];
    return typeof e === "string" && e !== "" ? e.slice(0, 200) : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchSlots(doFetch: typeof fetch = fetch): Promise<LeadSlots | undefined> {
  try {
    const res = await doFetch("/api/agents/limits", { credentials: "same-origin" });
    return res.ok ? parseSlots(await res.json()) : undefined;
  } catch {
    return undefined;
  }
}

export async function saveCap(leads: number, doFetch: typeof fetch = fetch): Promise<{ ok: true; slots: LeadSlots } | { ok: false; why?: string }> {
  let res: Response;
  try {
    res = await doFetch("/api/agents/limits", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ leads }) });
  } catch {
    return { ok: false };
  }
  const text = await res.text().catch(() => "");
  if (!res.ok) return { ok: false, why: errorOf(text) ?? `HTTP ${res.status}` };
  let slots: LeadSlots | undefined;
  try { slots = parseSlots(JSON.parse(text)); } catch { /* falls through */ }
  return slots === undefined ? { ok: false } : { ok: true, slots };
}
