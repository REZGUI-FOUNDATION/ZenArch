// The repair engine (P6-096, design docs/design/P6-090-self-repair.md, part 3). For each part that a check finds
// unsound: diagnose, act, verify with the same independent check, and roll back when the check still sees the
// fault. One remedy at a time, three tries in ten minutes for a part, then it is set aside and the human is told.
// Acting goes through `requestAction` with the source `automation:repair`, so the emergency stop, the policy engine
// and the audit log see every repair above level 0. A remedy never judges itself: only the check does.
import { checkEnvelope } from "../actions.ts";
import type { Source } from "../control.ts";
import { requestAction } from "../request-action.ts";
import type { ActionOutcome } from "../request-action.ts";
import { areaOf, AREAS, ROUND_MS } from "./check.ts";
import type { Area, CheckContext, Health, PartState } from "./check.ts";
import { newIncident, writeIncident } from "./incident.ts";
import type { Incident, IncidentResult } from "./incident.ts";
import { decideRepair, levelOf, REPAIR_SOURCE } from "./levels.ts";
import type { RepairLevel } from "./levels.ts";
import { inOrder } from "./learning.ts";
import { recordOutcome, scoreOf } from "./lessons.ts";
import { diagnose, REMEDIES } from "./remedies.ts";
import type { Origin, Remedy } from "./remedies.ts";
import { STEP_FUNCTIONS } from "./steps.ts";
import type { Step, Undo } from "./steps.ts";

export const MAX_TRIES = 3;
export const WINDOW_MS = 10 * 60_000;
/** A fault must still be there after this long before anything changes: a write in progress is not damage. */
const CONFIRM_MS = 500;
const SIGNAL_MS = 1000;

interface Memory {
  incident: string;
  symptom: string;
  count: number;
  /** Remedies already used up in this incident. */
  used: Set<string>;
  waiting?: Remedy;
  /** What was already written for this incident, so a round does not repeat it. */
  said: Set<string>;
  last?: IncidentResult;
}
export interface PartView extends PartState {
  repair: "none" | "waiting" | "set-aside";
  /** The remedy that waits for the human, with its level. */
  waits?: { remedy: string; cause: string; level: RepairLevel; origin: "core" | Origin };
}
export interface EngineOptions {
  remedies?: readonly Remedy[];
  steps?: Readonly<Record<string, Step>>;
  /** The shared repairs that are on now (P6-102). Read at each use, so turning one off counts at once. */
  shared?: () => readonly Remedy[];
  /** The repairs this PC learned from an unknown fault (P6-101). They ask, as the shared ones do. */
  local?: () => readonly Remedy[];
  confirmMs?: number;
}

/** A fault ZenArch has no answer to (P6-101): nothing it knows matches, or nothing it knew helped. */
export interface UnknownFault { part: PartState; why: "no-remedy" | "not-cured" }

/** The check itself failed, so it says nothing about the part. */
const blind = (p: PartState): boolean => p.symptom === "check-failed" || p.symptom === "check-slow";

type Try = { result: IncidentResult; steps: Incident["steps"]; after: Incident["after"] };

export class RepairEngine {
  readonly #ctx: CheckContext;
  readonly #health: Health;
  readonly #own: readonly Remedy[];
  readonly #shared: () => readonly Remedy[];
  readonly #local: () => readonly Remedy[];
  readonly #steps: Readonly<Record<string, Step>>;
  readonly #confirmMs: number;
  readonly #memory = new Map<string, Memory>();
  /** When each part was last repaired, kept after it is sound: a loop of faults must end. */
  readonly #tries = new Map<string, number[]>();
  readonly #aside = new Set<string>();
  #running: Promise<unknown> = Promise.resolve();
  #timer: NodeJS.Timeout | undefined;
  readonly #signals = new Map<Area, NodeJS.Timeout>();
  /** Called with each record as it is written, and after each round: the page follows this (P6-099). Must not throw. */
  onRecord: (data: Incident, at: Date) => void = () => undefined;
  onRound: () => void = () => undefined;
  /** The human answered a repair that is not the core's own, before it runs. Must not throw. */
  onAnswer: (remedy: Remedy, yes: boolean) => void = () => undefined;

  constructor(ctx: CheckContext, health: Health, options: EngineOptions = {}) {
    this.#ctx = ctx;
    this.#health = health;
    this.#own = options.remedies ?? REMEDIES;
    this.#shared = options.shared ?? (() => []);
    this.#local = options.local ?? (() => []);
    this.#steps = options.steps ?? STEP_FUNCTIONS;
    this.#confirmMs = options.confirmMs ?? CONFIRM_MS;
  }

  /** In the order of the tries: our own cures, those learned here, the shared ones, and last what only tells. With one id, the first wins. */
  get remedies(): readonly Remedy[] {
    const ids = new Set(this.#own.map((r) => r.id));
    const cures = this.#own.filter((r) => r.steps.length > 0);
    const local = this.#local().filter((r) => !ids.has(r.id));
    for (const r of local) ids.add(r.id);
    return [...cures, ...local, ...this.#shared().filter((r) => !ids.has(r.id)), ...this.#own.filter((r) => r.steps.length === 0)];
  }

  /** The remedy that waits, unless the human turned it off or forgot it meanwhile. */
  #waits(m: Memory | undefined): Remedy | undefined {
    const r = m?.waiting;
    return r === undefined || r.origin === undefined || [...this.#own, ...this.#local(), ...this.#shared()].some((x) => x.id === r.id) ? r : undefined;
  }

  /**
   * The faults ZenArch has no answer to. One that nothing matches must last for a whole round first: a clock a little
   * behind or one missed answer passes by itself. Not one the human refused to repair, by a no or by a rule.
   */
  unknown(): UnknownFault[] {
    const now = this.#ctx.now().getTime();
    const remedies = this.remedies;
    return this.#health.current().flatMap((part): UnknownFault[] => {
      if (part.state === "ok" || part.symptom === undefined) return [];
      const m = this.#memory.get(part.part);
      if (this.#aside.has(part.part)) return m?.last === "declined" || (m?.last === "set-aside" && m.count === 0) ? [] : [{ part, why: "not-cured" }];
      return diagnose(part, remedies).length === 0 && now - Date.parse(part.since) >= ROUND_MS ? [{ part, why: "no-remedy" }] : [];
    });
  }

  /** There is a new repair for this part: it leaves "set aside", and what was already tried in this incident is not tried again. */
  offer(part: string): Promise<PartView[]> {
    this.#aside.delete(part);
    this.#tries.delete(part);
    return this.round([areaOf(part) as Area]);
  }

  /** Check every part now and repair what may be repaired, then again at a slow pace until `stop`. */
  start(everyMs: number = ROUND_MS): Promise<PartView[]> {
    this.#timer ??= setInterval(() => void this.round(), everyMs).unref();
    return this.round();
  }

  stop(): void {
    clearInterval(this.#timer);
    for (const t of this.#signals.values()) clearTimeout(t);
    this.#signals.clear();
    this.#timer = undefined;
  }

  /** Something failed here: look soon. Many signals in a moment make one round. */
  signal(area: Area): void {
    if (this.#timer === undefined || this.#signals.has(area)) return;
    this.#signals.set(area, setTimeout(() => {
      this.#signals.delete(area);
      void this.round([area]);
    }, SIGNAL_MS).unref());
  }

  /** One round, after the one that runs now. Never throws. */
  round(areas: readonly Area[] = AREAS): Promise<PartView[]> {
    return this.#queue(async () => {
      for (const area of areas) {
        const parts = await this.#health.run([area]);
        if (parts.some(blind)) continue; // the check could not look: nothing is known, so nothing changes
        const unsound = new Set(parts.filter((p) => p.state !== "ok").map((p) => p.part));
        for (const part of this.#memory.keys()) if (areaOf(part) === area && !unsound.has(part)) this.#memory.delete(part);
        for (const p of parts) if (unsound.has(p.part)) await this.#repair(p);
      }
      return this.state();
    });
  }

  /** Each part as it was last seen, and what its repair is doing. Runs nothing. */
  state(): PartView[] {
    return this.#health.current().map((p) => {
      const waits = this.#waits(this.#memory.get(p.part));
      if (p.state === "ok") return { ...p, repair: "none" };
      if (waits !== undefined) return { ...p, repair: "waiting", waits: { remedy: waits.id, cause: waits.cause, level: levelOf(waits.steps), origin: waits.origin ?? "core" } };
      return { ...p, repair: this.#aside.has(p.part) ? "set-aside" : "none" };
    });
  }

  /** The human's answer to a repair that asked. The remedy id must be the one that waits; `false` when it does not any more. */
  answer(part: string, remedy: string, yes: boolean, source: Source): Promise<IncidentResult | false> {
    if (source.kind !== "human") throw new Error("only the human answers a repair");
    return this.#queue(async () => {
      const m = this.#memory.get(part);
      const r = this.#waits(m);
      if (m === undefined || r === undefined || r.id !== remedy) return false;
      const p = await this.#look(part);
      if (p === undefined || p.state === "ok" || p.symptom !== m.symptom) return false;
      delete m.waiting;
      if (r.origin !== undefined) this.onAnswer(r, yes);
      if (yes) await this.#try(p, m, r, source);
      else {
        m.used.add(r.id);
        this.#write(p, m, r, { result: "declined", steps: [], after: null }, "no", "human", 0);
        this.#aside.add(part);
      }
      return m.last ?? false;
    });
  }

  /** The human asks to try again: the part leaves "set aside" with a clean count. */
  retry(part: string, source: Source): Promise<PartView[]> {
    if (source.kind !== "human") throw new Error("only the human brings a part back");
    this.#aside.delete(part);
    this.#tries.delete(part);
    this.#memory.delete(part);
    return this.round([areaOf(part) as Area]);
  }

  #queue<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#running.then(work).finally(() => this.onRound());
    // silent: the error goes to the caller through `next`; this copy only keeps the queue going
    this.#running = next.catch(() => undefined);
    return next;
  }

  async #repair(first: PartState): Promise<void> {
    let p: PartState | undefined = first;
    while (p !== undefined && p.state !== "ok" && p.symptom !== undefined) {
      let m = this.#memory.get(p.part);
      if (m === undefined || m.symptom !== p.symptom) {
        m = { incident: newIncident(), symptom: p.symptom, count: 0, used: new Set(), said: new Set() };
        this.#memory.set(p.part, m);
      }
      if (m.waiting !== undefined && this.#waits(m) === undefined) delete m.waiting;
      if (this.#aside.has(p.part) || m.waiting !== undefined) return;
      const all = inOrder(diagnose(p, this.remedies), scoreOf(this.#ctx.home, this.#ctx.now()));
      const r = all.find((x) => !m.used.has(x.id));
      if (all.length === 0) {
        // An unknown fault (P6-101): one record once it lasts, and the card offers to ask the lead session.
        if (!m.said.has("unknown") && this.unknown().some((u) => u.part.part === first.part)) {
          this.#write(p, m, undefined, { result: "told", steps: [], after: null }, "no", "no-remedy", 0);
          m.said.add("unknown");
        }
        return;
      }
      if (r === undefined) return this.#setAside(p, m, "remedies");
      if (r.steps.length === 0) {
        if (!m.said.has("told")) this.#write(p, m, r, { result: "told", steps: [], after: null }, "no", null, 0);
        m.said.add("told");
        return;
      }
      if (this.#recent(p.part).length >= MAX_TRIES) return this.#setAside(p, m, "tries");
      const before: PartState = p;
      await new Promise((resolve) => setTimeout(resolve, this.#confirmMs));
      p = await this.#look(before.part);
      if (p === undefined || p.state === "ok" || p.symptom !== before.symptom) continue;
      if (!(await this.#try(p, m, r, REPAIR_SOURCE))) return;
      p = await this.#look(before.part);
    }
  }

  /**
   * The part as its check sees it now. A check that could not look is never good news: it is returned instead of
   * the part. A part that is not listed is sound only for a control document; a plugin or an adapter is then gone.
   */
  async #look(part: string): Promise<PartState | undefined> {
    const parts = await this.#health.run([areaOf(part) as Area]);
    return parts.find((x) => x.part === part) ?? parts.find(blind);
  }

  /** One try. True when the next remedy may follow now. */
  async #try(p: PartState, m: Memory, r: Remedy, source: Source): Promise<boolean> {
    const level = levelOf(r.steps);
    const allowed = source.kind === "human" ? "human" : "alone";
    // A step that writes a copy first would fail on a full disk, and fill it more.
    if (level >= 2 && this.#health.current().some((x) => x.symptom === "disk-full")) return this.#hold(p, m, r, "refused", "disk");
    const t0 = performance.now();
    const ms = () => Math.round(performance.now() - t0);
    let done: Try | undefined;
    const run = async (): Promise<IncidentResult> => {
      m.count += 1;
      this.#tries.set(p.part, [...this.#recent(p.part), this.#ctx.now().getTime()]);
      this.#write(p, m, r, { result: "started", steps: [], after: null }, allowed, null, 0);
      done = await this.#act(p, r);
      return done.result;
    };
    let out: ActionOutcome;
    try {
      // Level 0 only looks or tries again, so it needs no permission and also works while everything is stopped.
      out = level === 0 && r.origin === undefined ? { outcome: "done", rule: "level-0", result: await run() }
        : await this.#request(p, r, source, run);
    } catch {
      // The audit log cannot take the line, so nothing ran. Its own repair comes first, then this one again.
      return this.#hold(p, m, r, "refused", "audit");
    }
    if (done !== undefined) {
      this.#write(p, m, r, done, allowed, out.rule, ms());
      m.used.add(r.id);
      // Only what the check measured is a lesson: a check that could not look says nothing about the remedy.
      if (done.after?.symptom !== "check-failed" && done.after?.symptom !== "check-slow") recordOutcome(this.#ctx.home, p.symptom!, r, done.result === "repaired", this.#ctx.now());
      if (done.result === "repaired") this.#memory.delete(p.part); // the same fault later is a new incident
      return done.result !== "repaired";
    }
    if (out.outcome === "asks") {
      m.waiting = r;
      return this.#hold(p, m, r, "asked", out.rule);
    }
    // A stop or damaged settings pass: the next round tries again. Any other refusal is the human's rule.
    if (out.rule !== "halt" && out.rule !== "settings") m.used.add(r.id);
    return this.#hold(p, m, r, "refused", out.rule);
  }

  /**
   * Every repair goes through `requestAction`, which writes the audit line first. The repair of the audit log cannot:
   * the line has nowhere to go. It takes the same decision, and the first entry of the new segment is its line.
   */
  async #request(p: PartState, r: Remedy, source: Source, run: () => Promise<IncidentResult>): Promise<ActionOutcome> {
    const action = { kind: "repair.run", target: p.part, params: { remedy: r.id, steps: r.steps, symptom: p.symptom, ...(r.origin === undefined ? {} : { origin: r.origin }) }, source };
    if (p.part !== "audit") return requestAction(action, { home: this.#ctx.home, now: this.#ctx.now(), handlers: { "repair.run": run } });
    const envelope = checkEnvelope(action);
    if ("error" in envelope || r.steps.length !== 1 || r.steps[0] !== "audit.segment") return { outcome: "refused", rule: "params", why: "only a new segment repairs the audit log" };
    const verdict = decideRepair(this.#ctx.home, envelope, this.#ctx.now());
    if (verdict.decision !== "allow") return { outcome: verdict.decision === "ask" ? "asks" : "refused", rule: verdict.rule, why: verdict.why };
    return { outcome: "done", rule: verdict.rule, result: await run() };
  }

  /** Run the steps, verify, and put back what changed unless the check says the part is sound. */
  async #act(p: PartState, r: Remedy): Promise<Try> {
    const undo: Undo[] = [];
    const steps: Incident["steps"] = [];
    let after: Incident["after"] = null;
    for (const name of r.steps) {
      const t0 = performance.now();
      let ok = false;
      try {
        undo.push(await this.#steps[name]!({ ...this.#ctx, part: p.part }));
        ok = true;
      } catch {
        // silent: the next lines put back what the earlier steps changed
      }
      steps.push({ step: name, ok, ms: Math.round(performance.now() - t0) });
      if (!ok) break;
    }
    if (steps.every((s) => s.ok)) {
      const now = await this.#look(p.part);
      after = now === undefined && areaOf(p.part) !== "control" ? { state: "broken", symptom: null } : { state: now?.state ?? "ok", symptom: now?.symptom ?? null };
      if (after.state === "ok") return { result: "repaired", steps, after };
    }
    let result: IncidentResult = "rolled-back";
    for (const back of undo.reverse()) {
      try {
        await back();
      } catch {
        result = "rollback-failed";
      }
    }
    return { result, steps, after };
  }

  #recent(part: string): number[] {
    const now = this.#ctx.now().getTime();
    // A clock that went back must not hold a part for ever.
    return (this.#tries.get(part) ?? []).filter((t) => t <= now && now - t < WINDOW_MS);
  }

  #setAside(p: PartState, m: Memory, rule: string): void {
    this.#aside.add(p.part);
    this.#write(p, m, undefined, { result: "set-aside", steps: [], after: null }, "no", rule, 0);
  }

  /** Nothing ran. Say it once per incident, and stop here for this round. */
  #hold(p: PartState, m: Memory, r: Remedy, result: "asked" | "refused", rule: string): false {
    const key = `${result}/${r.id}/${rule}`;
    if (!m.said.has(key)) this.#write(p, m, r, { result, steps: [], after: null }, "no", rule, 0);
    m.said.add(key);
    return false;
  }

  #write(p: PartState, m: Memory, r: Remedy | undefined, t: Try, allowed: Incident["allowed"], rule: string | null, ms: number): void {
    m.last = t.result;
    const at = this.#ctx.now();
    const data: Incident = {
      v: 1, incident: m.incident, try: m.count, part: p.part, state: p.state, symptom: p.symptom!, evidence: p.evidence,
      cause: r?.cause ?? "not-cured", remedy: r?.id ?? null, steps: t.steps, level: r === undefined || r.steps.length === 0 ? null : levelOf(r.steps),
      result: t.result, allowed, rule, after: t.after, ms,
    };
    writeIncident(this.#ctx.home, data, at);
    this.onRecord(data, at);
  }
}
