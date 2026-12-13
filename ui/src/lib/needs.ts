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
      if (a.needsYou && !a.ended) asks.push({ key: `a:${c.source}:${c.company}:${a.agent}`, who: a.name, where: company, reason: "approval" });
    }
    if (c.pendingApprovals > 0) asks.push({ key: `c:${c.source}:${c.company}`, who: company, reason: "approvals", n: c.pendingApprovals });
  }
  return asks;
}

/** Everything that waits for the human: session asks plus every pending company approval. */
export function waitingCount(s: Sitrep): number {
  return s.needsYou.length + s.agents.reduce((sum, c) => sum + c.pendingApprovals, 0);
}
