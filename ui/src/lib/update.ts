// Updates (#111): the shape of GET /api/update, the two writes, and when the banner shows. No DOM here.
// The server only checks the registry in notify or auto mode, at most once a day; the UI never contacts it.

export type UpdateMode = "off" | "notify" | "auto";
export const UPDATE_MODES: readonly UpdateMode[] = ["off", "notify", "auto"];
export const DISMISS_KEY = "zenarch.update.dismissed.v1";
/** After "Update now" succeeds the server restarts; reload the page after this long. */
export const RELOAD_MS = 5000;

export interface UpdateInfo {
  current: string;
  latest: string | null;
  mode: UpdateMode;
  lastCheck: string | null;
  updateAvailable: boolean;
}

export function parseUpdate(text: string): UpdateInfo | undefined {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    // silent: text that is not the JSON we asked for is no answer: the caller treats it as undefined
    return undefined;
  }
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const mode = UPDATE_MODES.find((m) => m === o["mode"]);
  const str = (x: unknown): string | null | undefined => (x === null || typeof x === "string" ? x : undefined);
  const latest = str(o["latest"]);
  const lastCheck = str(o["lastCheck"]);
  if (typeof o["current"] !== "string" || mode === undefined || latest === undefined || lastCheck === undefined || typeof o["updateAvailable"] !== "boolean") return undefined;
  return { current: o["current"], latest, mode, lastCheck, updateAvailable: o["updateAvailable"] };
}

/** The banner shows in notify mode when a newer version exists and the user has not dismissed that version. */
export function showBanner(info: UpdateInfo | undefined, dismissed: string | null): boolean {
  return info !== undefined && info.mode === "notify" && info.updateAvailable && info.latest !== null && info.latest !== dismissed;
}

export type WriteResult = { ok: true } | { ok: false; why?: string };

async function post(path: string, body: unknown, doFetch: typeof fetch): Promise<WriteResult> {
  let res: Response;
  try {
    res = await doFetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return { ok: false };
  }
  if (res.ok) return { ok: true };
  const text = await res.text().catch(() => "");
  let why: string | undefined;
  try {
    const e = (JSON.parse(text) as { error?: unknown }).error;
    if (typeof e === "string") why = e.slice(0, 200);
  } catch {
    why = text.trim().slice(0, 200) || undefined;
  }
  return why === undefined ? { ok: false } : { ok: false, why };
}

export const postMode = (mode: UpdateMode, doFetch: typeof fetch = fetch): Promise<WriteResult> => post("/api/update/mode", { mode }, doFetch);
export const postInstall = (doFetch: typeof fetch = fetch): Promise<WriteResult> => post("/api/update/install", {}, doFetch);
