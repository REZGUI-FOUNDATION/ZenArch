// A small reader for gzipped tar files (task P8-050, design docs/design/P8-040-registry.md).
// Pure, in memory: gzip through node:zlib, the tar headers read here (ustar, with pax path records).
// Only plain files and folders pass. Links, devices, absolute paths, drive letters and `..` refuse the
// whole archive: a plugin package that tries one is not installed at all. Sizes and counts are capped.
// GNU long-name records (type L) are refused too: npm packages use pax records for long names.
import { gunzipSync } from "node:zlib";

export interface TarLimits { maxPacked: number; maxUnpacked: number; maxFiles: number }
export const TAR_LIMITS: Readonly<TarLimits> = Object.freeze({ maxPacked: 20 * 1024 * 1024, maxUnpacked: 64 * 1024 * 1024, maxFiles: 2000 });
export interface TarFile { path: string; data: Buffer }
export type TarResult = { ok: true; files: TarFile[] } | { ok: false; error: string };

const BLOCK = 512;

const text = (b: Buffer, start: number, len: number): string => {
  const raw = b.subarray(start, start + len);
  const end = raw.indexOf(0);
  return raw.subarray(0, end === -1 ? raw.length : end).toString("utf8");
};
const octal = (b: Buffer, start: number, len: number): number => {
  const s = text(b, start, len).trim();
  return /^[0-7]+$/.test(s) ? parseInt(s, 8) : Number.NaN;
};

/** The checksum of a header: the sum of its bytes with the checksum field read as spaces. */
function checksumOk(h: Buffer): boolean {
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : h[i]!;
  return sum === octal(h, 148, 8);
}

/** Why a path in the archive is unsafe, or undefined when it is a plain relative path. */
export function unsafePath(p: string): string | undefined {
  if (p.length === 0 || p.length > 1000) return "an empty or very long path";
  if (p.includes("\0") || p.includes("\\")) return "a NUL or a backslash in a path";
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p)) return "an absolute path";
  if (p.split("/").some((s) => s === "..")) return "a path with ..";
  return undefined;
}

/** The `path` record of a pax header, if any. */
function paxPath(data: Buffer): string | undefined {
  let at = 0;
  let found: string | undefined;
  while (at < data.length) {
    const space = data.indexOf(32, at);
    const len = Number(data.subarray(at, space).toString("ascii"));
    if (space === -1 || !Number.isInteger(len) || len <= 0) break;
    const rec = data.subarray(space + 1, at + len - 1).toString("utf8");
    const eq = rec.indexOf("=");
    if (rec.slice(0, eq) === "path") found = rec.slice(eq + 1);
    at += len;
  }
  return found;
}

export function readTarGz(packed: Buffer, limits: Partial<TarLimits> = {}): TarResult {
  const { maxPacked, maxUnpacked, maxFiles } = { ...TAR_LIMITS, ...limits };
  if (packed.length > maxPacked) return { ok: false, error: `the package is larger than ${maxPacked} bytes` };
  let tar: Buffer;
  try {
    tar = gunzipSync(packed, { maxOutputLength: maxUnpacked + 64 * BLOCK });
  } catch {
    return { ok: false, error: "not a gzip file, or larger than allowed when unpacked" };
  }
  const files: TarFile[] = [];
  const seen = new Set<string>();
  let total = 0;
  let nextPath: string | undefined;
  for (let at = 0; at + BLOCK <= tar.length; ) {
    const h = tar.subarray(at, at + BLOCK);
    if (h.every((x) => x === 0)) return { ok: true, files };
    if (!checksumOk(h)) return { ok: false, error: `a bad header at byte ${at}` };
    const size = octal(h, 124, 12);
    const type = String.fromCharCode(h[156]!);
    if (!Number.isSafeInteger(size)) return { ok: false, error: `a bad size at byte ${at}` };
    const data = tar.subarray(at + BLOCK, at + BLOCK + size);
    if (data.length !== size) return { ok: false, error: "the archive is cut off" };
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
    if (type === "x") {
      nextPath = paxPath(data);
      continue;
    }
    if (type === "g") continue; // global pax records: nothing we use
    const prefix = text(h, 257, 6) === "ustar" ? text(h, 345, 155) : "";
    const path = nextPath ?? (prefix !== "" ? `${prefix}/${text(h, 0, 100)}` : text(h, 0, 100));
    nextPath = undefined;
    const bad = unsafePath(path);
    if (bad !== undefined) return { ok: false, error: `${bad}: ${JSON.stringify(path.slice(0, 200))}` };
    if (type === "5") continue; // a folder: made when its files are written
    if (type !== "0" && type !== "\0") return { ok: false, error: `${JSON.stringify(path.slice(0, 200))} is a link or a special file (type ${JSON.stringify(type)})` };
    total += size;
    if (total > maxUnpacked) return { ok: false, error: `the files are larger than ${maxUnpacked} bytes` };
    if (files.length >= maxFiles) return { ok: false, error: `more than ${maxFiles} files` };
    const clean = path.replace(/\/+$/, "");
    if (seen.has(clean)) return { ok: false, error: `${JSON.stringify(clean.slice(0, 200))} is in the archive twice` };
    seen.add(clean);
    files.push({ path: clean, data: Buffer.from(data) });
  }
  return { ok: false, error: "the archive has no end marker" };
}
