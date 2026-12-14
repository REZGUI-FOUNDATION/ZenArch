// The "Needs you" column: the human's single inbox (layout A). Sessions that wait, oldest first,
// then agents and companies whose approvals wait. Pure.
import type { NeedsYouItem, Sitrep } from "./api.ts";

export interface Ask {
  key: string;
  /** Project of a session, or the agent or company name. */
  who: string;
  /** Model or short session id; the company for an agent. */
  where?: string;
  reason: NeedsYouItem["reason"] | "approval" | "approvals";
  /** Number of approvals for a company line. */
  n?: number;
  /** Source and company of an agent or company line. */
  company?: string;
  tool?: string;
  message?: string;
  /** The session's item, to count its waiting time on. */
  item?: NeedsYouItem;
}

export function toAsks(s: Sitrep): Ask[] {
  const asks: Ask[] = s.needsYou.map((item) => {
    const ask: Ask = { key: `s:${item.session}`, who: item.project ?? item.session.slice(0, 8), where: item.session.slice(0, 8), reason: item.reason, item };
    if (item.tool !== undefined) ask.tool = item.tool;
    if (item.message !== undefined) ask.message = item.message;
    return ask;
  });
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

/** Everything that waits for the human: session asks plus every pending company approval. */
export function waitingCount(s: Sitrep): number {
  return askCount(toAsks(s));
}
