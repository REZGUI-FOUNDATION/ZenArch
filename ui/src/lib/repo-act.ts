// The human's acts on a shared agents repo (P5-069), sent to POST /api/agents-repo/act (P5-068). The text the board
// types goes only to the server, which hands it to `gh`. Pure but for `repoAct`. Reused by the lists of P5-067.
import type { Key } from "./i18n.ts";

export type Act =
  | { verb: "comment"; number: number; body: string }
  | { verb: "create"; title: string; body: string }
  | { verb: "assign"; number: number; login: string }
  | { verb: "label"; number: number; label: string; remove?: boolean };

/** A GitHub login: letters, digits and single hyphens, 1 to 39 characters, not starting or ending with a hyphen. */
export const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

export function actBody(repo: string, act: Act): Record<string, unknown> {
  const out: Record<string, unknown> = { repo, ...act };
  for (const k of ["body", "title", "login", "label"]) if (typeof out[k] === "string") out[k] = (out[k] as string).trim();
  if (out["body"] === "" && act.verb === "create") delete out["body"];
  return out;
}

// 422: refused by ZenArch. 502: `gh` failed.
export function actErrorKey(status: number): Key {
  return status === 422 ? "act.refused" : status === 502 ? "act.failed" : "act.error";
}

export type ActResult = { ok: true; number?: number; url?: string } | { ok: false; status: number };

// A network failure gives status 0; a created Issue gives its number and link.
export async function repoAct(repo: string, act: Act, doFetch: typeof fetch = fetch): Promise<ActResult> {
  try {
    const res = await doFetch("/api/agents-repo/act", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(actBody(repo, act)) });
    if (!res.ok) return { ok: false, status: res.status };
    const r = ((await res.json()) as { result?: { number?: unknown; url?: unknown } }).result ?? {};
    const link = typeof r.url === "string" && r.url.toLowerCase().startsWith(`https://github.com/${repo}/issues/`.toLowerCase()) ? r.url : undefined;
    return { ok: true, ...(typeof r.number === "number" ? { number: r.number } : {}), ...(link === undefined ? {} : { url: link }) };
  } catch {
    // silent: the answer did not come; the form shows "could not reach ZenArch" and keeps the text
    return { ok: false, status: 0 };
  }
}
