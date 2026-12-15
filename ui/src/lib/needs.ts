// The "Needs you" column: the human's single inbox (layout A). Sessions that wait, oldest first,
// then agents and companies whose approvals wait. Pure.
import type { HumanStep, NeedsYouItem, Sitrep } from "./api.ts";
import type { Decision } from "./decisions.ts";

export interface Ask {
  key: string;
  /** Project of a session, or the agent or company name. */
  who: string;
  /** Model or short session id; the company for an agent. */
  where?: string;
  reason: NeedsYouItem["reason"] | "approval" | "approvals" | "step";
  /** Number of approvals for a company line. */
  n?: number;
  /** Source and company of an agent or company line. */
  company?: string;
  tool?: string;
  message?: string;
  /** The session's item, to count its waiting time on. */
  item?: NeedsYouItem;
  /** A human step of a task (P3-053): answered on its card with Done or Can't do. */
  step?: HumanStep;
}

const isStep = (v: unknown): v is HumanStep => {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  return ["task", "title", "step", "text", "since"].every((k) => typeof o[k] === "string") && typeof o["waitingMs"] === "number" && typeof o["asked"] === "object" && o["asked"] !== null;
};

export function toAsks(s: Sitrep): Ask[] {
  const asks: Ask[] = s.needsYou.map((item) => {
    const ask: Ask = { key: `s:${item.session}`, who: item.project ?? item.session.slice(0, 8), where: item.session.slice(0, 8), reason: item.reason, item };
    if (item.tool !== undefined) ask.tool = item.tool;
    if (item.message !== undefined) ask.message = item.message;
    return ask;
  });
  for (const step of (s.humanSteps ?? []).filter(isStep)) {
    const ask: Ask = { key: `h:${step.task}:${step.step}`, who: step.title, reason: "step", message: step.text, step };
    if (step.asked.kind !== "human") ask.where = (step.asked.id ?? step.asked.kind).slice(0, 8); // the lead that asked
    asks.push(ask);
  }
  for (const c of s.agents) {
    const company = c.companyName ?? c.company;
    for (const a of c.agents) {
      if (a.needsYou && !a.ended) asks.push({ key: `a:${c.source}:${c.company}:${a.agent}`, who: a.name, where: company, reason: "approval", company: `${c.source}:${c.company}` });
    }
    if (c.pendingApprovals > 0) asks.push({ key: `c:${c.source}:${c.company}`, who: company, reason: "approvals", n: c.pendingApprovals, company: `${c.source}:${c.company}` });
  }
  return asks;
}

/**
 * How many things wait in a list of asks: one per session, a company line counts its approvals, and an
 * agent that waits for approval is already one of its company's approvals (counted alone only without that line).
 * The header, the Needs you tile and the Needs you panel all count with this (P1-081).
 */
export function askCount(asks: readonly Ask[]): number {
  const companies = new Set(asks.filter((a) => a.reason === "approvals").map((a) => a.company));
  return asks.reduce((n, a) => {
    if (a.reason === "approvals") return n + (a.n ?? 0);
    if (a.reason === "approval" && companies.has(a.company)) return n;
    return n + 1;
  }, 0);
}

/** The asks without a session's plain permission line when that request already has a decision card (P2-013). */
export function withoutCarded(asks: readonly Ask[], decisions: readonly Decision[]): Ask[] {
  const carded = new Set(decisions.map((d) => d.session));
  return asks.filter((a) => !(a.reason === "permission" && carded.has(a.item?.session)));
}

/** Everything that waits for the human: session asks, every pending company approval and every decision card. */
export function waitingCount(s: Sitrep, decisions: readonly Decision[] = []): number {
  return askCount(withoutCarded(toAsks(s), decisions)) + decisions.length;
}
