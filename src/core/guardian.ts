// The rules of the guardian (P6-093, docs/design/P6-090-self-repair.md, part 2): when a server counts as frozen,
// how often it is started again, and the human's on/off setting in `control/guardian.json` (on when it is missing
// or damaged: turning a protection off takes a clear answer). The guardian process lives as long as ZenArch does,
// so this file imports nothing heavy. Times come from a clock that never jumps back (`performance.now()`).
import { readDoc } from "./control.ts";

export const GUARDIAN_DOC = "guardian";

export interface Limits {
  /** The server says "I am alive" this often. */
  beatMs: number;
  /** This long without a beat means frozen. */
  frozenMs: number;
  /** Before its first beat the server still loads: a slow laptop gets more time. */
  startMs: number;
  /** The wait before each new start; as many starts as there are waits inside one window, then no more. */
  waitsMs: readonly number[];
  windowMs: number;
  /** How long a server that was asked to stop may take before it is ended. */
  stopMs: number;
}

export const LIMITS: Limits = { beatMs: 5000, frozenMs: 30_000, startMs: 120_000, waitsMs: [1000, 2000, 4000], windowMs: 10 * 60_000, stopMs: 5000 };

/** The wait before the next start, or undefined when the starts are used up. A start older than the window no longer counts, so ten healthy minutes reset it. Pure. */
export function nextWait(starts: readonly number[], now: number, limits: Limits = LIMITS): number | undefined {
  return limits.waitsMs[starts.filter((t) => now - t < limits.windowMs).length];
}

/** Decides "frozen" from the beats. A PC that slept is not a frozen server: when the guardian's own clock jumps, the wait starts again. Pure. */
export class FreezeWatch {
  readonly #limits: Limits;
  #beat: number;
  #look: number;
  #first = true;

  constructor(now: number, limits: Limits = LIMITS) {
    this.#limits = limits;
    this.#beat = this.#look = now;
  }

  beat(now: number): void {
    this.#beat = now;
    this.#first = false;
  }

  /** Call it every `beatMs`. True when the server is frozen. */
  frozen(now: number): boolean {
    const slept = now - this.#look > 3 * this.#limits.beatMs;
    this.#look = now;
    if (slept) this.#beat = now;
    return now - this.#beat > (this.#first ? this.#limits.startMs : this.#limits.frozenMs);
  }
}

/** On unless the human turned it off. */
export function readGuardianOn(home: string): boolean {
  try {
    const d = readDoc(home, GUARDIAN_DOC) as { v?: unknown; on?: unknown } | undefined;
    return !(d?.v === 1 && d.on === false);
  } catch {
    return true;
  }
}
