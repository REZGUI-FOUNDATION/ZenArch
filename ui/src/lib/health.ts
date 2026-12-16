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
export interface Health {
  state: CheckState | "unknown";
  parts: Part[];
  waiting: Waiting[];
  incidents: Incident[];
  lessons: Lesson[];
  shared: { off: boolean; repairs: SharedRepair[]; problems: { file: string; why: string }[] };
  share?: ShareView;
  setting: { repairOutside: "ask" | "godmode"; aloneNow: boolean };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The server's object, or undefined when it is not one this page can show. It comes from our own server, so only its outline is checked. */
export function toHealth(v: unknown): Health | undefined {
  if (!isObject(v) || v["v"] !== 1 || !isObject(v["shared"]) || !isObject(v["setting"])) return undefined;
  const lists = [v["parts"], v["waiting"], v["incidents"], v["lessons"], v["shared"]["repairs"], v["shared"]["problems"]];
  return lists.every(Array.isArray) ? (v as unknown as Health) : undefined;
}

export function parseHealth(text: string): Health | undefined {
  try {
    return toHealth(JSON.parse(text));
  } catch {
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

/** The steps of a repair that came from the community, so the page says what it does before the human says yes. */
export const stepsOf = (h: Health, remedy: string): string[] | undefined => h.shared.repairs.find((r) => r.id === remedy)?.steps;

export const ANSWER = "/api/policy/repair/answer";
export const RETRY = "/api/policy/repair/retry";
export const LESSON = "/api/policy/repair/lesson";
export const SHARED = "/api/policy/repair/shared";
export const OUTSIDE = "/api/policy/repair";

export type Done = { ok: true; health?: Health; result?: string } | { ok: false; why: string; health?: Health };

/** One answer of the human. `why` is the server's sentence, or "" when it did not answer. Never throws. */
export async function postHealth(path: string, body: object, doFetch: typeof fetch = fetch): Promise<Done> {
  try {
    const res = await doFetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const got = (await res.json().catch(() => ({}))) as { health?: unknown; result?: unknown; error?: unknown };
    const health = toHealth(got.health);
    const more = health === undefined ? {} : { health };
    if (!res.ok) return { ok: false, why: typeof got.error === "string" ? got.error.slice(0, 300) : `HTTP ${res.status}`, ...more };
    return { ok: true, ...more, ...(typeof got.result === "string" ? { result: got.result } : {}) };
  } catch {
    return { ok: false, why: "" };
  }
}
