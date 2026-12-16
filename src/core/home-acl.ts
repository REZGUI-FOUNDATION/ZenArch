// Who can read the data home on Windows (P2-120, finding #332). File modes 0o700 and 0o600 do nothing on
// Windows: the folder keeps the ACL it inherits. `zenarch doctor` reads that ACL with tools that ship with
// Windows (`icacls /save` writes it as SDDL, `whoami /user` gives the user's SID) and warns when someone
// else may read it. Account names are localised, so only SIDs are compared. It never changes the ACL.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** SDDL short names of the well-known SIDs this check may meet. Others stay as written. */
const SHORT: Readonly<Record<string, string>> = {
  SY: "S-1-5-18", BA: "S-1-5-32-544", OW: "S-1-3-4", CO: "S-1-3-0", WD: "S-1-1-0", BU: "S-1-5-32-545",
  AU: "S-1-5-11", IU: "S-1-5-4", AN: "S-1-5-7", NU: "S-1-5-2", BG: "S-1-5-32-546", PU: "S-1-5-32-547",
  LS: "S-1-5-19", NS: "S-1-5-20", AC: "S-1-15-2-1", RD: "S-1-5-32-555", RU: "S-1-5-32-554",
};
/** SYSTEM, Administrators, OWNER RIGHTS and CREATOR OWNER may read it, as in a default profile folder. */
const TRUSTED = new Set(["S-1-5-18", "S-1-5-32-544", "S-1-3-4", "S-1-3-0"]);
/** Plain names a reader can follow; the rest is shown as a SID. */
const NAMES: Readonly<Record<string, string>> = { "S-1-1-0": "Everyone", "S-1-5-32-545": "Users", "S-1-5-11": "Authenticated Users", "S-1-5-4": "Interactive", "S-1-5-7": "Anonymous", "S-1-5-32-546": "Guests" };

const READ_CODES = /FA|FR|GA|GR/;
// FILE_READ_DATA, GENERIC_ALL, GENERIC_READ.
const READ_BITS = 0x1 | 0x10000000 | 0x80000000;

function readable(rights: string): boolean {
  if (/^0x[0-9a-f]+$/i.test(rights)) return (Number.parseInt(rights, 16) & READ_BITS) !== 0;
  return READ_CODES.test(rights);
}

const sidOf = (s: string): string => SHORT[s] ?? s;

/** The SIDs other than `userSid` and the trusted ones that an allow entry of the SDDL lets read. Pure. */
export function otherReaders(sddl: string, userSid: string): string[] {
  const dacl = /D:[^(]*((?:\([^)]*\))*)/.exec(sddl)?.[1] ?? "";
  const out = new Set<string>();
  for (const ace of dacl.match(/\(([^)]*)\)/g) ?? []) {
    const [type, , rights, , , sid] = ace.slice(1, -1).split(";");
    if (type !== "A" || rights === undefined || sid === undefined || !readable(rights)) continue;
    const full = sidOf(sid);
    if (full !== userSid && !TRUSTED.has(full)) out.add(full);
  }
  return [...out].sort();
}

/** A SID with its plain name when it has one. */
export function sidLabel(sid: string): string {
  const name = NAMES[sid];
  return name === undefined ? sid : `${name} (${sid})`;
}

export type AclResult = { ok: true; others: string[] } | { ok: false; why: string };

/** Windows's own tool by full path: a terminal such as Git Bash has another `whoami` first in its PATH. */
const system32 = (file: string): string => path.join(process.env["SystemRoot"] ?? "C:/Windows", "System32", file);

/** Read the ACL of `dir` on Windows. Read only: icacls `/save` only writes a copy of the ACL to a temp file. */
export function readHomeAcl(dir: string): AclResult {
  if (process.platform !== "win32") return { ok: false, why: "only on Windows" };
  const who = spawnSync(system32("whoami.exe"), ["/user", "/fo", "csv", "/nh"], { encoding: "utf8", windowsHide: true, timeout: 10_000 });
  const userSid = /S-1-[0-9-]+/.exec(who.stdout ?? "")?.[0];
  if (userSid === undefined) return { ok: false, why: "whoami gave no SID" };
  const tmp = mkdtempSync(path.join(tmpdir(), "zenarch-acl-"));
  try {
    const file = path.join(tmp, "acl.txt");
    const r = spawnSync(system32("icacls.exe"), [dir, "/save", file, "/q"], { encoding: "utf8", windowsHide: true, timeout: 10_000 });
    if (r.status !== 0) return { ok: false, why: `icacls exited with ${r.status ?? "a signal"}` };
    // icacls writes UTF-16LE: the name on one line (it may start with a drive, "D:\\"), the SDDL on the next.
    const sddl = readFileSync(file, "utf16le").split(/\r?\n/).map((l) => l.replace(/^\uFEFF/, "")).find((l) => /^(?:O:|G:|D:(?![\\/]))/.test(l));
    return sddl === undefined ? { ok: false, why: "icacls gave no ACL" } : { ok: true, others: otherReaders(sddl, userSid) };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
