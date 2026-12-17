// The shared repairs of this release (P6-102): read once at start from the package folder `repairs/`, never from the
// network. A bad file is left out and reported, and never stops the start. A remedy of the core or of this PC with the
// same id always wins. The human turns one off, or all; a damaged switch means all off.
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { AuditLog } from "../audit.ts";
import { readDoc, writeDoc } from "../control.ts";
import type { Source } from "../control.ts";
import { readHalt } from "../halt.ts";
import { AREAS } from "./check.ts";
import type { Area, Symptom } from "./check.ts";
import { REMEDIES } from "./remedies.ts";
import type { Remedy } from "./remedies.ts";
import { checkShared, MAX_SHARED_BYTES, remedyOf } from "./shared.ts";
import type { SharedRepair } from "./shared.ts";
import { levelOf } from "./steps-table.ts";
import type { RepairLevel } from "./steps-table.ts";

/** In a checkout and in the installed package alike. */
export const SHARED_DIR = fileURLToPath(new URL("../../../repairs/", import.meta.url));
export const SHARED_DOC = "shared-repairs";
export const REPOSITORY = "REZGUI-FOUNDATION/ZenArch";
const MAX_FILES = 200;
const NAME = /^[a-z0-9-]{1,64}\.json$/;

export interface SharedProblem { file: string; why: string }
export interface Loaded { repairs: SharedRepair[]; problems: SharedProblem[] }

/** Every sound file under `dir`. Only the folders of known parts and plain files are looked at. Never throws. */
export function loadShared(dir: string = SHARED_DIR, taken: ReadonlySet<string> = new Set(REMEDIES.map((r) => r.id))): Loaded {
  const out: Loaded = { repairs: [], problems: [] };
  let files = 0;
  for (const part of AREAS) {
    let names: string[];
    try {
      names = readdirSync(path.join(dir, part)).sort();
    } catch {
      // silent: no folder for this part: nothing to load
      continue; // no folder for this part
    }
    for (const name of names) {
      const file = NAME.test(name) ? `${part}/${name}` : `${part}/(a file with another kind of name)`;
      const bad = (why: string): void => void out.problems.push({ file, why });
      if (++files > MAX_FILES) return bad(`more than ${MAX_FILES} files: the rest is left out`), out;
      try {
        const st = lstatSync(path.join(dir, part, name));
        if (!NAME.test(name) || !st.isFile()) bad("not a plain .json file with a short name");
        else if (st.size > 2 * MAX_SHARED_BYTES) bad("the file is too large");
        else {
          const { repair, problems } = checkShared(readFileSync(path.join(dir, part, name), "utf8"), file);
          if (repair === undefined) bad(problems.join("; "));
          else if (taken.has(repair.id)) bad("ZenArch has its own repair with this id, and that one wins");
          else out.repairs.push(repair);
        }
      } catch {
        // silent: bad() records the file as refused and the Health page lists it
        bad("the file cannot be read");
      }
    }
  }
  return out;
}

interface Switch { off: boolean; ids: string[] }
/** Nothing saved: all on, and each one asks. Anything unreadable: all off. */
export function readSwitch(home: string): Switch {
  try {
    const d = readDoc(home, SHARED_DOC) as { v?: unknown; off?: unknown; ids?: unknown } | undefined;
    if (d === undefined) return { off: false, ids: [] };
    if (d.v !== 1 || typeof d.off !== "boolean" || !Array.isArray(d.ids) || !d.ids.every((x) => typeof x === "string")) return { off: true, ids: [] };
    return { off: d.off, ids: d.ids as string[] };
  } catch {
    return { off: true, ids: [] };
  }
}

export class SharedRefused extends Error {
  override name = "SharedRefused";
}

export interface SharedView {
  /** The switch for all of them. */
  off: boolean;
  repairs: { id: string; part: Area; symptom: Symptom; cause: string; steps: string[]; level: RepairLevel; title: string; reason: string; counts: SharedRepair["counts"]; on: boolean; link: string }[];
  problems: SharedProblem[];
}

export class SharedRepairs {
  readonly #home: string;
  readonly #loaded: Loaded;

  constructor(home: string, loaded: Loaded = loadShared()) {
    this.#home = home;
    this.#loaded = loaded;
  }

  /** Those the human did not turn off. */
  remedies(): Remedy[] {
    const s = readSwitch(this.#home);
    return s.off ? [] : this.#loaded.repairs.filter((r) => !s.ids.includes(r.id)).map(remedyOf);
  }

  view(): SharedView {
    const s = readSwitch(this.#home);
    return {
      off: s.off,
      repairs: this.#loaded.repairs.map((r) => ({
        id: r.id, part: r.part, symptom: r.symptom, cause: r.cause, steps: r.steps, level: levelOf(r.steps), title: r.title, reason: r.reason, counts: r.counts,
        on: !s.off && !s.ids.includes(r.id), link: `https://github.com/${REPOSITORY}/commits/main/repairs/${r.part}/${r.id}.json`,
      })),
      problems: this.#loaded.problems,
    };
  }

  /** Turn one (`id`) or all of them on or off. Only the human, audited first; on waits while everything is stopped. */
  turn(on: boolean, id: string | undefined, source: Source, at: Date = new Date()): void {
    const audit = new AuditLog(this.#home);
    const actor = `${source.kind}${source.id === undefined ? "" : `:${source.id}`}`;
    const target = id ?? "all";
    const refuse = (why: string): never => {
      audit.append({ actor, action: "repair.shared.refused", target, detail: { on, why } }, { at });
      throw new SharedRefused(why);
    };
    if (source.kind !== "human") refuse("only the human turns a shared repair on or off");
    if (on && readHalt(this.#home).halted) refuse("everything is stopped: resume first");
    if (id !== undefined && !this.#loaded.repairs.some((r) => r.id === id)) refuse("there is no shared repair with this id");
    readDoc(this.#home, SHARED_DOC); // a damaged document throws here, before the audit line says it changed
    const s = readSwitch(this.#home);
    audit.append({ actor, action: "repair.shared", target, detail: { on } }, { at });
    const ids = id === undefined ? s.ids : on ? s.ids.filter((x) => x !== id) : [...new Set([...s.ids, id])];
    const doc = { v: 1, off: id === undefined ? !on : s.off, ids };
    writeDoc(this.#home, SHARED_DOC, doc);
  }
}
