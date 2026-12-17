// A part that goes quiet says so (P6-142, docs/design/P6-139-nothing-silent.md part 1). The checks of the Health page
// already see sensors, plugins, adapters, index, audit log, control documents and disk. This turns each change of a
// part from sound to not sound into one problem in the register, with the code of its symptom, and the return to sound
// clears it. A repair that ZenArch made alone leaves an "info" line (ZEN-REPAIR-01), not an alarm. A part that flaps is
// still listed, but a fall within 10 minutes of its last return to sound is marked seen at once, so it does not
// interrupt again. What may interrupt (push, sound) is decided elsewhere by the attention level and the quiet hours
// (`faultAlerts` below): it never decides whether the page lists a problem.
import { ProblemLog } from "./problem-log.ts";
import type { OpenProblem } from "./problem-log.ts";
import { SYMPTOM_CODE } from "./problems.ts";
import type { Alert, AttentionLevel } from "./attention.ts";
import type { Level } from "./problems.ts";
import { oneLine } from "./attention.ts";

/** A part that was sound again less than this long ago, and falls again, does not interrupt a second time. */
export const FLAP_MS = 10 * 60_000;
const OWN_CODES: ReadonlySet<string> = new Set([...Object.values(SYMPTOM_CODE), "ZEN-REPAIR-03"]);

/** What `observe` needs of a part: the engine's `PartView` has more. */
export interface ObservedPart { part: string; state: "ok" | "weak" | "broken"; symptom?: keyof typeof SYMPTOM_CODE | undefined; repair?: string | undefined }

export class HealthNotices {
  readonly #log: ProblemLog;
  readonly #now: () => Date;
  /** The code each part is open under, and the code of "set aside" while it is. */
  readonly #open = new Map<string, string>();
  readonly #aside = new Set<string>();
  /** When each part last came back to sound. */
  readonly #sound = new Map<string, number>();

  constructor(log: ProblemLog, now: () => Date = () => new Date()) {
    this.#log = log;
    this.#now = now;
    // A restart keeps an open problem in the register: take it over, so it is not counted a second time.
    for (const p of log.list()) {
      if (p.part === undefined || !OWN_CODES.has(p.code)) continue;
      if (p.code === "ZEN-REPAIR-03") this.#aside.add(p.part);
      else this.#open.set(p.part, p.code);
    }
  }

  /** After each round of the repair engine, with the state of every part. Never throws. */
  observe(parts: readonly ObservedPart[]): void {
    try {
      this.#observe(parts);
    } catch {
      // silent: the checks go on, and the next round looks again
    }
  }

  /** ZenArch repaired this part by itself: the fault closes and one "fixed by itself" line is left. */
  repaired(part: string): void {
    this.#closeFault(part);
    this.#closeAside(part);
    this.#log.report("ZEN-REPAIR-01", { part });
  }

  #observe(parts: readonly ObservedPart[]): void {
    const now = this.#now().getTime();
    const unsound = new Map<string, ObservedPart>();
    for (const p of parts) if (p.state !== "ok" && p.symptom !== undefined) unsound.set(p.part, p);
    for (const part of [...this.#open.keys()]) if (!unsound.has(part)) {
      this.#closeFault(part);
      this.#sound.set(part, now);
    }
    for (const part of [...this.#aside]) if (unsound.get(part)?.repair !== "set-aside") this.#closeAside(part);
    for (const [part, p] of unsound) {
      const code = SYMPTOM_CODE[p.symptom!];
      const had = this.#open.get(part);
      if (had !== code) {
        if (had !== undefined) this.#log.clear(had, part);
        const back = this.#sound.get(part);
        this.#open.set(part, code);
        this.#log.report(code, { part });
        // It was sound a moment ago: it is listed, but it has already been seen, so it does not interrupt again.
        if (back !== undefined && now - back < FLAP_MS) this.#log.seen(code, part);
      }
      if (p.repair === "set-aside" && !this.#aside.has(part)) {
        this.#aside.add(part);
        this.#log.report("ZEN-REPAIR-03", { part });
      }
    }
  }

  #closeFault(part: string): void {
    const code = this.#open.get(part);
    if (code === undefined) return;
    this.#open.delete(part);
    this.#log.clear(code, part);
  }

  #closeAside(part: string): void {
    if (this.#aside.delete(part)) this.#log.clear("ZEN-REPAIR-03", part);
  }
}

/** The level at which a problem may interrupt: broken is "important", weak is "info" (listed, never pushed), info is "background". */
export const INTERRUPT_LEVEL: Readonly<Record<Level, AttentionLevel>> = { broken: "important", weak: "info", info: "background" };

/**
 * The open problems as alerts for the push and the sound. A problem the person already saw does not interrupt again.
 * The page lists every problem whatever this says: the attention level and the quiet hours decide about interruptions only.
 */
export function faultAlerts(open: readonly OpenProblem[]): Alert[] {
  return open.filter((p) => !p.seen).map((p) => ({ kind: "fault", level: INTERRUPT_LEVEL[p.level], why: oneLine(p.sentence.en), at: p.last }));
}
