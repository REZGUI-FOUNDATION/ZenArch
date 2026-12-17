// Chat attachments (#142): files the board attaches to a chat message, kept in the ZenArch home at
// <home>/chat-uploads/<session>/ (folders 0o700, files 0o600). Only a short allowlist of types is kept,
// images are checked by their first bytes and text must be UTF-8. Nothing here touches the network.
// Each file is stored as <id>-<safe name> with a sidecar <id>.json that holds the metadata, never content.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isValidSessionId } from "./chat.ts";
import { resolveInside } from "./paths.ts";

export const MAX_UPLOAD = 10 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 5;
const ROOT = "chat-uploads";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type UploadKind = "image" | "text" | "file";

export interface Upload {
  id: string;
  name: string;
  size: number;
  kind: UploadKind;
  mime: string;
  /** Absolute path on this machine. Server and MCP side only: never send it to the browser. */
  path: string;
  at: string;
}

/** What the browser may see of an upload. */
export type PublicUpload = Pick<Upload, "id" | "name" | "size" | "kind" | "mime">;

/** A refusal with the HTTP status the route should send (415 type, 400 anything else). */
export class UploadError extends Error {
  override name = "UploadError";
  status: 400 | 415;
  constructor(message: string, status: 400 | 415 = 415) {
    super(message);
    this.status = status;
  }
}

const IMAGES: Readonly<Record<string, string>> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const TEXTS = "txt md markdown json csv tsv log yaml yml xml html css js mjs cjs ts tsx jsx py rs go java c h cpp hpp cs rb php sh ps1 sql toml ini cfg".split(" ");
const TEXT_MIMES: Readonly<Record<string, string>> = { json: "application/json", csv: "text/csv", tsv: "text/tab-separated-values", xml: "application/xml", html: "text/html", css: "text/css", md: "text/markdown", markdown: "text/markdown" };

/** The kind and mime for a lower-case extension, or undefined when the type is not allowed. */
export function typeOf(ext: string): { kind: UploadKind; mime: string } | undefined {
  const e = ext.toLowerCase();
  const image = IMAGES[e];
  if (image !== undefined) return { kind: "image", mime: image };
  if (TEXTS.includes(e)) return { kind: "text", mime: TEXT_MIMES[e] ?? "text/plain" };
  if (e === "pdf") return { kind: "file", mime: "application/pdf" };
  return undefined;
}

/** A file name safe to keep on disk: base name only, no control or reserved characters, at most 100 characters. */
export function safeName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  let name = base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, "").replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  if (name === "") return "file";
  if (name.length > 100) {
    const ext = path.extname(name);
    name = ext.length > 0 && ext.length < 20 ? name.slice(0, 100 - ext.length) + ext : name.slice(0, 100);
  }
  return name;
}

export function startsWith(b: Uint8Array, bytes: number[], at = 0): boolean {
  return b.length >= at + bytes.length && bytes.every((v, i) => b[at + i] === v);
}

/** True when the first bytes match the image type of this extension (png, jpg, gif, webp). */
export function magicOk(ext: string, b: Uint8Array): boolean {
  const e = ext.toLowerCase();
  if (e === "png") return startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (e === "jpg" || e === "jpeg") return startsWith(b, [0xff, 0xd8, 0xff]);
  if (e === "gif") return startsWith(b, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) || startsWith(b, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  return startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8); // webp
}

function textOk(b: Uint8Array): boolean {
  if (b.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(b);
    return true;
  } catch {
    return false;
  }
}

function sessionDir(home: string, session: string): string {
  if (!isValidSessionId(session)) throw new Error("invalid session id");
  return resolveInside(home, `${ROOT}/${session}`);
}

/** Check the type and content, then keep the file. Throws UploadError for anything not allowed. */
export function saveUpload(home: string, session: string, rawName: string, bytes: Uint8Array): Upload {
  const name = safeName(rawName);
  const ext = path.extname(name).slice(1);
  const type = typeOf(ext);
  if (type === undefined) throw new UploadError("this file type is not allowed");
  if (bytes.length === 0) throw new UploadError("the file is empty", 400);
  if (bytes.length > MAX_UPLOAD) throw new UploadError("the file is over 10 MiB", 400);
  if (type.kind === "image" && !magicOk(ext, bytes)) throw new UploadError("the file is not the image its name says");
  if (type.kind === "text" && !textOk(bytes)) throw new UploadError("the file is not UTF-8 text");
  if (type.kind === "file" && !startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) throw new UploadError("the file is not a PDF");
  const id = randomUUID();
  const dir = sessionDir(home, session);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stored = `${id}-${name}`;
  const upload: Upload = { id, name, size: bytes.length, kind: type.kind, mime: type.mime, path: resolveInside(home, `${ROOT}/${session}/${stored}`), at: new Date().toISOString() };
  writeFileSync(upload.path, bytes, { mode: 0o600 });
  const { path: _path, ...meta } = upload;
  writeFileSync(resolveInside(home, `${ROOT}/${session}/${id}.json`), JSON.stringify({ ...meta, file: stored }), { mode: 0o600 });
  return upload;
}

/** The upload with this id in this session, or undefined (unknown id, not a UUID, or a missing file). */
export function readUpload(home: string, session: string, id: unknown): Upload | undefined {
  if (typeof id !== "string" || !UUID.test(id) || !isValidSessionId(session)) return undefined;
  try {
    const m = JSON.parse(readFileSync(resolveInside(home, `${ROOT}/${session}/${id}.json`), "utf8")) as Record<string, unknown>;
    const file = m["file"];
    if (m["id"] !== id || typeof file !== "string" || !file.startsWith(`${id}-`) || file !== path.basename(file)) return undefined;
    const name = m["name"];
    const size = m["size"];
    const kind = m["kind"];
    const mime = m["mime"];
    const at = m["at"];
    if (typeof name !== "string" || typeof size !== "number" || typeof mime !== "string" || typeof at !== "string") return undefined;
    if (kind !== "image" && kind !== "text" && kind !== "file") return undefined;
    const p = resolveInside(home, `${ROOT}/${session}/${file}`);
    return existsSync(p) ? { id, name, size, kind, mime, path: p, at } : undefined;
  } catch {
    // silent: an upload with no readable metadata is left out of the list
    return undefined;
  }
}

/** Every upload of a session, oldest first. */
export function listUploads(home: string, session: string): Upload[] {
  let names: string[];
  try {
    names = readdirSync(sessionDir(home, session));
  } catch {
    return [];
  }
  const out: Upload[] = [];
  for (const n of names) {
    const u = n.endsWith(".json") ? readUpload(home, session, n.slice(0, -5)) : undefined;
    if (u !== undefined) out.push(u);
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** Delete one session's uploads, or all of them. Returns how many uploads were removed. */
export function clearUploads(home: string, session?: string): number {
  if (session !== undefined) {
    const n = listUploads(home, session).length;
    rmSync(sessionDir(home, session), { recursive: true, force: true });
    return n;
  }
  const root = resolveInside(home, ROOT);
  let n = 0;
  if (existsSync(root)) for (const s of readdirSync(root)) if (isValidSessionId(s)) n += listUploads(home, s).length;
  rmSync(root, { recursive: true, force: true });
  return n;
}

export function publicUpload(u: Upload): PublicUpload {
  return { id: u.id, name: u.name, size: u.size, kind: u.kind, mime: u.mime };
}
