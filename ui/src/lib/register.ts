// The agent register (P3-027, P3-028): heartbeat and queue length per agent, read from GET /api/agents. Pure.
/** `unknown`: no end signal and silence past the quiet limit (P6-152); `gone` only with an end signal. */
export type Heartbeat = "live" | "quiet" | "unknown" | "probably-closed" | "gone";
import type { Protection } from "./protection.ts";
/** The facts of an agent's finished tasks (P6-153), as the server counts them. Never a grade. */
export interface Reliability { finished: number; verified: number; claimedOnly: number; sentBacks: number; stops: number; /** Of verified and claimed: done plan steps (PR #816). */ planSteps?: number; /** Of claimed: issues its company marked done, its word only (PR #816). */ orchestratorDone?: number; avgMinutes?: number; scored: boolean }
export interface RegisterRow { /** A session's protection level (P6-151). */ protection?: Protection; id: string; kind: "session" | "company-agent" | "bot"; heartbeat: Heartbeat; queue: number; /** The human marked it as one that may lead. */ mayLead: boolean; ended: boolean; /** The time of the last signal (ISO), when there is one. */ lastSignal?: string; /** The folder name, for a session. */ project?: string; role?: string; reliability?: Reliability }
export interface RoleRecord { role: string; agents: number; reliability: Reliability }

/** The register id of an agent-company agent, as the server builds it. */
export const companyAgentId = (company: string, agent: string): string => `agent:${company}/${agent}`;

/** The finished tasks a score needs, as the server states it (src/core/reliability.ts). */
export const MIN_FINISHED = 5;

/** The roles of GET /api/agents; anything that is not the expected shape is dropped. */
export function parseRoles(v: unknown): RoleRecord[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): RoleRecord[] => {
    const e = x as Partial<RoleRecord> | null;
    const r = e?.reliability;
    return typeof e?.role === "string" && typeof e.agents === "number" && r !== undefined && typeof r.finished === "number" ? [{ role: e.role, agents: e.agents, reliability: r }] : [];
  });
}
