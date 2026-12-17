// The guardian row in Settings (P6-093): GET /api/guardian says whether ZenArch starts itself again after a crash,
// a POST with a confirm changes it. Only the human changes it; the server writes the change to the audit log.
export interface GuardianInfo {
  /** The setting. */
  on: boolean;
  /** A guardian watches the server that answers now. */
  guarded: boolean;
  /** False: started without plugins from the safe page (P6-094). */
  plugins: boolean;
  /** Why this server was started again; null after a normal start. */
  last: { at: string; cause: string } | null;
}

/** The server's answer, or undefined when it is not one. Pure. */
export function parseGuardian(v: unknown): GuardianInfo | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const { on, guarded, plugins, last } = v as Record<string, unknown>;
  if (typeof on !== "boolean" || typeof guarded !== "boolean") return undefined;
  const l = (typeof last === "object" ? last : null) as Record<string, unknown> | null;
  return { on, guarded, plugins: plugins !== false, last: typeof l?.["at"] === "string" && typeof l["cause"] === "string" ? { at: l["at"], cause: l["cause"] } : null };
}

export async function fetchGuardian(doFetch: typeof fetch = fetch): Promise<GuardianInfo | undefined> {
  try {
    const res = await doFetch("/api/guardian", { credentials: "same-origin" });
    return res.ok ? parseGuardian(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

/** The new state, or the server's reason ("" when it did not answer). */
export async function saveGuardian(on: boolean, doFetch: typeof fetch = fetch): Promise<GuardianInfo | { why: string }> {
  try {
    const res = await doFetch("/api/guardian", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ on, confirm: true }) });
    const body = (await res.json()) as unknown;
    const info = res.ok ? parseGuardian(body) : undefined;
    if (info !== undefined) return info;
    const error = (body as { error?: unknown } | null)?.error;
    return { why: typeof error === "string" ? error.slice(0, 200) : `HTTP ${res.status}` };
  } catch {
    return { why: "" };
  }
}
