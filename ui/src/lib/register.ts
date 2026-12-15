// The agent register (P3-027, P3-028): heartbeat and queue length per agent, read from GET /api/agents. Pure.
export type Heartbeat = "live" | "quiet" | "gone";
export interface RegisterRow { id: string; kind: "session" | "company-agent" | "bot"; heartbeat: Heartbeat; queue: number }

/** The register id of an agent-company agent, as the server builds it. */
export const companyAgentId = (company: string, agent: string): string => `agent:${company}/${agent}`;
