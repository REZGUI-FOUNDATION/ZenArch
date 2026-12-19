// The Daily Review in the cockpit (P2-082): the shape /api/review returns, and when to show it. It shows at the
// first opening of each local day; closing it remembers the day in this browser only. Pure except the storage pair.
import type { CompanyAgents, NeedsYouItem, QuotaCell, SitrepSession } from "./api.ts";

export interface ReviewDecision { at: string; tool: string; behavior: "allow" | "deny"; session?: string }
export interface ReviewRequest { id: string; tool: string; project?: string; since: string; waitingMs: number }
export interface DailyReview {
  day: string;
  from: string;
  to: string;
  needsYou: NeedsYouItem[];
  requests: ReviewRequest[];
  agents: CompanyAgents[];
  done: SitrepSession[];
  broken: SitrepSession[];
  secrets: { file: string; at: string }[];
  decisions: ReviewDecision[];
  quota: QuotaCell;
}

export const REVIEW_KEY = "zenarch.review.v1";

/** The local day of a date, YYYY-MM-DD, as the server names the review. */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Show the review when it was not closed today. */
export function reviewDue(seen: string | null, now: Date): boolean {
  return seen !== localDay(now);
}

export function parseReview(value: unknown): DailyReview | undefined {
  const r = (value as { review?: unknown } | null)?.review as Partial<DailyReview> | undefined;
  const lists = ["needsYou", "requests", "agents", "done", "broken", "secrets", "decisions"] as const;
  if (typeof r !== "object" || r === null || typeof r.day !== "string" || typeof r.quota !== "object") return undefined;
  return lists.every((k) => Array.isArray(r[k])) ? (r as DailyReview) : undefined;
}

/** When two sessions of the review share a project name, each gets its number in that project (1, 2…) so the lines differ (P6-163). */
export function sameNameMarks(items: readonly { session: string; project?: string }[]): Map<string, number> {
  const byName = new Map<string, string[]>();
  for (const x of items) {
    if (x.project === undefined) continue;
    const list = byName.get(x.project) ?? [];
    if (!list.includes(x.session)) list.push(x.session);
    byName.set(x.project, list);
  }
  const out = new Map<string, number>();
  for (const list of byName.values()) if (list.length > 1) list.forEach((s, i) => out.set(s, i + 1));
  return out;
}
