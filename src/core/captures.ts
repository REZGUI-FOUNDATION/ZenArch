// The capture store (task P6-070, design docs/design/P6-061-capture.md). Something the human keeps on the
// move: a photo, a screenshot, a voice note or a link. Each capture lives in <home>/captures/<id>/
// (folder 0o700, files 0o600): the file as <id>-<safe name> and a sidecar <id>.json with its metadata.
// Files are checked by their first bytes, never by the name alone. ZenArch never fetches a link, never
// transcribes a voice note and never reads an image. The label is S2; a link or note with a secret is S3
// and is kept redacted. Nothing here touches the network.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { redact } from "../sensors/secrets.mjs";
import { resolveInside } from "./paths.ts";
import type { Label } from "./sensitivity.ts";
import { magicOk, safeName, startsWith } from "./uploads.ts";

export const CAPTURE_KINDS = ["photo", "screenshot", "voice", "link"] as const;
export type CaptureKind = (typeof CAPTURE_KINDS)[number];
export const MAX_IMAGE = 10 * 1024 * 1024;
export const MAX_VOICE = 20 * 1024 * 1024;
export const MAX_URL = 2000;
export const MAX_LINK = 4096;
const ROOT = "captures";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FROM = /^(pc|phone:[0-9a-f-]{36})$/;

export interface Capture {
  id: string; kind: CaptureKind; at: string; from: string; label: Label; project?: string;
  /** A file capture: its safe name, size in bytes and type. */
  name?: string; size?: number; mime?: string;
  /** A link capture: the URL and an optional note, both redacted. */
  url?: string; note?: string;
}

/** A refusal with the HTTP status the route should send. */
export class CaptureError extends Error {
  override name = "CaptureError";
  readonly status: 400 | 413 | 415;
  /** The reason for the screen, which has its own words for it (ui/src/lib/i18n-why.ts). */
  readonly code: string;
  constructor(code: string, message: string, status: 400 | 413 | 415 = 415) {
    super(message);
    this.code = `capture-${code}`;
    this.status = status;
  }
}

// HEIC is what some phones take photos in (P6-122). It is kept as it came: browsers differ in showing it, so the screen
// offers it as a file and shows no picture.
const IMAGE_MIMES: Readonly<Record<string, string>> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", heic: "image/heic", heif: "image/heic" };
const HEIC_BRANDS = new Set(["heic", "heix", "heim", "heis", "mif1", "msf1"]);
/** Types a browser shows as a picture without running anything; every other capture is a download. */
export const PICTURES: readonly string[] = ["image/png", "image/jpeg", "image/webp"];
const VOICE_MIMES: Readonly<Record<string, string>> = { ogg: "audio/ogg", opus: "audio/ogg", m4a: "audio/mp4", wav: "audio/wav", mp3: "audio/mpeg" };

/** The first bytes of a voice file of this extension, as ffmpeg writes them (checked 15/12/2026). */
function voiceOk(ext: string, b: Uint8Array): boolean {
  if (ext === "ogg" || ext === "opus") return startsWith(b, [0x4f, 0x67, 0x67, 0x53]); // OggS
  if (ext === "wav") return startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x41, 0x56, 0x45], 8); // RIFF....WAVE
  if (ext === "m4a") return startsWith(b, [0x66, 0x74, 0x79, 0x70], 4); // ....ftyp
  return startsWith(b, [0x49, 0x44, 0x33]) || (b.length > 1 && b[0] === 0xff && (b[1]! & 0xe0) === 0xe0); // ID3, or an MPEG frame sync
}

/** The first bytes of a HEIC or HEIF file: an `ftyp` box whose main brand is one of the HEIF brands (ISO/IEC 23008-12). */
function heicOk(b: Uint8Array): boolean {
  return startsWith(b, [0x66, 0x74, 0x79, 0x70], 4) && HEIC_BRANDS.has(Buffer.from(b.subarray(8, 12)).toString("latin1"));
}

function labelOf(texts: string[]): { texts: string[]; label: Label } {
  const kinds = new Set<string>();
  const out = texts.map((t) => {
    const r = redact(t);
    for (const k of Object.keys(r.found)) kinds.add(k);
    return r.text;
  });
  const label: Label = kinds.size > 0 ? { level: "S3", reason: `secret: ${[...kinds].sort().join(", ")}` } : { level: "S2", reason: "capture" };
  return { texts: out, label };
}

function store(home: string, capture: Capture, file?: { stored: string; bytes: Uint8Array }): Capture {
  const dir = resolveInside(home, `${ROOT}/${capture.id}`);
  mkdirSync(resolveInside(home, ROOT), { recursive: true, mode: 0o700 });
  mkdirSync(dir, { mode: 0o700 });
  if (file !== undefined) writeFileSync(path.join(dir, file.stored), file.bytes, { mode: 0o600 });
  writeFileSync(path.join(dir, `${capture.id}.json`), JSON.stringify(capture), { mode: 0o600 });
  return capture;
}

/** Keep a photo, screenshot or voice file. Throws CaptureError for anything not allowed. */
export function saveCaptureFile(home: string, kind: CaptureKind, rawName: string, bytes: Uint8Array, from: string, now: Date = new Date()): Capture {
  if (!FROM.test(from)) throw new CaptureError("source", "unknown capture source", 400);
  const name = safeName(rawName);
  const ext = path.extname(name).slice(1).toLowerCase();
  const voice = kind === "voice";
  const mime = voice ? VOICE_MIMES[ext] : kind === "photo" || kind === "screenshot" ? IMAGE_MIMES[ext] : undefined;
  if (mime === undefined) throw new CaptureError("type", `this file type is not allowed for a ${kind}`);
  if (bytes.length === 0) throw new CaptureError("empty", "the file is empty", 400);
  const max = voice ? MAX_VOICE : MAX_IMAGE;
  if (bytes.length > max) throw new CaptureError("big", `the file is over ${max / 1024 / 1024} MiB`, 413);
  if (!(voice ? voiceOk(ext, bytes) : mime === "image/heic" ? heicOk(bytes) : magicOk(ext, bytes))) throw new CaptureError("mismatch", "the file is not the type its name says");
  const id = randomUUID();
  const stored = `${id}-${name}`;
  const capture: Capture = { id, kind, at: now.toISOString(), from, label: labelOf([name]).label, name, size: bytes.length, mime };
  return store(home, capture, { stored, bytes });
}

/** Keep a link and an optional note. The link is never opened. */
export function saveCaptureLink(home: string, url: unknown, note: unknown, from: string, now: Date = new Date()): Capture {
  if (!FROM.test(from)) throw new CaptureError("source", "unknown capture source", 400);
  if (typeof url !== "string" || url.length > MAX_URL || !URL.canParse(url) || !/^https?:$/.test(new URL(url).protocol)) throw new CaptureError("link", "a link is one http or https URL of at most 2000 characters", 400);
  if (note !== undefined && typeof note !== "string") throw new CaptureError("note", "a note is text", 400);
  if (Buffer.byteLength(url + (note ?? ""), "utf8") > MAX_LINK) throw new CaptureError("link-big", "a link and its note are at most 4 KiB", 413);
  const { texts, label } = labelOf(note === undefined || note === "" ? [url] : [url, note]);
  const capture: Capture = { id: randomUUID(), kind: "link", at: now.toISOString(), from, label, url: texts[0]!, ...(texts[1] === undefined ? {} : { note: texts[1] }) };
  return store(home, capture);
}

/** The capture with this id, or undefined (not a UUID, unknown, or a damaged sidecar). */
export function readCapture(home: string, id: unknown): Capture | undefined {
  if (typeof id !== "string" || !UUID.test(id)) return undefined;
  try {
    const c = JSON.parse(readFileSync(resolveInside(home, `${ROOT}/${id}/${id}.json`), "utf8")) as Capture;
    if (c.id !== id || !CAPTURE_KINDS.includes(c.kind) || typeof c.at !== "string") return undefined;
    return c;
  } catch {
    // silent: one damaged capture record is left out of the list; the others are listed
    return undefined;
  }
}

/** The stored file of a file capture, or undefined. */
export function captureFile(home: string, capture: Capture): string | undefined {
  if (capture.name === undefined) return undefined;
  const p = resolveInside(home, `${ROOT}/${capture.id}/${capture.id}-${safeName(capture.name)}`);
  return existsSync(p) ? p : undefined;
}

/** Every readable capture, oldest first. */
export function listCaptures(home: string): Capture[] {
  const root = resolveInside(home, ROOT);
  if (!existsSync(root)) return [];
  return readdirSync(root).map((id) => readCapture(home, id)).filter((c): c is Capture => c !== undefined).sort((a, b) => a.at.localeCompare(b.at));
}
