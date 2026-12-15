// The Daily Review (P2-080, P2-081): five short sections built from the journal (through the situation report)
// and the audit log, with no model. What waits for you, what was done, what did not go well, your decisions,
// the quota. An empty section says so. It covers yesterday and today so far, in local time. The review keeps
// structured items, so the cockpit can show them in the human's language; the Markdown is in English.
// Pure: the report and the audit entries come in as arguments.
import type { CompanyAgents } from "./agents.ts";
import type { AuditEntry } from "./audit.ts";
import type { NeedsYouItem } from "./needs-you.ts";
import type { SecretWritten } from "./secrets-written.ts";
import type { QuotaCell, Sitrep, SitrepDecision, SitrepSession } from "./sitrep.ts";
import { broke, brokenLines, changed, quota, section, waitingLines } from "./wake-brief.ts";

export interface ReviewDecision { at: string; tool: string; behavior: "allow" | "deny"; session?: string }

export interface DailyReview {
  /** The local day of the review, YYYY-MM-DD. */
  day: string;
  from: string;
  to: string;
  needsYou: NeedsYouItem[];
  requests: SitrepDecision[];
  /** Agent companies with an approval waiting, unreachable, or with a stuck agent. */
  agents: CompanyAgents[];
  /** Sessions that worked in the window. */
  done: SitrepSession[];
  /** Live sessions that are blocked or had failed tool calls. */
  broken: SitrepSession[];
  secrets: SecretWritten[];
  decisions: ReviewDecision[];
  quota: QuotaCell;
}

function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** From local midnight at the start of yesterday to now. */
export function reviewWindow(now: Date): { from: Date; to: Date } {
  return { from: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1), to: new Date(now.getTime()) };
}

/** The human's answers to permission requests inside the window, oldest first. */
export function reviewDecisions(entries: readonly AuditEntry[], from: Date, to: Date): ReviewDecision[] {
  const out: ReviewDecision[] = [];
  for (const e of entries) {
    const t = Date.parse(e.ts);
    if (e.action !== "decision.answer" || !(t >= from.getTime() && t <= to.getTime())) continue;
    const d = typeof e.detail === "object" && e.detail !== null ? (e.detail as Record<string, unknown>) : {};
    if (d["behavior"] !== "allow" && d["behavior"] !== "deny") continue;
    const item: ReviewDecision = { at: e.ts, tool: typeof d["tool"] === "string" ? d["tool"] : "a tool", behavior: d["behavior"] };
    if (typeof d["session"] === "string") item.session = d["session"];
    out.push(item);
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

export function dailyReview(sitrep: Sitrep, audit: readonly AuditEntry[], now: Date): DailyReview {
  return {
    day: localDay(now),
    from: sitrep.from,
    to: sitrep.to,
    needsYou: sitrep.needsYou,
    requests: sitrep.decisions ?? [],
    agents: sitrep.agents.filter((c) => c.pendingApprovals > 0 || c.unreachableSince !== undefined || c.agents.some((a) => !a.ended && a.state === "stuck")),
    done: sitrep.sessions.filter((s) => changed(s) !== undefined),
    broken: sitrep.sessions.filter((s) => broke(s) !== undefined),
    secrets: sitrep.secretsWritten ?? [],
    decisions: reviewDecisions(audit, new Date(sitrep.from), new Date(sitrep.to)),
    quota: sitrep.quota,
  };
}

export function dailyReviewMarkdown(r: DailyReview): string {
  const decisions = r.decisions.map((d) => `- ${d.behavior === "allow" ? "Allowed" : "Denied"} ${d.tool}${d.session !== undefined ? ` (${d.session})` : ""} at ${d.at}`);
  return [
    `# Daily Review ${r.day}`,
    "",
    `Covers ${r.from} to ${r.to}. Built by ZenArch from the journal and the audit log, with no model.`,
    "",
    ...section("What waits for you", waitingLines({ needsYou: r.needsYou, decisions: r.requests, agents: r.agents }), "Nothing waits for you."),
    ...section("What was done", r.done.map(changed).filter((l): l is string => l !== undefined), "Nothing was done."),
    ...section("What did not go well", brokenLines({ sessions: r.broken, secretsWritten: r.secrets, agents: r.agents }), "Nothing went wrong."),
    ...section("Your decisions", decisions, "You took no decision."),
    "## Quota",
    "",
    quota(r.quota),
    "",
  ].join("\n");
}
