// The check of one part of ZenArch (P6-095, design docs/design/P6-090-self-repair.md, part 3). A check only reads,
// is bounded in time and size, and answers with a state and a symptom from a closed list. Its evidence is numbers,
// booleans and short words: `cleanEvidence` drops anything that looks like a path, a secret or free text, so no
// check can leak one by mistake. `Health` runs the checks one after the other (a weak laptop has two cores), keeps
// the last state of each part, and never lets one failing check stop the others.
import type { SensorPaths } from "../../adapters/claude-code/setup.ts";
import { redact } from "../../sensors/secrets.mjs";
import { CHECKS } from "./checks.ts";
import { LiveParts } from "./live.ts";

export const AREAS = ["disk", "audit", "control", "index", "sensors", "plugin", "adapter"] as const;
export type Area = (typeof AREAS)[number];
export type CheckState = "ok" | "weak" | "broken";

/** Every symptom a check may name. Diagnosis is plain rules over these; a shared repair (P6-091) may name no other. */
export const SYMPTOMS = [
  "disk-low", "disk-full", "audit-tail-damaged", "audit-clock-back", "document-damaged", "index-unreadable",
  "sensors-missing", "sensors-partial", "sensors-moved", "sensors-silent", "settings-unreadable",
  "plugin-stopped", "adapter-silent", "check-failed", "check-slow",
] as const;
export type Symptom = (typeof SYMPTOMS)[number];

export type Evidence = Record<string, string | number | boolean>;
/** `part` is an area, or an area and one item of it: `audit`, `control:budgets`, `plugin:weather`. */
export interface Finding { part: string; state: CheckState; symptom?: Symptom; evidence: Evidence }
export interface PartState extends Finding {
  checkedAt: string;
  /** When the part entered this state. */
  since: string;
}

export interface CheckContext {
  home: string;
  /** The agent tool's user settings file. Read only, and never named in the evidence. */
  settingsFile: string;
  sensors: SensorPaths;
  live: LiveParts;
  now(): Date;
  /** Free bytes where this folder is. */
  freeBytes(dir: string): Promise<number>;
}
export type Check = (ctx: CheckContext) => Finding[] | Promise<Finding[]>;

/** Between two rounds. A failure signal may ask for one sooner; nothing checks in a tight loop. */
export const ROUND_MS = 10 * 60_000;
const CHECK_LIMIT_MS = 5000;
const WORD = /^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,39}$/;

/** Keep numbers, booleans and short plain words; a path, a secret or a sentence becomes "removed". Pure. */
export function cleanEvidence(e: Evidence): Evidence {
  const out: Evidence = {};
  for (const [key, v] of Object.entries(e).slice(0, 12)) {
    if (!/^[a-zA-Z]{1,32}$/.test(key)) continue;
    out[key] = typeof v !== "string" ? v : WORD.test(v) && !/^[a-z]:/i.test(v) && redact(v).text === v ? v : "removed";
  }
  return out;
}

/** A name that may follow the area in a part: a plugin `@x/y` becomes `x-y`. Pure. */
export const item = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "unnamed";

export class Health {
  readonly #ctx: CheckContext;
  readonly #checks: Record<Area, Check>;
  readonly #limitMs: number;
  readonly #states = new Map<string, PartState>();
  #running: Promise<unknown> = Promise.resolve();
  #timer: NodeJS.Timeout | undefined;

  constructor(ctx: CheckContext, checks: Record<Area, Check> = CHECKS, limitMs: number = CHECK_LIMIT_MS) {
    this.#ctx = ctx;
    this.#checks = checks;
    this.#limitMs = limitMs;
  }

  /** Run the checks of these areas (default: all), in order, and return the state of their parts. Never throws. */
  run(areas: readonly Area[] = AREAS): Promise<PartState[]> {
    const next = this.#running.then(async () => {
      for (const area of areas) {
        this.#keep(area, await this.#one(area));
        await new Promise((r) => setImmediate(r)); // let the server answer between two checks
      }
      return this.current().filter((p) => areas.some((a) => a === areaOf(p.part)));
    });
    this.#running = next;
    return next;
  }

  /** The last known state of each part. Runs nothing. */
  current(): PartState[] {
    return [...this.#states.values()].map((p) => ({ ...p, evidence: { ...p.evidence } }));
  }

  /** Check now, then at a slow pace until `stop`. */
  start(everyMs: number = ROUND_MS): Promise<PartState[]> {
    this.#timer ??= setInterval(() => void this.run(), everyMs).unref();
    return this.run();
  }

  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
  }

  async #one(area: Area): Promise<Finding[]> {
    let timer: NodeJS.Timeout | undefined;
    const slow = new Promise<Finding[]>((resolve) => {
      timer = setTimeout(() => resolve([{ part: area, state: "weak", symptom: "check-slow", evidence: { limitMs: this.#limitMs } }]), this.#limitMs);
    });
    try {
      return await Promise.race([Promise.resolve(this.#checks[area](this.#ctx)), slow]);
    } catch (e) {
      // The code of the error only: its message can hold a path.
      return [{ part: area, state: "weak", symptom: "check-failed", evidence: { code: String((e as NodeJS.ErrnoException)?.code ?? "error") } }];
    } finally {
      clearTimeout(timer);
    }
  }

  #keep(area: Area, found: Finding[]): void {
    const at = this.#ctx.now().toISOString();
    const before = new Map([...this.#states].filter(([part]) => areaOf(part) === area));
    for (const part of before.keys()) this.#states.delete(part);
    for (const f of found.filter((x) => areaOf(x.part) === area)) {
      const old = before.get(f.part);
      const same = old !== undefined && old.state === f.state && old.symptom === f.symptom;
      this.#states.set(f.part, { ...f, evidence: cleanEvidence(f.evidence), checkedAt: at, since: same ? old.since : at });
    }
  }
}

export const areaOf = (part: string): string => part.split(":", 1)[0]!;
