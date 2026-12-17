// Keeping something from the phone (P6-066, design docs/design/P6-061-capture.md): a photo, an image, a voice file or
// a link goes to POST /api/captures; then the human picks its project (POST /api/captures/sort). Pure apart from
// fetch. The limits and file types are the server's; they are checked here only to say no before a long upload.
import { OFFLINE, whyOf } from "./why.ts";

export type FileCapture = "photo" | "screenshot" | "voice";
export const CAPTURE_ACCEPT: Record<FileCapture, string> = { photo: "image/*", screenshot: "image/png,image/jpeg,image/webp,image/heic,image/heif", voice: ".m4a,.mp3,.ogg,.opus,.wav,audio/*" };
export const MAX_MIB: Record<FileCapture, number> = { photo: 10, screenshot: 10, voice: 20 };

export type CaptureKind = FileCapture | "link";
export interface CaptureRow { id: string; kind: CaptureKind; at: string; project?: string; suggested?: string; name?: string; mime?: string; url?: string; note?: string; secret: boolean }

export type Kept = { ok: true; id: string } | { ok: false; why: string };
/** A project to put the capture in: what is sent, and the folder name shown. */
export interface ProjectChoice { value: string; label: string }

const record = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
export const folderName = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

async function call(path: string, init: RequestInit, doFetch: typeof fetch): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; why: string }> {
  try {
    const res = await doFetch(path, { cache: "no-store", credentials: "same-origin", ...init });
    // silent: a body that cannot be read is judged by the HTTP status just after
    const body = record(await res.json().catch(() => undefined));
    return res.ok ? { ok: true, body } : { ok: false, why: whyOf(res.status, body) };
  } catch {
    return { ok: false, why: OFFLINE };
  }
}

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function keep(path: string, init: RequestInit, doFetch: typeof fetch): Promise<Kept> {
  const r = await call(path, init, doFetch);
  if (!r.ok) return r;
  const id = record(r.body["capture"])["id"];
  return typeof id === "string" ? { ok: true, id } : { ok: false, why: "HTTP 200" };
}

/** Keep one file. The kind and the name go in the address, as the server asks; the bytes are the body. */
export const keepFile = (kind: FileCapture, file: Blob & { name: string }, doFetch: typeof fetch = fetch): Promise<Kept> =>
  keep(`/api/captures?kind=${kind}&name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: file }, doFetch);

/** Keep a link and an optional note, both in the body. ZenArch never opens the link. */
export const keepLink = (url: string, note: string, doFetch: typeof fetch = fetch): Promise<Kept> =>
  keep("/api/captures", json({ url: url.trim(), ...(note.trim() === "" ? {} : { note: note.trim() }) }), doFetch);

/** The project the server suggests for this capture, or undefined. */
export async function suggestionFor(id: string, doFetch: typeof fetch = fetch): Promise<string | undefined> {
  const r = await call("/api/captures", {}, doFetch);
  const list = r.ok && Array.isArray(r.body["captures"]) ? r.body["captures"] : [];
  const project = record(record(list.find((c) => record(c)["id"] === id))["suggestion"])["project"];
  return typeof project === "string" ? project : undefined;
}

const KINDS: readonly unknown[] = ["photo", "screenshot", "voice", "link"];
const PICTURES: readonly unknown[] = ["image/png", "image/jpeg", "image/webp"];
export const PAGE = 20;

/** The captures in the server's answer, newest first, without broken rows. Pure. */
export function parseCaptures(v: unknown): CaptureRow[] {
  const list = record(v)["captures"];
  if (!Array.isArray(list)) return [];
  const rows: CaptureRow[] = [];
  for (const raw of list) {
    const o = record(raw);
    if (typeof o["id"] !== "string" || !/^[0-9a-f-]{36}$/.test(o["id"]) || !KINDS.includes(o["kind"]) || typeof o["at"] !== "string") continue;
    const text = (k: string): object => (typeof o[k] === "string" ? { [k]: o[k] } : {});
    const s = record(o["suggestion"])["project"];
    rows.push({ id: o["id"], kind: o["kind"] as CaptureKind, at: o["at"], ...text("project"), ...text("name"), ...text("mime"), ...text("url"), ...text("note"), ...(typeof s === "string" ? { suggested: s } : {}), secret: record(o["label"])["level"] === "S3" });
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}

export async function fetchCaptures(doFetch: typeof fetch = fetch): Promise<{ ok: true; rows: CaptureRow[] } | { ok: false; why: string }> {
  const r = await call("/api/captures", {}, doFetch);
  return r.ok ? { ok: true, rows: parseCaptures(r.body) } : r;
}

/** What the row may offer: a picture to see, a file to save, a web link to open, or nothing. Never active content. Pure. */
export function opening(c: CaptureRow): { as: "picture" | "file" | "link"; href: string } | undefined {
  if (c.kind !== "link") return { as: PICTURES.includes(c.mime) ? "picture" : "file", href: `/api/captures/${c.id}` };
  if (c.secret || c.url === undefined || !URL.canParse(c.url)) return undefined;
  const url = new URL(c.url);
  return url.protocol === "https:" || url.protocol === "http:" ? { as: "link", href: url.href } : undefined;
}

/** Put the capture in a project, or take it out of its project (null). */
export async function sortInto(id: string, project: string | null, doFetch: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; why: string }> {
  const r = await call("/api/captures/sort", json({ id, project }), doFetch);
  return r.ok ? { ok: true } : r;
}

/** The suggestion first, then the projects of the sessions, each folder name once, at most `max`. */
export function projectChoices(suggested: string | undefined, known: readonly (string | undefined)[], max = 8): ProjectChoice[] {
  const out: ProjectChoice[] = [];
  for (const value of [suggested, ...known]) {
    if (value === undefined || value === "") continue;
    const label = folderName(value);
    if (!out.some((c) => c.label === label)) out.push({ value, label });
  }
  return out.slice(0, max);
}
