// Chat attachments in the browser (#142): which files may be attached, the chip state, and the upload call.
// The type list and the limits are a copy of src/core/uploads.ts (test/ui-attachments.test.ts compares them).
// No DOM here: the callers pass in fetch and file objects.

export const MAX_UPLOAD = 10 * 1024 * 1024;
export const MAX_FILES = 5;
/** Images up to this size get a small preview in the chip. */
export const PREVIEW_MAX = 2 * 1024 * 1024;

export type FileKind = "image" | "text" | "file";

export const IMAGE_EXTS: readonly string[] = ["png", "jpg", "jpeg", "gif", "webp"];
export const TEXT_EXTS: readonly string[] = "txt md markdown json csv tsv log yaml yml xml html css js mjs cjs ts tsx jsx py rs go java c h cpp hpp cs rb php sh ps1 sql toml ini cfg".split(" ");
export const PDF_EXT = "pdf";

/** The value for the `accept` attribute of the file input. */
export const ACCEPT = [...IMAGE_EXTS, ...TEXT_EXTS, PDF_EXT].map((e) => `.${e}`).join(",");

export function extOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot < 0 ? "" : base.slice(dot + 1).toLowerCase();
}

export function kindOf(name: string): FileKind | undefined {
  const e = extOf(name);
  if (IMAGE_EXTS.includes(e)) return "image";
  if (TEXT_EXTS.includes(e)) return "text";
  return e === PDF_EXT ? "file" : undefined;
}

export type Reason = "badType" | "tooBig" | "zero" | "tooMany";

export function checkFile(f: { name: string; size: number }): { ok: true; kind: FileKind } | { ok: false; reason: Reason } {
  const kind = kindOf(f.name);
  if (kind === undefined) return { ok: false, reason: "badType" };
  if (f.size === 0) return { ok: false, reason: "zero" };
  if (f.size > MAX_UPLOAD) return { ok: false, reason: "tooBig" };
  return { ok: true, kind };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** What the browser may see of a stored upload, and of a file sent with a message. */
export interface UploadInfo { id: string; name: string; size: number; kind: FileKind }

export function isUploadInfo(v: unknown): v is UploadInfo {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return typeof o["id"] === "string" && typeof o["name"] === "string" && typeof o["size"] === "number" && (o["kind"] === "image" || o["kind"] === "text" || o["kind"] === "file");
}

export type UploadResult = { ok: true; upload: UploadInfo } | { ok: false; why?: string };

function bodyError(text: string): string | undefined {
  try {
    const e = (JSON.parse(text) as Record<string, unknown> | null)?.["error"];
    return typeof e === "string" && e !== "" ? e.slice(0, 200) : undefined;
  } catch {
    return undefined;
  }
}

/** POST the raw file. A network failure gives no `why`; a refusal gives the server's sentence. */
export async function uploadFile(session: string, file: Blob & { name: string }, doFetch: typeof fetch = fetch): Promise<UploadResult> {
  let res: Response;
  try {
    res = await doFetch(`/api/chat/upload?session=${encodeURIComponent(session)}&name=${encodeURIComponent(file.name)}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/octet-stream" },
      body: file,
    });
  } catch {
    return { ok: false };
  }
  const body = await res.text().catch(() => "");
  if (res.status === 201) {
    try {
      const u = (JSON.parse(body) as Record<string, unknown> | null)?.["upload"];
      if (isUploadInfo(u)) return { ok: true, upload: { id: u.id, name: u.name, size: u.size, kind: u.kind } };
    } catch { /* falls through */ }
    return { ok: false, why: "unexpected answer" };
  }
  return { ok: false, why: bodyError(body) ?? `HTTP ${res.status}` };
}

/** POST /api/chat/uploads/clear: delete every chat upload. Gives the number of files removed. */
export async function clearUploads(doFetch: typeof fetch = fetch): Promise<{ ok: true; removed: number } | { ok: false; why?: string }> {
  let res: Response;
  try {
    res = await doFetch("/api/chat/uploads/clear", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" });
  } catch {
    return { ok: false };
  }
  const body = await res.text().catch(() => "");
  if (!res.ok) return { ok: false, why: bodyError(body) ?? `HTTP ${res.status}` };
  try {
    const n = (JSON.parse(body) as Record<string, unknown> | null)?.["removed"];
    if (typeof n === "number") return { ok: true, removed: n };
  } catch { /* falls through */ }
  return { ok: false, why: "unexpected answer" };
}

/** One attached file as the composer shows it. */
export interface Chip {
  key: string;
  name: string;
  size: number;
  kind: FileKind | undefined;
  state: "uploading" | "done" | "error";
  /** The upload id once stored. */
  id?: string;
  /** A data: URL of a small image. */
  preview?: string;
  err?: Reason | "failed" | "offline";
  /** The server's sentence for "failed". */
  why?: string;
}

/** Upload ids of the chips that are stored. */
export const readyIds = (chips: readonly Chip[]): string[] => chips.flatMap((c) => (c.state === "done" && c.id !== undefined ? [c.id] : []));

/** How many more files can be added: chips that are not in error count against the limit. */
export const room = (chips: readonly Chip[]): number => Math.max(0, MAX_FILES - chips.filter((c) => c.state !== "error").length);

/**
 * A reason to hold the message back on the local model: "noImages" blocks sending, "pdfLocal" is only a
 * note (the server refuses it with its own sentence). Only chips that count (not in error) are looked at.
 */
export function localNote(chips: readonly Chip[], local: boolean, images: boolean): "noImages" | "pdfLocal" | undefined {
  if (!local) return undefined;
  const live = chips.filter((c) => c.state !== "error");
  if (!images && live.some((c) => c.kind === "image")) return "noImages";
  return live.some((c) => c.kind === "file") ? "pdfLocal" : undefined;
}
