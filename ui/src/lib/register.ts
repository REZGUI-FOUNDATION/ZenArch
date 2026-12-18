// The agent register (P3-027, P3-028): heartbeat and queue length per agent, read from GET /api/agents. Pure.
/** `unknown`: no end signal and silence past the quiet limit (P6-152); `gone` only with an end signal. */
export type Heartbeat = "live" | "quiet" | "unknown" | "gone";
import type { Protection } from "./protection.ts";
export interface RegisterRow { /** A session's protection level (P6-151). */ protection?: Protection; id: string; kind: "session" | "company-agent" | "bot"; heartbeat: Heartbeat; queue: number; /** The human marked it as one that may lead. */ mayLead: boolean; ended: boolean; /** The time of the last signal (ISO), when there is one. */ lastSignal?: string; /** The folder name, for a session. */ project?: string }

/** The register id of an agent-company agent, as the server builds it. */
export const companyAgentId = (company: string, agent: string): string => `agent:${company}/${agent}`;
