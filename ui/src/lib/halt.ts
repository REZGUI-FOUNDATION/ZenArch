// The emergency stop's data (P2-053): the confirmed POST /api/halt and /api/resume. The state itself comes
// with the live stream (P6-123, lib/control.ts).
// "Stopped" is shown only when the server's own answer says `halted: true`; any failure is a failure.
export type HaltResult = { ok: true; halted: boolean; /** On a paired phone: resuming is done on the PC (P6-018). */ resumeOnPc?: true } | { ok: false; why: string };

/** The halted flag from a response body; undefined when the body is not a stop state. */
export function parseHalt(v: unknown): boolean | undefined {
  const h = typeof v === "object" && v !== null ? (v as Record<string, unknown>)["halted"] : undefined;
  return typeof h === "boolean" ? h : undefined;
}

async function call(path: string, init?: RequestInit, doFetch: typeof fetch = fetch): Promise<HaltResult> {
  try {
    const res = await doFetch(path, { cache: "no-store", credentials: "same-origin", ...init });
    // silent: a body that cannot be read is judged by the HTTP status just after
    const body = (await res.json().catch(() => undefined)) as unknown;
    const halted = res.ok ? parseHalt(body) : undefined;
    if (halted !== undefined) return { ok: true, halted, ...((body as { resumeOnPc?: unknown }).resumeOnPc === true ? { resumeOnPc: true } : {}) };
    const e = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : undefined;
    return { ok: false, why: typeof e === "string" ? e : res.ok ? "unexpected answer" : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, why: (e as Error).message };
  }
}

const post = (path: string, doFetch?: typeof fetch) =>
  call(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: true }) }, doFetch);

export const haltNow = (doFetch?: typeof fetch) => post("/api/halt", doFetch);
export const resumeNow = (doFetch?: typeof fetch) => post("/api/resume", doFetch);
