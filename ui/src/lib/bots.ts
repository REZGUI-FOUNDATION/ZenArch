// The bots registry in the Agents tab (P6-063): GET /api/bots lists the bot profiles, POST /api/bots/remove
// removes one. The server takes changes only from the human and audits each one (design P6-060).
import { readOffered } from "./offered.ts";

export interface Bot { id: string; name: string; channel: string; owner: string; capabilities: string[]; autonomy: "ask" | "rules"; ceiling: "L0" | "L1" | "L2" }

const text = (v: unknown): v is string => typeof v === "string";

/** The bots in the server's answer; malformed entries are left out. Pure. */
export function parseBots(v: unknown): Bot[] {
  const list = typeof v === "object" && v !== null ? (v as { bots?: unknown }).bots : undefined;
  if (!Array.isArray(list)) return [];
  const out: Bot[] = [];
  for (const b of list as Record<string, unknown>[]) {
    if (typeof b !== "object" || b === null) continue;
    const { id, name, channel, owner, capabilities, autonomy, ceiling } = b;
    if (!text(id) || !text(name) || !text(channel) || !text(owner) || !Array.isArray(capabilities) || !capabilities.every(text)) continue;
    if ((autonomy !== "ask" && autonomy !== "rules") || (ceiling !== "L0" && ceiling !== "L1" && ceiling !== "L2")) continue;
    out.push({ id, name, channel, owner, capabilities, autonomy, ceiling });
  }
  return out;
}

/** The server's reason in an error body, or undefined. */
export function errorOf(body: string): string | undefined {
  try {
    const e = (JSON.parse(body) as Record<string, unknown> | null)?.["error"];
    return typeof e === "string" && e !== "" ? e.slice(0, 200) : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchBots(doFetch: typeof fetch = fetch): Promise<Bot[] | undefined> {
  try {
    const res = await readOffered("/api/bots", doFetch);
    return res.ok ? parseBots(await res.json()) : undefined;
  } catch {
    return undefined;
  }
}

export async function removeBot(id: string, doFetch: typeof fetch = fetch): Promise<{ ok: true; bots: Bot[] } | { ok: false; why?: string }> {
  let res: Response;
  try {
    res = await doFetch("/api/bots/remove", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
  } catch {
    return { ok: false };
  }
  const body = await res.text().catch(() => "");
  if (!res.ok) return { ok: false, why: errorOf(body) ?? `HTTP ${res.status}` };
  try {
    return { ok: true, bots: parseBots(JSON.parse(body)) };
  } catch {
    return { ok: false };
  }
}
