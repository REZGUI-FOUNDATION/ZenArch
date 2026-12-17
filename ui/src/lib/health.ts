// The Health page's data and actions (P6-109): the object of GET /api/health, also the event `health` of the live
// stream, and the human's answers. What is said about it in words is in health-words.ts. Pure, but for `postHealth`.
import type { ShareView } from "./share.ts";

export type CheckState = "ok" | "weak" | "broken";
export type Evidence = Record<string, string | number | boolean>;
export type Level = 0 | 1 | 2 | 3 | 4;
export type RepairOrigin = "core" | "local" | "community";

export interface Part {
  part: string;
  state: CheckState;
  symptom?: string;
  evidence: Evidence;
  checkedAt: string;
  since: string;
  repair: "none" | "waiting" | "set-aside";
}
export interface Waiting { part: string; symptom?: string; evidence: Evidence; since: string; remedy: string; cause: string; level: Level; origin: RepairOrigin }
export type Result = "started" | "repaired" | "rolled-back" | "rollback-failed" | "asked" | "declined" | "refused" | "set-aside" | "told";
export interface Incident {
  incident: string; try: number; part: string; state: CheckState; symptom: string; evidence: Evidence; cause: string; remedy: string | null;
  steps: { step: string; ok: boolean; ms: number }[]; level: Level | null; result: Result; allowed: "alone" | "human" | "no"; rule: string | null;
  after: { state: CheckState; symptom: string | null } | null; ms: number; ts: string; interrupted: boolean;
}
export interface Lesson {
  symptom: string; remedy: string; cause: string; level: Level; origin: RepairOrigin; state: "none" | "promoted" | "demoted"; proposed: boolean;
  tries: number; successes: number; successesInARow: number; failuresInARow: number; last: { at: string; ok: boolean };
}
export interface SharedRepair { id: string; part: string; symptom: string; cause: string; steps: string[]; level: Level; title: string; reason: string; counts: { tries: number; successes: number; rollbacks: number }; on: boolean; link: string }
/** The same fault for the third time (P6-110). */
export interface Warning { part: string; symptom: string; cause: string; times: number; first: string; last: string; now: boolean }
/** Faults ZenArch has no answer to, and what a lead session said about them (P6-101). */
export interface UnknownFault { part: string; symptom: string; evidence: Evidence; since: string; why: "no-remedy" | "not-cured"; /** The whole text that would go out. */ text: string; sha256: string }
export interface Lead { id: string; project: string; canReport: boolean }
export interface Ask { task: string; part: string; symptom: string; at: string; lead: string; text: string; state: "sent" | "proposed" | "kept" | "declined" | "text" | "ended"; answer: string | null; why: string | null; repair: string | null }
export interface Learned { id: string; symptom: string; cause: string; steps: string[]; level: Level; kept: boolean; at: string }
export interface UnknownView { faults: UnknownFault[]; leads: Lead[]; waits: "no-lead" | "not-live" | "busy" | "stopped" | null; asks: Ask[]; learned: Learned[]; damaged: boolean }
export interface Health {
  state: CheckState | "unknown";
  parts: Part[];
  waiting: Waiting[];
  incidents: Incident[];
  warnings: Warning[];
  lessons: Lesson[];
  shared: { off: boolean; repairs: SharedRepair[]; problems: { file: string; why: string }[] };
  share?: ShareView;
  unknown?: UnknownView;
  setting: { repairOutside: "ask" | "godmode"; aloneNow: boolean };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The server's object, or undefined when it is not one this page can show. It comes from our own server, so only its outline is checked. */
export function toHealth(v: unknown): Health | undefined {
  if (!isObject(v) || v["v"] !== 1 || !isObject(v["shared"]) || !isObject(v["setting"])) return undefined;
  const lists = [v["parts"], v["waiting"], v["incidents"], v["warnings"], v["lessons"], v["shared"]["repairs"], v["shared"]["problems"]];
  return lists.every(Array.isArray) ? (v as unknown as Health) : undefined;
}

export function parseHealth(text: string): Health | undefined {
  try {
    return toHealth(JSON.parse(text));
  } catch {
    // silent: text that is not the JSON we asked for is no answer: the caller treats it as undefined
    return undefined;
  }
}

/** What the top bar shows: nothing while all is well, and what waits for the human before anything else. */
export function signOf(h: Health | undefined): "waiting" | "broken" | "weak" | undefined {
  if (h === undefined) return undefined;
  if (h.waiting.length > 0) return "waiting";
  return h.state === "broken" || h.state === "weak" ? h.state : undefined;
}

const RANK: Record<CheckState, number> = { broken: 0, weak: 1, ok: 2 };
/** What is wrong first; the order of the checks inside each group. */
export const inOrder = (parts: readonly Part[]): Part[] => [...parts].sort((a, b) => RANK[a.state] - RANK[b.state]);

export interface Case { incident: string; newest: Incident; tries: Incident[] }
/** One entry per fault: its tries oldest first, and the newest one that says how it stands. The newest fault first. */
export function casesOf(incidents: readonly Incident[]): Case[] {
  const all = new Map<string, Incident[]>();
  for (const i of incidents) all.set(i.incident, [...(all.get(i.incident) ?? []), i]);
  return [...all].map(([incident, list]) => ({ incident, newest: list[0]!, tries: [...list].reverse() }));
}

/** The steps of a repair that is not one of the core's own, so the page says what it does before the human says yes. */
export const stepsOf = (h: Health, remedy: string): string[] | undefined => [...h.shared.repairs, ...(h.unknown?.learned ?? [])].find((r) => r.id === remedy)?.steps;

/** A name a person can tell apart: the folder of the session, or the end of its id. */
export const leadName = (l: Lead, all: readonly Lead[]): { project: string } | { id: string } =>
  l.project !== "" && all.filter((x) => x.project === l.project).length === 1 ? { project: l.project } : { id: `${l.project === "" ? "" : `${l.project} `}${l.id.slice(-8)}` };

export const ANSWER = "/api/policy/repair/answer";
export const RETRY = "/api/policy/repair/retry";
export const LESSON = "/api/policy/repair/lesson";
export const SHARED = "/api/policy/repair/shared";
export const OUTSIDE = "/api/policy/repair";
export const UNKNOWN = "/api/policy/repair/unknown";
export const WARNING = "/api/policy/repair/warning";

/** The health as it is now; undefined when there is no answer this page can show. Never throws. */
export async function readHealth(doFetch: typeof fetch = fetch): Promise<Health | undefined> {
  try {
    const res = await doFetch("/api/health", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? toHealth(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

interface Got { health?: Health; /** The answer of the route for unknown faults. */ unknown?: UnknownView }
export type Done = ({ ok: true; result?: string } | { ok: false; why: string }) & Got;

/** One answer of the human. `why` is the server's sentence, or "" when it did not answer. Never throws. */
export async function postHealth(path: string, body: object, doFetch: typeof fetch = fetch): Promise<Done> {
  try {
    const res = await doFetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const got = (await res.json().catch(() => ({}))) as { health?: unknown; unknown?: unknown; result?: unknown; error?: unknown };
    const health = toHealth(got.health);
    const more: Got = { ...(health === undefined ? {} : { health }), ...(isObject(got.unknown) && Array.isArray(got.unknown["faults"]) ? { unknown: got.unknown as unknown as UnknownView } : {}) };
    if (!res.ok) return { ok: false, why: typeof got.error === "string" ? got.error.slice(0, 300) : `HTTP ${res.status}`, ...more };
    return { ok: true, ...more, ...(typeof got.result === "string" ? { result: got.result } : {}) };
  } catch {
    return { ok: false, why: "" };
  }
}
