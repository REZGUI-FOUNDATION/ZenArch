// The "may lead" mark of a session (P6-124): POST /api/agents/lead sets it or takes it back. The server takes it only
// from the human, on the PC, and writes it to the audit log.
export const LEAD = "/api/agents/lead";

/** The register id of an interactive session, as the server builds it. */
export const sessionId = (session: string): string => `session:${session}`;

/** The answer of the server about this one mark; `why` is its sentence, or "" when it did not answer. Never throws. */
export async function markLead(id: string, may: boolean, doFetch: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; why: string }> {
  try {
    const res = await doFetch(LEAD, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, may }) });
    const got = (await res.json().catch(() => ({}))) as { mayLead?: unknown; error?: unknown } | null;
    if (!res.ok) return { ok: false, why: typeof got?.error === "string" ? got.error.slice(0, 300) : `HTTP ${res.status}` };
    return got?.mayLead === may ? { ok: true } : { ok: false, why: "" };
  } catch {
    return { ok: false, why: "" };
  }
}

let wanted = false;
/** The link on the Health page: Sessions opens with one line that says where the button is. */
export const wantLead = (): void => void (wanted = true);
export const takeLeadWanted = (): boolean => [wanted, (wanted = false)][0]!;
