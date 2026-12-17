// The shapes the UI reads from the server (GET /api/sitrep and the SSE /api/stream).
// They mirror src/core (sitrep, needs-you, agents); test/ui-contract.test.ts keeps them in step. No DOM here.

export type SessionState = "working" | "idle" | "stuck";

export interface NeedsYouItem {
  session: string;
  project?: string;
  reason: "permission" | "elicitation" | "input" | "idle-prompt";
  tool?: string;
  message?: string;
  since: string;
  waitingMs: number;
}

export type QuotaCell =
  | { recorded: true; ts: string; fiveHourPct?: number; sevenDayPct?: number; fiveHourResetsAt?: string; sevenDayResetsAt?: string }
  | { recorded: false; why: string };

export interface SitrepSession {
  session: string;
  project?: string;
  /** The full folder path, for the folder node's title on the map only (P1-092). */
  path?: string;
  model?: string;
  state: SessionState;
  ended: boolean;
  prompts: number;
  toolCalls: number;
  toolFailures: number;
  filesChanged: string[];
  blocker?: string;
  ask?: NeedsYouItem;
  cost?: { recorded: true; value: number; unit: "USD"; kind: "estimate"; source: string } | { recorded: false; reason: string };
}

export interface AgentRow {
  agent: string;
  name: string;
  role?: string;
  /** Id of the agent it reports to; absent for a top agent. */
  reportsTo?: string;
  state: SessionState;
  error?: string;
  paused: boolean;
  needsYou?: { reason: "approval" };
  ended: boolean;
  nativeStatus: string;
  lastHeartbeatAt?: string;
  openIssues: number;
  liveRuns: number;
}

export interface AutoRun {
  run: string;
  by: string;
  task?: string;
  startedAt: string;
  until: string;
}

export interface DirectContact {
  /** Row key of the agent on the map. */
  target: string;
  via: "chat";
  at: string;
}

export interface CompanyAgents {
  company: string;
  companyName?: string;
  agents: AgentRow[];
  pendingApprovals: number;
  source: string;
  seenAt: string;
  unreachableSince?: string;
}

export interface Sitrep {
  from: string;
  to: string;
  sessions: SitrepSession[];
  needsYou: NeedsYouItem[];
  agents: CompanyAgents[];
  /** Auto runs active at `to` (P1-089): the assistant carries tasks on its own. */
  autoRuns: AutoRun[];
  /** The latest direct contact of each agent (P1-077). */
  contacts: DirectContact[];
  quota: QuotaCell;
  /** Open human steps of tasks (P3-053), oldest first; absent when there are none. */
  humanSteps?: HumanStep[];
}

/** A step of a task only the human can do (P3-053). The text may come from a lead: shown escaped, never run. */
export interface HumanStep { task: string; title: string; step: string; text: string; asked: { kind: "human" | "agent" | "automation" | "device"; id?: string }; since: string; waitingMs: number }

/** The report from JSON text, or undefined when it is not one (a bad message never replaces a good picture). */
export function parseSitrep(text: string): Sitrep | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    // silent: text that is not the JSON we asked for is no answer: the caller treats it as undefined
    return undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  const v = value as Record<string, unknown>;
  const ok = typeof v["from"] === "string" && typeof v["to"] === "string" && Array.isArray(v["sessions"])
    && Array.isArray(v["needsYou"]) && Array.isArray(v["agents"]) && typeof v["quota"] === "object" && v["quota"] !== null;
  return ok ? (value as Sitrep) : undefined;
}
