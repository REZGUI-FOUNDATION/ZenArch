// The parts that live only in memory, as the checks see them (P6-095): isolated plugins and adapters. Each one
// reports here while it runs, so a check never has to read the journal or knock on another program's door.
import type { Finding } from "./check.ts";

/** This many failed polls in a row and an adapter that had answered before counts as silent. */
export const SILENT_AFTER = 3;

export interface LivePart { finding(): Omit<Finding, "part"> }

export class LiveParts {
  readonly #parts = new Map<string, LivePart>();
  /** The newest line an agent wrote in its own transcript, when an adapter saw one. */
  agentSeenAt: Date | undefined;
  /** The newest entry of the audit log that a check saw, so a repair can say when entries are gone. */
  auditHead: { seq: number } | undefined;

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
  }
}

/** The polls of one adapter. A tool that never answered is not a fault: most people do not run every tool. */
export class Pulse implements LivePart {
  #answered = false;
  #failed = 0;

  ok(): void {
    this.#answered = true;
    this.#failed = 0;
  }

  fail(): void {
    this.#failed += 1;
  }

  finding(): Omit<Finding, "part"> {
    const evidence = { answeredBefore: this.#answered, failedPolls: this.#failed };
    if (!this.#answered || this.#failed === 0) return { state: "ok", evidence };
    return { state: this.#failed >= SILENT_AFTER ? "broken" : "weak", symptom: "adapter-silent", evidence };
  }
}
