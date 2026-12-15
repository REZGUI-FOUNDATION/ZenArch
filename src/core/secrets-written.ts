// Secrets written to files (task P4-044): the `secret.written` journal lines of the observer hook
// (src/sensors/written-secrets.mjs), as items for the "needs you" part of the situation report.
// Pure. An item names the file (its name only unless paths are asked for), the kinds and when; never the secret.
import path from "node:path";

import type { JournalRecord } from "./journal.ts";

export interface SecretWritten { session?: string; project?: string; file: string; kinds: string[]; at: string }

const str = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);

/** The latest secret.written item per file inside [from, to], oldest first. */
export function secretsWritten(records: Iterable<JournalRecord>, from: Date, to: Date, paths = false): SecretWritten[] {
  const byFile = new Map<string, SecretWritten>();
  for (const r of records) {
    if (r.type !== "secret.written") continue;
    const t = Date.parse(r.ts);
    if (!(t >= from.getTime() && t <= to.getTime())) continue;
    const d = (typeof r.data === "object" && r.data !== null ? r.data : {}) as Record<string, unknown>;
    const file = str(d["file_path"]);
    const kinds = Array.isArray(d["kinds"]) ? d["kinds"].filter((k): k is string => typeof k === "string") : [];
    if (file === undefined || kinds.length === 0) continue;
    const item: SecretWritten = { file: paths ? file : path.basename(file.replace(/\\/g, "/")), kinds, at: r.ts };
    const session = str(d["session_id"]);
    if (session !== undefined) item.session = session;
    const project = str(d["cwd"])?.split(/[\\/]/).filter(Boolean).at(-1);
    if (project !== undefined) item.project = project;
    byFile.set(file, item);
  }
  return [...byFile.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** One "needs you" line. */
export function secretLine(s: SecretWritten): string {
  return `- Secret written to ${s.file}${s.project !== undefined ? ` in ${s.project}` : ""} (${s.kinds.join(", ")}) at ${s.at}: check the file and rotate the key`;
}
