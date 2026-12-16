// The files of the audit log, in the order of the chain (P6-097). `YYYY-MM-DD.jsonl` is a UTC day;
// `YYYY-MM-DD.<n>.jsonl` is a segment that was started after a break (audit-segment.ts). Every reader of the log
// lists the files here, so none can miss the entries after a repair.
import { existsSync, readdirSync } from "node:fs";

import { resolveInside } from "./paths.ts";

const NAME = /^(\d{4}-\d{2}-\d{2})(?:\.([1-9]\d{0,3}))?\.jsonl$/;

export interface AuditFile {
  name: string;
  /** The UTC day in the name. After a clock went back, a segment may hold entries older than its day. */
  day: string;
  /** 0 for a day file, 1 and up for a segment. */
  segment: number;
}

export function auditFiles(home: string): AuditFile[] {
  const dir = resolveInside(home, "audit");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .flatMap((name) => {
      const m = NAME.exec(name);
      return m === null ? [] : [{ name, day: m[1]!, segment: Number(m[2] ?? 0) }];
    })
    .sort((a, b) => a.day.localeCompare(b.day) || a.segment - b.segment);
}
