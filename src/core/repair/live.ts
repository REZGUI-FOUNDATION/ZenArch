// The parts that live only in memory, as the checks see them (P6-095): isolated plugins and adapters. Each one
// reports here while it runs, so a check never has to read the journal or knock on another program's door.
import type { Finding } from "./check.ts";

/** This many failed polls in a row and an adapter that had answered before counts as silent. */
export const SILENT_AFTER = 3;
/** The slowest pace of a silent adapter: one poll in this many. With a poll every 30 s that is 2 minutes. */
export const SLOWEST = 4;

export interface LivePart {
  finding(): Omit<Finding, "part">;
  /** One clean start; rejects when the part does not stay up. */
  start?(): Promise<void>;
  /** Knock once now. */
  retry?(): Promise<void>;
}

/** How many sightings are kept: enough for a burst of lines in the grace minute of the sensors check. */
const SIGHTINGS = 64;

export class LiveParts {
  readonly #parts = new Map<string, LivePart>();
  /** The newest line an agent wrote in its own transcript, when an adapter saw one. */
  agentSeenAt: Date | undefined;
  /** The last sightings, oldest first, so a check can skip a line written a moment ago (its hook may not have run yet). */
  readonly #sightings: number[] = [];
  /** The newest entry of the audit log that a check saw, so a repair can say when entries are gone. */
  auditHead: { seq: number } | undefined;

  /** Told when a part fails for good, so the engine looks soon instead of at the next round. */
  onFault: (area: "plugin" | "adapter") => void = () => undefined;

  /** Report a part until the returned function is called. */
  add(part: string, live: LivePart): () => void {
    this.#parts.set(part, live);
    return () => {
      if (this.#parts.get(part) === live) this.#parts.delete(part);
    };
  }

  get(part: string): LivePart | undefined {
    return this.#parts.get(part);
  }

  findings(area: string): Finding[] {
    return [...this.#parts].filter(([part]) => part.startsWith(`${area}:`)).map(([part, live]) => ({ part, ...live.finding() }));
  }

  sawAgent(at: string | undefined): void {
    const ms = at === undefined ? Number.NaN : Date.parse(at);
    if (ms > (this.agentSeenAt?.getTime() ?? 0)) this.agentSeenAt = new Date(ms);
    if (Number.isNaN(ms) || this.#sightings.includes(ms)) return;
    this.#sightings.push(ms);
    this.#sightings.sort((a, b) => a - b);
    if (this.#sightings.length > SIGHTINGS) this.#sightings.shift();
  }

  /** The newest line an agent wrote at or before `cutoff` (ms), or undefined. */
  agentSeenBy(cutoff: number): number | undefined {
    for (let i = this.#sightings.length - 1; i >= 0; i--) if (this.#sightings[i]! <= cutoff) return this.#sightings[i];
    return undefined;
  }
}

/** The polls of one adapter. A tool that never answered is not a fault: most people do not run every tool. */
export class Pulse implements LivePart {
  #answered = false;
  #failed = 0;
  #skipped = 0;
  readonly retry: () => Promise<void>;
  readonly #onSilent: () => void;

  constructor(retry: () => Promise<void> = async () => undefined, onSilent: () => void = () => undefined) {
    this.retry = retry;
    this.#onSilent = onSilent;
  }

  ok(): void {
    this.#answered = true;
    this.#failed = 0;
  }

  fail(): void {
    this.#failed += 1;
    if (this.#answered && this.#failed === SILENT_AFTER) this.#onSilent();
  }

  /** True when this tick of the timer is left out: a tool that went silent is asked less often. One that never
   *  answered keeps the normal pace, so ZenArch sees it soon after it starts. */
  wait(): boolean {
    const every = !this.#answered || this.#failed < SILENT_AFTER ? 1 : Math.min(SLOWEST, 2 ** (this.#failed - SILENT_AFTER + 1));
    this.#skipped = (this.#skipped + 1) % every;
    return this.#skipped !== 0;
  }

  finding(): Omit<Finding, "part"> {
    const evidence = { answeredBefore: this.#answered, failedPolls: this.#failed, silent: this.#answered && this.#failed >= SILENT_AFTER };
    if (!this.#answered || this.#failed === 0) return { state: "ok", evidence };
    return { state: this.#failed >= SILENT_AFTER ? "broken" : "weak", symptom: "adapter-silent", evidence };
  }
}
