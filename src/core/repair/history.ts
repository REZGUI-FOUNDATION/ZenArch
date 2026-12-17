// The last incidents of this PC (P6-099), for the Health page. The journal is the source: the newest days are read once,
// from their end and within a byte limit, and then each record the engine writes is added in memory. A record that does
// not have the exact shape is left out, so a page never shows free text that something else wrote there.
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { z } from "zod";

import { Journal } from "../journal.ts";
import type { JournalRecord } from "../journal.ts";
import { resolveInside } from "../paths.ts";
import { SYMPTOMS } from "./check.ts";
import { foldIncidents, INCIDENT } from "./incident.ts";
import type { Incident } from "./incident.ts";

export const HISTORY_DAYS = 14;
export const SHOWN = 30;
const KEPT = 200;
const MAX_BYTES = 32 * 1024 * 1024;
/** The guardian writes how a start of the server went some seconds after it; until then that start is still running. */
const SERVER_START_MS = 60_000;
const MARK = Buffer.from(`"type":"${INCIDENT}"`);

export type SeenIncident = Incident & { ts: string };
export interface ShownIncident extends SeenIncident {
  /** Its last record says `started`, from before this start of ZenArch: it was cut short. */
  interrupted: boolean;
}

const word = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,79}$/);
const state = z.enum(["ok", "weak", "broken"]);
const symptom = z.enum(SYMPTOMS);
const shape = z.strictObject({
  v: z.literal(1), incident: z.string().regex(/^inc-[0-9a-f]{8}$/), try: z.number().int().min(0), part: word, state, symptom,
  evidence: z.record(z.string().regex(/^[a-zA-Z]{1,32}$/), z.union([word, z.number(), z.boolean()])),
  cause: word, remedy: word.nullable(), steps: z.array(z.strictObject({ step: word, ok: z.boolean(), ms: z.number() })).max(20),
  level: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).nullable(),
  result: z.enum(["started", "repaired", "rolled-back", "rollback-failed", "asked", "declined", "refused", "set-aside", "told"]),
  allowed: z.enum(["alone", "human", "no"]), rule: word.nullable(), after: z.strictObject({ state, symptom: symptom.nullable() }).nullable(), ms: z.number(),
});

/** The incident records in the last `max` bytes of one day file, and how many bytes were read. */
function inFile(file: string, max: number): { records: JournalRecord[]; bytes: number } {
  let fd: number | undefined;
  try {
    fd = openSync(file, "r");
    const size = fstatSync(fd).size;
    const buffer = Buffer.alloc(Math.min(size, max));
    const bytes = readSync(fd, buffer, 0, buffer.length, size - buffer.length);
    const records: JournalRecord[] = [];
    // Only the few lines of this type are parsed: a day holds many others.
    for (let at = buffer.indexOf(MARK); at >= 0; ) {
      const end = buffer.indexOf(10, at);
      if (end < 0) break; // a line still being written
      try {
        const r = JSON.parse(buffer.toString("utf8", buffer.lastIndexOf(10, at) + 1, end)) as JournalRecord;
        if (r.type === INCIDENT && !Number.isNaN(Date.parse(r.ts)) && shape.safeParse(r.data).success) records.push(r);
      } catch {
        // silent: a broken or cut line
      }
      at = buffer.indexOf(MARK, end);
    }
    return { records, bytes };
  } catch {
    return { records: [], bytes: 0 };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export class IncidentHistory {
  readonly #home: string;
  readonly #now: () => Date;
  readonly #startedAt: string;
  #records: JournalRecord[] | undefined;

  constructor(home: string, now: () => Date = () => new Date()) {
    this.#home = home;
    this.#now = now;
    this.#startedAt = now().toISOString();
  }

  /** The engine just wrote this one. */
  add(data: Incident, at: Date): void {
    const all = this.#load(); // from the file, which may hold it already: the same key is folded into one
    all.push({ v: 1, id: "", ts: at.toISOString(), type: INCIDENT, data });
    if (all.length > KEPT) all.splice(0, all.length - KEPT);
  }

  /** Another process (the guardian) wrote an incident: read the files again at the next look. */
  reread(): void {
    this.#records = undefined;
  }

  /** The newest picture of each try, newest first. */
  recent(limit: number = SHOWN): ShownIncident[] {
    const fresh = new Date(this.#now().getTime() - SERVER_START_MS).toISOString();
    return foldIncidents(this.#load())
      .map((i) => ({ ...i, interrupted: i.result === "started" && i.ts < this.#startedAt && !(i.part === "server" && i.ts > fresh) }))
      .sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))
      .reverse()
      .slice(0, limit);
  }

  #load(): JournalRecord[] {
    if (this.#records !== undefined) return this.#records;
    const from = new Date(this.#now().getTime() - HISTORY_DAYS * 86_400_000).toISOString().slice(0, 10);
    let left = MAX_BYTES;
    let records: JournalRecord[] = [];
    for (const day of new Journal(this.#home).days().filter((d) => d >= from).reverse()) {
      if (left <= 0 || records.length >= KEPT) break;
      const got = inFile(resolveInside(this.#home, `events/${day}.jsonl`), left);
      left -= got.bytes;
      records = [...got.records, ...records];
    }
    this.#records = records.slice(-KEPT);
    return this.#records;
  }
}
