// The register of open problems (P6-140, docs/design/P6-139-nothing-silent.md part 1). `report(code, {part?, detail?})`
// opens a problem or adds to its count; `clear(code, part?)` closes it; `list()` is what the page shows, newest first.
// Repeats merge: one entry per code and part, with a count and the first and last time. It holds codes, numbers and
// short words only: `detail` and `part` pass a checked pattern or are dropped, so no message, path, key or text is
// ever kept. The file `<home>/problems.json` is written whole through `replaceFile`, so a restart keeps an open
// problem. It is a register, not a setting: a damaged file reads as empty, and the checks raise their faults again.
// No work is done while nothing is wrong: the file is read on the first call, and only when it exists.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { replaceFile } from "../sensors/replace-file.mjs";
import { redact } from "../sensors/secrets.mjs";
import { problemOf } from "./problems.ts";
import type { Action, Level, Words } from "./problems.ts";

export const PROBLEMS_FILE = "problems.json";
export const MAX_OPEN = 50;
/** An "info" line goes by itself after a day. */
const INFO_MS = 24 * 3600_000;
const WORD = /^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,39}$/;

export interface Entry { code: string; part?: string; detail?: string; count: number; first: string; last: string; seenAt?: string }
/** What the page gets: the table row and the entry together. */
export interface OpenProblem extends Entry {
  level: Level;
  sentence: Words;
  doing: Words;
  action: Action;
  /** True when the person saw it and it did not come again since. */
  seen: boolean;
}

/** A safe word or number, or undefined. Never a message, a path, a key or a sentence. Pure. */
export function safeWord(v: unknown): string | undefined {
  const s = typeof v === "number" && Number.isFinite(v) ? String(v) : v;
  return typeof s === "string" && WORD.test(s) && !/^[a-z]:/i.test(s) && redact(s).text === s ? s : undefined;
}

export interface ProblemLogOptions {
  now?: () => Date;
  /** One redacted line for the server log. Default: the standard error of the process, which the log file holds. */
  log?: (line: string) => void;
  /** Called after each change, with the open problems. Must not throw. */
  onChange?: (open: OpenProblem[]) => void;
}

export class ProblemLog {
  readonly #file: string;
  readonly #now: () => Date;
  readonly #log: (line: string) => void;
  #entries: Entry[] | undefined;
  onChange: (open: OpenProblem[]) => void;

  constructor(home: string, options: ProblemLogOptions = {}) {
    this.#file = path.join(home, PROBLEMS_FILE);
    this.#now = options.now ?? (() => new Date());
    this.#log = options.log ?? ((line) => void process.stderr.write(`${line}\n`));
    this.onChange = options.onChange ?? (() => undefined);
  }

  /** Open a problem, or count one more time of it. A code that is not in the table is refused: false. */
  report(code: string, extra: { part?: unknown; detail?: unknown } = {}): boolean {
    if (problemOf(code) === undefined) return false;
    const part = safeWord(extra.part);
    const detail = safeWord(extra.detail);
    const at = this.#now().toISOString();
    const all = this.#load();
    const old = all.find((e) => e.code === code && e.part === part);
    const entry: Entry = old === undefined
      ? { code, ...(part === undefined ? {} : { part }), ...(detail === undefined ? {} : { detail }), count: 1, first: at, last: at }
      : { ...old, count: old.count + 1, last: at, ...(detail === undefined ? {} : { detail }) };
    this.#entries = [...all.filter((e) => e !== old), entry].sort((a, b) => a.last.localeCompare(b.last)).slice(-MAX_OPEN);
    // The first time and then each doubling: a fault that comes every second must not fill the log.
    if (Number.isInteger(Math.log2(entry.count))) this.#say(entry);
    this.#changed();
    return true;
  }

  /** Close the problem of this code and part; without a part, every problem of this code. True when one was open. */
  clear(code: string, part?: unknown): boolean {
    const p = safeWord(part);
    const all = this.#load();
    const left = all.filter((e) => !(e.code === code && (part === undefined || e.part === p)));
    if (left.length === all.length) return false;
    this.#entries = left;
    this.#changed();
    return true;
  }

  /** The person saw it. It stays listed until its cause is over; a new repeat makes it unseen again. */
  seen(code: string, part?: unknown): boolean {
    const p = safeWord(part);
    const e = this.#load().find((x) => x.code === code && x.part === p);
    if (e === undefined) return false;
    e.seenAt = this.#now().toISOString();
    this.#changed();
    return true;
  }

  /** The open problems, newest first. Runs nothing else. */
  list(): OpenProblem[] {
    return this.#load().flatMap((e): OpenProblem[] => {
      const p = problemOf(e.code);
      if (p === undefined) return [];
      return [{ ...e, level: p.level, sentence: p.sentence, doing: p.doing, action: p.action, seen: e.seenAt !== undefined && e.last <= e.seenAt }];
    }).reverse();
  }

  #load(): Entry[] {
    if (this.#entries === undefined) this.#entries = this.#read();
    const cut = this.#now().getTime() - INFO_MS;
    const left = this.#entries.filter((e) => problemOf(e.code)?.level !== "info" || Date.parse(e.last) > cut);
    if (left.length !== this.#entries.length) this.#entries = left;
    return this.#entries;
  }

  #read(): Entry[] {
    try {
      if (!existsSync(this.#file)) return [];
      const doc = JSON.parse(readFileSync(this.#file, "utf8")) as { v?: unknown; open?: unknown };
      if (doc.v !== 1 || !Array.isArray(doc.open)) return [];
      return doc.open.flatMap((raw: Record<string, unknown>): Entry[] => {
        const part = safeWord(raw["part"]);
        const detail = safeWord(raw["detail"]);
        const { code, count, first, last, seenAt } = raw;
        if (typeof code !== "string" || problemOf(code) === undefined || typeof count !== "number" || typeof first !== "string" || typeof last !== "string") return [];
        return [{ code, ...(part === undefined ? {} : { part }), ...(detail === undefined ? {} : { detail }), count: Math.max(1, Math.floor(count)), first, last, ...(typeof seenAt === "string" ? { seenAt } : {}) }];
      }).slice(-MAX_OPEN);
    } catch {
      return []; // a damaged register reads as empty: the checks raise what is still wrong
    }
  }

  #changed(): void {
    this.#write();
    try {
      this.onChange(this.list());
    } catch {
      // silent: the page hears of it at its next read
    }
  }

  #write(): void {
    try {
      mkdirSync(path.dirname(this.#file), { recursive: true, mode: 0o700 });
      const tmp = `${this.#file}.tmp`;
      writeFileSync(tmp, `${JSON.stringify({ v: 1, open: this.#entries ?? [] })}\n`, { mode: 0o600 });
      chmodSync(tmp, 0o600);
      replaceFile(tmp, this.#file);
    } catch {
      // silent: the register stays in memory. Writing it must never become a fault of its own.
    }
  }

  #say(e: Entry): void {
    try {
      this.#log(redact(`[problem] ${e.code}${e.part === undefined ? "" : ` part=${e.part}`}${e.detail === undefined ? "" : ` detail=${e.detail}`} count=${e.count}`).text);
    } catch {
      // silent: a closed log is not a reason to stop
    }
  }
}

let current: ProblemLog | undefined;
/** The register of this process, set by the server. Without one, `reportProblem` does nothing and says false. */
export function useProblemLog(log: ProblemLog | undefined): void {
  current = log;
}
export const problemLog = (): ProblemLog | undefined => current;
/** For code that has no register at hand. Never throws. */
export function reportProblem(code: string, extra?: { part?: unknown; detail?: unknown }): boolean {
  try {
    return current?.report(code, extra) ?? false;
  } catch {
    return false;
  }
}
export function clearProblem(code: string, part?: unknown): boolean {
  try {
    return current?.clear(code, part) ?? false;
  } catch {
    return false;
  }
}
