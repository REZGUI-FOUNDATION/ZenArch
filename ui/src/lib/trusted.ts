// Trusted folders in Settings (P4-063): GET and POST /api/autonomy/trusted. The server keeps the list, checks each
// folder, takes a change only from the human and audits it. Parsing is pure.
import type { Key } from "./i18n.ts";

/** `works`: agent sessions use this entry; a plain name or an unsafe folder written by hand is shown but not used. */
export interface TrustedEntry { entry: string; works: boolean }
/** `hook`: the decision hook that applies the list is installed (true), not installed (false), or not known (null). */
export interface TrustedView { trusted: TrustedEntry[]; known: string[]; hook: boolean | null }
export type TrustedResult = { ok: true; view: TrustedView } | { ok: false; why?: string };

export const TRUSTED_API = "/api/autonomy/trusted";
const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

export function parseTrusted(v: unknown): TrustedView | undefined {
  const { trusted, known, hook } = rec(v);
  if (!Array.isArray(trusted) || !Array.isArray(known)) return undefined;
  return {
    trusted: trusted.flatMap((e) => { const { entry, works } = rec(e); return typeof entry === "string" && typeof works === "boolean" ? [{ entry, works }] : []; }),
    known: known.filter((f): f is string => typeof f === "string"),
    hook: typeof hook === "boolean" ? hook : null,
  };
}

// The server's fixed refusals (src/sensors/trusted-folders.mjs, src/server/trusted-route.ts), in the UI language.
const REASONS: Record<string, Key> = {
  "give the full path of one folder (a name or a network path is not enough)": "trusted.why.path",
  "a whole drive cannot be trusted": "trusted.why.drive",
  "the home folder, or a folder that holds it, cannot be trusted": "trusted.why.home",
  "the folders of ZenArch and of the agent tool's settings cannot be trusted": "trusted.why.own",
  "there is no such folder on this computer": "trusted.why.missing",
  "this folder is already in the list": "trusted.why.already",
};

/** A refusal in words: a known sentence translated, anything else as the server sent it. */
export function trustedWhy(why: string | undefined, t: (key: Key) => string): string {
  if (why === undefined) return t("trusted.offline");
  const key = REASONS[why];
  return key === undefined ? why : t(key);
}

async function call(body: unknown, doFetch: typeof fetch): Promise<TrustedResult> {
  let res: Response;
  try {
    res = await doFetch(TRUSTED_API, body === undefined
      ? { credentials: "same-origin", cache: "no-store" }
      : { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return { ok: false };
  }
  // silent: a body that cannot be read is judged by the HTTP status just after
  const json: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const e = rec(json)["error"];
    return { ok: false, why: typeof e === "string" && e !== "" ? e.slice(0, 200) : `HTTP ${res.status}` };
  }
  const view = parseTrusted(json);
  return view === undefined ? { ok: false } : { ok: true, view };
}

export const fetchTrusted = (doFetch: typeof fetch = fetch) => call(undefined, doFetch);
/** Only after the human confirmed on the screen. */
export const addTrusted = (folder: string, doFetch: typeof fetch = fetch) => call({ op: "add", folder, confirm: true }, doFetch);
export const removeTrusted = (folder: string, doFetch: typeof fetch = fetch) => call({ op: "remove", folder, confirm: true }, doFetch);
