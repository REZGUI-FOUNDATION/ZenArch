// An unknown fault goes to the lead session (P6-101, design docs/design/P6-090-self-repair.md, part 6), only after the
// human saw the exact text and said yes. There is no way alone, in no mode. It goes the way of every other task: a
// task, the hand-off to a live session the human marked as lead, and that session's report. ZenArch starts no session
// and no model for it. The text holds codes, numbers and short words, and passes the send gate. With no lead there is
// nothing to offer, and the view says why.
import { existsSync } from "node:fs";
import path from "node:path";

import { evaluate } from "../../sensors/policy-engine.mjs";
import { loadPolicySettings } from "../../sensors/policy-settings.mjs";
import { redact } from "../../sensors/secrets.mjs";
import { AuditLog } from "../audit.ts";
import { isLive, readLink } from "../chat.ts";
import type { Source } from "../control.ts";
import { activeDelegation } from "../delegations.ts";
import { readHalt } from "../halt.ts";
import { readLeads } from "../leads.ts";
import { leadSlots } from "../limits.ts";
import { resolveInside } from "../paths.ts";
import { readReceipts } from "../receipts.ts";
import { requestAction } from "../request-action.ts";
import { auditHeld, gateText } from "../send-gate.ts";
import { DESTINATIONS } from "../sensitivity.ts";
import { areaOf } from "./check.ts";
import type { Evidence, Symptom } from "./check.ts";
import type { RepairEngine, UnknownFault } from "./engine.ts";
import type { IncidentHistory } from "./history.ts";
import { addRepair, learnedView, loadLearned, proposalIn, repairId, saveLearned } from "./learned.ts";
import type { Ask, LearnedDoc, LearnedView } from "./learned.ts";
import { moment } from "./lessons.ts";
import { actorOf, shaOf } from "./share.ts";
import { CAUSES, platform, stepsFor } from "./shared.ts";

/** "Not now" keeps quiet about this fault for a day. */
export const LATER_MS = 86_400_000;
const POLL_MS = 10_000;
const SHOWN_ANSWER = 8000;
/** A path in any common shape. The text is made of codes, so a hit means a mistake here, and nothing is sent. */
const PATH = /\\|[A-Za-z]:\/|(^|[\s"'=(])~?\/[A-Za-z]/m;

export class UnknownRefused extends Error {
  override name = "UnknownRefused";
}

/** Why nothing can be asked now. `no-lead`: no session is marked as lead. `not-live`: none of them is connected. `busy`: the lead cap is reached. */
export type HelpWaits = "no-lead" | "not-live" | "busy" | "stopped" | null;
export interface UnknownView {
  faults: { part: string; symptom: Symptom; evidence: Evidence; since: string; why: UnknownFault["why"]; text: string; sha256: string }[];
  /**
   * The sessions the human may choose, by id, with the name of their folder only. `canReport: false`: the policy stops
   * the report of this session until the human lets it (docs/autonomy.md), so no answer can come back by itself.
   */
  leads: { id: string; project: string; canReport: boolean }[];
  waits: HelpWaits;
  /** Newest first. */
  asks: Ask[];
  learned: LearnedView[];
  /** The record cannot be read: nothing is asked and nothing learned is used. */
  damaged: boolean;
}

const keyOf = (f: UnknownFault): string => `${f.part.part}/${f.part.symptom}`;

/** The exact text for the lead. Codes, numbers and short words only. Pure. */
export function faultText(f: UnknownFault, tried: readonly { remedy: string | null; steps: { step: string }[]; result: string }[], version: string): string {
  const p = f.part;
  const on = platform();
  const steps = stepsFor(areaOf(p.part));
  const seen = Object.entries(p.evidence).map(([k, v]) => `${k}=${String(v)}`).join(", ");
  return [
    "ZenArch wrote this about a fault in ZenArch itself that it cannot repair. The human read it and said yes to sending it.",
    "",
    `Part: ${p.part}. State: ${p.state}. Symptom: ${p.symptom}. Since: ${p.since}.`,
    `What the check saw: ${seen === "" ? "nothing more" : seen}.`,
    `ZenArch ${version} on ${on.os}, Node ${on.node}.`,
    f.why === "no-remedy" ? "No repair of ZenArch matches this fault." : "Every repair ZenArch knows for this fault was tried, and the fault is still there or came back.",
    ...tried.map((t) => `- ${t.remedy}: ${t.steps.map((s) => s.step).join(", then ")}: ${t.result}`),
    "",
    "Please find the cause. Only look: change nothing and repair nothing yourself. Then report in plain words.",
    ...(steps.length === 0 ? ["ZenArch has no step for this part, so your words are the answer."] : [
      "If the steps below could cure it, add exactly one block like this to the report, with names from the lists only:",
      "```json",
      '{ "cause": "a cause", "steps": ["a step"] }',
      "```",
      `Steps, one to five, in order: ${steps.join(", ")}.`,
      `Causes: ${[...CAUSES].sort().join(", ")}.`,
      "ZenArch checks the block and shows it to the human. Nothing runs without their yes.",
    ]),
  ].join("\n");
}

export class UnknownFaults {
  readonly #home: string;
  readonly #engine: RepairEngine;
  readonly #history: IncidentHistory;
  readonly #now: () => Date;
  #timer: NodeJS.Timeout | undefined;
  onChange: () => void = () => undefined;

  constructor(home: string, engine: RepairEngine, history: IncidentHistory, now: () => Date = () => new Date()) {
    this.#home = home;
    this.#engine = engine;
    this.#history = history;
    this.#now = now;
    engine.onAnswer = (r, yes) => this.#answered(r.id, yes);
  }

  /** Look for answers at a slow pace. It reads one small file when nothing was asked. */
  start(everyMs: number = POLL_MS): void {
    this.#timer ??= setInterval(() => this.tick(), everyMs).unref();
  }
  stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
  }

  view(): UnknownView {
    let d: LearnedDoc;
    try {
      d = loadLearned(this.#home);
    } catch {
      return { faults: [], leads: [], waits: null, asks: [], learned: [], damaged: true };
    }
    const leads = this.#leads();
    const now = this.#now().getTime();
    const open = this.#engine.unknown().filter((f) => !(Date.parse(d.later[keyOf(f)] ?? "") > now) && !d.asks.some((a) => a.state === "sent" && a.part === f.part.part));
    const faults = open.map((f) => {
      const text = this.#text(f);
      return { part: f.part.part, symptom: f.part.symptom!, evidence: f.part.evidence, since: f.part.since, why: f.why, text, sha256: shaOf(text) };
    });
    return { faults, leads: leads.live, waits: this.#waits(leads), asks: [...d.asks].reverse(), learned: learnedView(this.#home), damaged: false };
  }

  /** The human read the text (`sha256`) and chose a lead: one task, handed over. */
  async send(source: Source, part: string, sha256: string, lead: string): Promise<string> {
    const at = this.#now();
    const audit = new AuditLog(this.#home);
    const refuse = (why: string): never => {
      audit.append({ actor: actorOf(source), action: "repair.unknown.refused", target: part, detail: { why } }, { at });
      throw new UnknownRefused(why);
    };
    if (source.kind !== "human") refuse("only the human sends a fault to a lead");
    const d = loadLearned(this.#home); // a damaged document throws here, before anything is sent
    const fault = this.#engine.unknown().find((f) => f.part.part === part);
    if (fault === undefined) return refuse("this fault is not there any more");
    if (d.asks.some((a) => a.state === "sent" && a.part === part)) refuse("a lead has this fault already");
    const text = this.#text(fault);
    if (shaOf(text) !== sha256) refuse("the text changed since you read it");
    const leads = this.#leads();
    const waits = this.#waits(leads);
    if (waits !== null) refuse({ "no-lead": "no session is marked as a lead", "not-live": "no marked lead is connected", busy: "the lead cap is reached", stopped: "everything is stopped" }[waits]);
    if (!leads.live.some((l) => l.id === lead)) refuse("this session is not a connected lead");
    const to = DESTINATIONS["agent-session"]!;
    const gated = gateText(text, "status", to);
    if (gated.held !== undefined) auditHeld(this.#home, to, gated.held, { part }, at);
    if (gated.held !== undefined || PATH.test(text)) refuse("the text holds something that must not leave");

    const ctx = { home: this.#home, now: at };
    const made = await requestAction({ kind: "task.create", params: { title: `Find the cause: ${part} (${fault.part.symptom})`, goal: text }, source }, ctx);
    if (made.outcome !== "done") return refuse(made.why);
    const task = (made.result as { id: string }).id;
    // Written before the hand-off: a crash in between leaves a question that ends by itself, never an unknown answer.
    d.asks.push({ task, part, symptom: fault.part.symptom!, evidence: fault.part.evidence, at: at.toISOString(), lead, text, state: "sent", answer: null, why: null, repair: null });
    saveLearned(this.#home, d);
    const handed = await requestAction({ kind: "task.handoff", target: task, params: { to: "live", session: lead }, source }, ctx);
    if (handed.outcome !== "done") {
      const now = loadLearned(this.#home);
      saveLearned(this.#home, { ...now, asks: now.asks.filter((a) => a.task !== task) });
      await requestAction({ kind: "task.move", target: task, params: { status: "cancelled" }, source }, ctx);
      return refuse(handed.why);
    }
    audit.append({ actor: actorOf(source), action: "repair.unknown.sent", target: part, detail: { task, lead } }, { at });
    return task;
  }

  /** Not now: quiet about this fault for a day. */
  later(source: Source, part: string): void {
    this.#humanOnly(source, "later");
    const f = this.#engine.unknown().find((x) => x.part.part === part);
    if (f === undefined) throw new UnknownRefused("this fault is not there any more");
    const d = loadLearned(this.#home);
    const at = this.#now();
    new AuditLog(this.#home).append({ actor: actorOf(source), action: "repair.unknown.later", target: part }, { at });
    const later = Object.fromEntries(Object.entries(d.later).filter(([, until]) => Date.parse(until) > at.getTime()));
    saveLearned(this.#home, { ...d, later: { ...later, [keyOf(f)]: new Date(at.getTime() + LATER_MS).toISOString() } });
  }

  /** The human takes back a learned repair. Its lesson stays unused: no repair has its id any more. */
  forget(source: Source, id: string): void {
    this.#humanOnly(source, "forget");
    const d = loadLearned(this.#home);
    if (!d.repairs.some((r) => repairId(r) === id)) throw new UnknownRefused("there is no learned repair with this id");
    new AuditLog(this.#home).append({ actor: actorOf(source), action: "repair.learned.forget", target: id }, { at: this.#now() });
    saveLearned(this.#home, drop(d, id));
  }

  /** Read the answers that came. Never throws: what cannot be read now is read at the next turn. */
  tick(): void {
    try {
      const open = loadLearned(this.#home).asks.filter((a) => a.state === "sent");
      for (const a of open) this.#look(a);
    } catch {
      // silent: a damaged document or a busy file
    }
  }

  #look(ask: Ask): void {
    // The receipt is written by ZenArch, from the report of the session that holds the task and of no other.
    const claim = existsSync(resolveInside(this.#home, `reports/${ask.task}.md`)) ? readReceipts(this.#home).receipts.findLast((r) => r.task === ask.task && r.action === "task.report")?.claim : undefined;
    if (claim === undefined) {
      if (activeDelegation(this.#home, ask.task) === undefined) this.#close(ask, { state: "ended", why: "the lead stopped without an answer" });
      return;
    }
    const said = claim.report === undefined ? claim.summary : `${claim.summary}\n\n${claim.report}`;
    const answer = redact(said).text.slice(0, SHOWN_ANSWER);
    const found = proposalIn(claim.report ?? claim.summary, ask, this.#engine.remedies);
    const d = loadLearned(this.#home);
    if ("why" in found || !addRepair(d, found.core, this.#now())) return this.#close(ask, { state: "text", answer, why: "why" in found ? found.why : "there are too many learned repairs: forget one first" });
    this.#close(ask, { state: "proposed", answer, repair: found.remedy.id }, d);
    void this.#engine.offer(ask.part);
  }

  #close(ask: Ask, end: Partial<Ask>, d: LearnedDoc = loadLearned(this.#home)): void {
    new AuditLog(this.#home).append({ actor: "zenarch", action: "repair.unknown.answer", target: ask.part, detail: { task: ask.task, state: end.state, ...(end.repair === undefined ? {} : { repair: end.repair }) } }, { at: this.#now() });
    saveLearned(this.#home, { ...d, asks: d.asks.map((a) => (a.task === ask.task ? { ...a, ...end } : a)) });
    this.onChange();
  }

  /** The human answered a repair that asked. A yes keeps a learned one, a no takes it away. */
  #answered(id: string, yes: boolean): void {
    try {
      const d = loadLearned(this.#home);
      if (!d.repairs.some((r) => repairId(r) === id && !r.kept)) return;
      const asks = d.asks.map((a): Ask => (a.repair === id && a.state === "proposed" ? { ...a, state: yes ? "kept" : "declined" } : a));
      saveLearned(this.#home, yes ? { ...d, asks, repairs: d.repairs.map((r) => (repairId(r) === id ? { ...r, kept: true } : r)) } : { ...drop(d, id), asks });
    } catch {
      // silent: the yes itself is in the audit log; the repair asks again next time
    }
  }

  #humanOnly(source: Source, op: string): void {
    if (source.kind === "human") return;
    const why = "only the human answers for an unknown fault";
    new AuditLog(this.#home).append({ actor: actorOf(source), action: "repair.unknown.refused", detail: { op, why } }, { at: this.#now() });
    throw new UnknownRefused(why);
  }

  #text(f: UnknownFault): string {
    const tried = this.#history.recent(200).filter((i) => i.part === f.part.part && i.symptom === f.part.symptom && i.steps.length > 0).slice(0, 5);
    return faultText(f, tried, moment(this.#now()).version);
  }

  #leads(): { marked: number; live: UnknownView["leads"] } {
    let ids: string[] = [];
    try {
      ids = Object.keys(readLeads(this.#home)).filter((id) => id.startsWith("session:"));
    } catch {
      // silent: a damaged list: no session may lead
    }
    const live = ids.filter((id) => isLive(this.#home, id.slice("session:".length)));
    return { marked: ids.length, live: live.map((id) => ({ id, project: path.win32.basename(readLink(this.#home, id.slice("session:".length))?.cwd ?? ""), canReport: this.#canReport(id.slice("session:".length)) })) };
  }

  /** What the policy says today about the report of this session. It is asked again when the report comes. */
  #canReport(session: string): boolean {
    const { settings, damaged } = loadPolicySettings(this.#home, this.#now());
    return damaged.length === 0 && evaluate({ source: "agent", agent: session, trusted: false, mode: "normal", tool: "mcp__zenarch__task_report", input: {}, data: this.#home }, settings).decision === "allow";
  }

  #waits(leads: { marked: number; live: readonly unknown[] }): HelpWaits {
    if (readHalt(this.#home).halted) return "stopped";
    if (leads.marked === 0) return "no-lead";
    if (leads.live.length === 0) return "not-live";
    try {
      return leadSlots(this.#home).free > 0 ? null : "busy";
    } catch {
      return "busy";
    }
  }
}

const drop = (d: LearnedDoc, id: string): LearnedDoc => ({ ...d, repairs: d.repairs.filter((r) => repairId(r) !== id) });
