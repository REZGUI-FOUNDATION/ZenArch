// Waking the lead session (P2-060, P2-062). The board's limits: at most one automatic wake every 30 minutes,
// except for a critical event; no automatic wake while the 5-hour limit is at 90 % or more; the human's own
// request has no limit. The lead is an interactive session only (AGENTS.md rule 4): a channel message to a
// live session the human marked as lead, or else the caller opens a new visible terminal with the existing
// launch flow and the prompt returned here. Each wake, and each refused one, is audited with its reason.
import { mkdirSync, writeFileSync } from "node:fs";
import { AuditLog } from "./audit.ts";
import { appendInbox, isLive, MAX_TEXT } from "./chat.ts";
import { readDoc, writeDoc } from "./control.ts";
import { readLeads } from "./leads.ts";
import { resolveInside } from "./paths.ts";
import type { Sitrep } from "./sitrep.ts";
import { wakeBrief } from "./wake-brief.ts";
import type { WakeReason } from "./wake-brief.ts";

export const AUTO_WAKE_GAP_MS = 30 * 60_000;
export const WAKE_QUOTA_STOP_PCT = 90;
export const WAKE_DOC = "wake";

export interface WakeGate {
  reason: WakeReason;
  critical?: boolean;
  now: Date;
  /** When the last automatic wake ran (ISO). */
  lastAuto?: string;
  fiveHourPct?: number;
}

/** Why an automatic wake may not run now, or undefined when it may. Pure. */
export function wakeRefusal(g: WakeGate): string | undefined {
  if (g.reason === "human") return undefined;
  if (g.fiveHourPct !== undefined && g.fiveHourPct >= WAKE_QUOTA_STOP_PCT) return `the 5-hour limit is at ${WAKE_QUOTA_STOP_PCT} % or more`;
  const last = g.lastAuto === undefined ? Number.NaN : Date.parse(g.lastAuto);
  if (g.critical !== true && Number.isFinite(last) && g.now.getTime() - last < AUTO_WAKE_GAP_MS) return "an automatic wake ran less than 30 minutes ago";
  return undefined;
}

/** The live sessions the human marked as lead, the latest mark first. */
export function liveLeads(home: string): string[] {
  return Object.entries(readLeads(home))
    .filter(([id]) => id.startsWith("session:"))
    .sort((a, b) => b[1].marked.localeCompare(a[1].marked))
    .map(([id]) => id.slice("session:".length))
    .filter((s) => isLive(home, s));
}

export type WakeResult =
  | { ok: false; why: string }
  | { ok: true; via: "channel"; session: string; file: string }
  | { ok: true; via: "launch"; file: string; prompt: string };

export interface WakeInput {
  reason: WakeReason;
  sitrep: Sitrep;
  question?: string;
  critical?: boolean;
  now?: Date;
}

function wakeTimes(home: string): { last?: string; lastAuto?: string } {
  const doc = readDoc(home, WAKE_DOC);
  const d = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>) : {};
  const out: { last?: string; lastAuto?: string } = {};
  if (typeof d["last"] === "string") out.last = d["last"];
  if (typeof d["lastAuto"] === "string") out.lastAuto = d["lastAuto"];
  return out;
}

/** When the lead was last woken, by anyone: the next brief covers the time since then (sitrepWindow). */
export function lastWake(home: string): Date | undefined {
  const last = wakeTimes(home).last;
  return last === undefined ? undefined : new Date(last);
}

/** Check the limits, write the brief to `<home>/briefs/`, and deliver it to a live lead when there is one. */
export function wakeLead(home: string, input: WakeInput): WakeResult {
  const now = input.now ?? new Date();
  const audit = new AuditLog(home);
  const q = input.sitrep.quota;
  const gate: WakeGate = { reason: input.reason, now };
  if (input.critical === true) gate.critical = true;
  const times = wakeTimes(home);
  if (times.lastAuto !== undefined) gate.lastAuto = times.lastAuto;
  if (q.recorded && q.fiveHourPct !== undefined) gate.fiveHourPct = q.fiveHourPct;
  const why = wakeRefusal(gate);
  if (why !== undefined) {
    audit.append({ actor: "zenarch", action: "lead.wake-refused", target: "lead", detail: { reason: input.reason, why } });
    return { ok: false, why };
  }
  const brief = wakeBrief({ sitrep: input.sitrep, reason: input.reason, ...(input.question === undefined ? {} : { question: input.question }) });
  const file = resolveInside(home, `briefs/wake-${now.toISOString().replace(/[:.]/g, "-")}.md`);
  mkdirSync(resolveInside(home, "briefs"), { recursive: true, mode: 0o700 });
  writeFileSync(file, brief, { mode: 0o600 });
  const doc = { v: 1, last: now.toISOString(), ...(input.reason !== "human" ? { lastAuto: now.toISOString() } : times.lastAuto !== undefined ? { lastAuto: times.lastAuto } : {}) };
  writeDoc(home, WAKE_DOC, doc);
  const pointer = `ZenArch woke you (${input.reason}). Read the wake brief in ${file} and act on its question.`;
  const session = liveLeads(home)[0];
  const detail = { reason: input.reason, critical: input.critical === true };
  if (session !== undefined) {
    appendInbox(home, session, brief.length <= MAX_TEXT ? brief : pointer);
    audit.append({ actor: "zenarch", action: "lead.wake", target: "lead", detail: { ...detail, via: "channel", session } });
    return { ok: true, via: "channel", session, file };
  }
  audit.append({ actor: "zenarch", action: "lead.wake", target: "lead", detail: { ...detail, via: "launch" } });
  return { ok: true, via: "launch", file, prompt: pointer };
}
