// The mode switch's data (P2-038): changed by a confirmed POST /api/policy, and told by the live stream (P6-123). The word on screen
// comes only from the server's own answer; a failure is a failure and changes nothing.
export type ModeResult = { ok: true; godmode: boolean } | { ok: false; why: string };

/** The godmode flag from a response body; undefined when the body does not carry a boolean one. */
export function parseGodmode(v: unknown): boolean | undefined {
  const g = typeof v === "object" && v !== null ? (v as Record<string, unknown>)["godmode"] : undefined;
  return typeof g === "boolean" ? g : undefined;
}

async function call(init?: RequestInit, doFetch: typeof fetch = fetch): Promise<ModeResult> {
  try {
    const res = await doFetch("/api/policy", { cache: "no-store", credentials: "same-origin", ...init });
    // silent: a body that cannot be read is judged by the HTTP status just after
    const body = (await res.json().catch(() => undefined)) as unknown;
    const godmode = res.ok ? parseGodmode(body) : undefined;
    if (godmode !== undefined) return { ok: true, godmode };
    const e = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : undefined;
    return { ok: false, why: typeof e === "string" ? e : res.ok ? "unexpected answer" : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}

export const setGodmode = (on: boolean, doFetch?: typeof fetch) =>
  call({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: on ? "godmode-on" : "godmode-off", confirm: true }) }, doFetch);
