// The wake brief of the lead session (P2-060, P2-061): one page of Markdown built by the core with no
// model, from a situation report whose window starts at the last wake. Five sections, in the board's
// order: the question that caused the wake, what changed, what waits for the human, what broke, the
// quota. An empty section says so. Pure: same input, same text. The question is quoted line by line,
// so nothing in it can pass for one of ZenArch's own headings.
import type { NeedsYouItem } from "./needs-you.ts";
import type { QuotaCell, Sitrep, SitrepSession } from "./sitrep.ts";

/** Why the lead is woken (P2-060): an event that needs judgement, the human's request, or a time the human set. */
export type WakeReason = "escalation" | "lead-broke" | "report-due" | "human" | "scheduled";

export interface WakeBriefInput {
  /** The report over [last wake, now]; its `from` and `to` bound "what changed". */
  sitrep: Sitrep;
  reason: WakeReason;
  /** The question that caused the wake, as written by the human or the event; quoted as is. */
  question?: string;
}

const REASON_TEXT: Record<WakeReason, string> = {
  escalation: "an escalation needs judgement",
  "lead-broke": "a lead broke down",
  "report-due": "a report is due",
  human: "the human asked",
  scheduled: "a time the human set",
};

const DEFAULT_QUESTION: Record<WakeReason, string> = {
  escalation: "Look at what waits for the human and what broke, and say what to do next.",
  "lead-broke": "Look at what broke and decide how to go on.",
  "report-due": "Write the report that is due from what changed below.",
  human: "The human asked for a look: say where things stand.",
  scheduled: "The time the human set has come: say where things stand.",
};

function quote(text: string): string {
  return text.replace(/\r\n?/g, "\n").split("\n").map((l) => (l === "" ? ">" : `> ${l}`)).join("\n");
}

function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, " ");
}

function name(s: { session: string; project?: string | undefined }): string {
  return s.project !== undefined ? `${s.session} (${oneLine(s.project)})` : s.session;
}

export function changed(s: SitrepSession): string | undefined {
  if (s.prompts === 0 && s.toolCalls === 0 && s.filesChanged.length === 0) return undefined;
  const parts = [`${s.prompts} prompts`, `${s.toolCalls} tool calls`];
  if (s.filesChanged.length > 0) parts.push(`files: ${s.filesChanged.join(", ")}`);
  return `- ${name(s)}: ${s.ended ? "ended" : s.state}, ${parts.join(", ")}`;
}

export function waits(item: NeedsYouItem): string {
  const tool = item.tool !== undefined ? ` for ${item.tool}` : "";
  return `- ${name(item)}: ${item.reason}${tool}, waiting ${Math.floor(item.waitingMs / 60_000)} min`;
}

export function broke(s: SitrepSession): string | undefined {
  if (s.ended) return undefined;
  if (s.blocker !== undefined) return `- ${name(s)}: ${s.blocker}`;
  if (s.toolFailures > 0) return `- ${name(s)}: ${s.toolFailures} of ${s.toolCalls} tool calls failed`;
  return undefined;
}

export function quota(q: QuotaCell): string {
  if (!q.recorded) return `Not recorded (${q.why}).`;
  const parts: string[] = [];
  if (q.fiveHourPct !== undefined) parts.push(`5-hour ${q.fiveHourPct}%`);
  if (q.sevenDayPct !== undefined) parts.push(`7-day ${q.sevenDayPct}%`);
  return `${parts.join(", ")}, recorded ${q.ts}.`;
}

export function section(title: string, lines: string[], empty: string): string[] {
  return [`## ${title}`, "", ...(lines.length > 0 ? lines : [empty]), ""];
}

/** What waits for the human in a report: sessions, permission requests, agent-company approvals. */
export function waitingLines(s: Pick<Sitrep, "needsYou" | "decisions" | "agents">): string[] {
  const waiting = s.needsYou.map(waits);
  for (const d of s.decisions ?? []) waiting.push(`- ${d.tool}${d.project !== undefined ? ` in ${oneLine(d.project)}` : ""}: permission request, waiting ${Math.floor(d.waitingMs / 60_000)} min`);
  for (const c of s.agents) if (c.pendingApprovals > 0) waiting.push(`- ${c.companyName ?? c.company}: ${c.pendingApprovals} approvals wait`);
  return waiting;
}

/** What broke in a report: blocked sessions, failed tool calls, secrets written, unreachable or stuck agents. */
export function brokenLines(s: Pick<Sitrep, "sessions" | "secretsWritten" | "agents">): string[] {
  const broken = s.sessions.map(broke).filter((l): l is string => l !== undefined);
  for (const x of s.secretsWritten ?? []) broken.push(`- a secret was written to ${x.file}`);
  for (const c of s.agents) {
    if (c.unreachableSince !== undefined) broken.push(`- ${c.companyName ?? c.company}: unreachable since ${c.unreachableSince}`);
    for (const a of c.agents) if (!a.ended && a.state === "stuck") broken.push(`- ${c.companyName ?? c.company} / ${a.name}: stuck${a.error !== undefined ? `: ${a.error}` : ""}`);
  }
  return broken;
}

export function wakeBrief(input: WakeBriefInput): string {
  const { sitrep: s, reason } = input;
  const question = input.question !== undefined && input.question.trim() !== "" ? input.question : DEFAULT_QUESTION[reason];
  const waiting = waitingLines(s);
  const broken = brokenLines(s);
  return [
    "# Wake brief from ZenArch",
    "",
    `Woken at ${s.to} because ${REASON_TEXT[reason]}. Covers ${s.from} to ${s.to}.`,
    "",
    "## The question",
    "",
    quote(question),
    "",
    ...section("What changed", s.sessions.map(changed).filter((l): l is string => l !== undefined), "Nothing changed."),
    ...section("What waits for the human", waiting, "Nothing waits for the human."),
    ...section("What broke", broken, "Nothing broke."),
    "## Quota",
    "",
    quota(s.quota),
    "",
  ].join("\n");
}
