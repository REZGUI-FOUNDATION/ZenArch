// OpenClaw gateway answers to ZenArch agent rows. Pure. Allow-list first: a session row carries
// paths, participants and model settings, so only the named fields below are ever kept.
// Field names from a real `sessions.list` answer of OpenClaw 2026.12.12 (fixture
// test/fixtures/openclaw/sessions-2026-12-15.json) and from its bundled docs,
// docs/gateway/protocol/rpc-session-control.md, read 15/12/2026: `hasActiveRun` is the
// authoritative activity fact; `activeRunIds`, when present, is the complete set of live runs.
// Not mapped yet [TO VERIFY]: which field marks a failed run (no error field was seen), and what
// `permissionModePending` means for the human. Both stay out until a recording shows them.

import type { AgentRow, AgentSnapshot } from "../../core/agents.ts";
import { redact } from "../../sensors/secrets.mjs";

export interface OpenClawSession {
  key: string;
  name: string;
  agentId?: string;
  hasActiveRun: boolean;
  activeRuns?: number;
  archived: boolean;
  updatedAt?: number;
}

const NAME_MAX = 120;

type Raw = Record<string, unknown>;

function obj(value: unknown): Raw | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Raw) : undefined;
}

/** A kept string, with any secret in it masked: display names and labels are free text a person or a tool wrote. */
function text(raw: Raw, key: string): string | undefined {
  const v = raw[key];
  return typeof v === "string" && v.trim() !== "" ? redact(v).text : undefined;
}

/** One session row, or undefined when the key is missing. Unknown fields are dropped. */
export function pickSession(value: unknown): OpenClawSession | undefined {
  const raw = obj(value);
  const key = raw === undefined ? undefined : text(raw, "key");
  if (raw === undefined || key === undefined) return undefined;
  const name = (text(raw, "displayName") ?? text(raw, "label") ?? key).slice(0, NAME_MAX);
  const session: OpenClawSession = { key, name, hasActiveRun: raw["hasActiveRun"] === true, archived: raw["archived"] === true };
  const agentId = text(raw, "agentId");
  if (agentId !== undefined) session.agentId = agentId;
  if (Array.isArray(raw["activeRunIds"])) session.activeRuns = raw["activeRunIds"].length;
  if (typeof raw["updatedAt"] === "number" && Number.isFinite(raw["updatedAt"])) session.updatedAt = raw["updatedAt"];
  return session;
}

/** The sessions of a `sessions.list` payload; anything that is not a session row is skipped. */
export function pickSessions(payload: unknown): OpenClawSession[] {
  const list = obj(payload)?.["sessions"];
  if (!Array.isArray(list)) return [];
  return list.map(pickSession).filter((s): s is OpenClawSession => s !== undefined);
}

/** One agent row per session: a live run is working, an archived session has ended, else idle. */
export function sessionRow(session: OpenClawSession): AgentRow {
  // Without the exact set, an active session still counts as one live run.
  const liveRuns = session.activeRuns ?? (session.hasActiveRun ? 1 : 0);
  const nativeStatus = session.archived ? "archived" : session.hasActiveRun ? "active-run" : "idle";
  const row: AgentRow = { agent: session.key, name: session.name, state: session.hasActiveRun ? "working" : "idle", paused: false, ended: session.archived, nativeStatus, openIssues: 0, liveRuns };
  // The OpenClaw agent that owns the session stands in the role column; its last update is the beat.
  if (session.agentId !== undefined) row.role = session.agentId;
  if (session.updatedAt !== undefined) row.lastHeartbeatAt = new Date(session.updatedAt).toISOString();
  return row;
}

/** The snapshot of one gateway from its raw `sessions.list` payload. No approvals are read yet. */
export function toSnapshot(gateway: { id: string; name?: string }, sessionsPayload: unknown): AgentSnapshot {
  const snapshot: AgentSnapshot = { company: gateway.id, agents: pickSessions(sessionsPayload).map(sessionRow), pendingApprovals: 0 };
  if (gateway.name !== undefined) snapshot.companyName = redact(gateway.name).text;
  return snapshot;
}
