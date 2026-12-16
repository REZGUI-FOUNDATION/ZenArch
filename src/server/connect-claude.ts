// The plan to connect Claude Code (task P1-102, design docs/design/P1-064-connect-claude-code.md).
// `buildConnectPlan` is pure with respect to the file: it reads the user's Claude Code settings file and
// returns what `zenarch setup` would change, and a plan id, the SHA-256 of the current file text and the
// planned text. `buildConnectPlan` never writes. `applyConnectPlan` (P1-103) rebuilds the plan, compares ids and writes.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { claudeConfigDir, defaultEnv } from "../adapters/claude-code/discover.ts";
import type { Env } from "../adapters/claude-code/discover.ts";
import { recordAccepted } from "../adapters/claude-code/sensors-accepted.ts";
import { defaultSensorPaths, planInstall, writeSettings } from "../adapters/claude-code/setup.ts";
import type { SensorPaths } from "../adapters/claude-code/setup.ts";
import type { Route } from "./http.ts";
import { saveConnectState, sha256 } from "../core/claude-connect-state.ts";
import type { ConnectState } from "../core/claude-connect-state.ts";
import { undoView } from "./connect-claude-undo.ts";
import { AuditLog } from "../core/audit.ts";
import { requestAction } from "../core/request-action.ts";
import type { Handler } from "../core/request-action.ts";
import { readJsonWrite, reply } from "./write.ts";
import path from "node:path";

export const CONNECT_CLAUDE_PATH = "/api/connect-claude";

export interface ConnectPlanOptions {
  /** The settings file to plan for; default: Claude Code's user settings.json. Tests pass a fake home. */
  file?: string;
  /** The environment used to find that file when `file` is not given. */
  env?: Env;
  sensors?: SensorPaths;
}

/** The planned settings text, exactly as `writeSettings` writes it. */
export function plannedText(next: unknown): string {
  return `${JSON.stringify(next, null, 2)}\n`;
}

/** SHA-256 over the current text and the planned text; a missing file counts as the empty text. */
export function planId(current: string, planned: string): string {
  return createHash("sha256").update(current).update("\0").update(planned).digest("hex");
}

export type ConnectPlan =
  | { state: "connected"; file: string; changes: []; planId: string }
  | { state: "plan"; file: string; changes: string[]; planId: string; exists: boolean }
  | { state: "unreadable"; file: string; reason: string };

export function connectFile(options: ConnectPlanOptions = {}): string {
  return options.file ?? path.join(claudeConfigDir(options.env ?? defaultEnv()), "settings.json");
}

interface Computed { plan: ConnectPlan; next?: Record<string, unknown> }

/** Read the file once and plan the install. An unreadable or invalid file is an answer, never an exception. */
function compute(options: ConnectPlanOptions): Computed {
  const file = connectFile(options);
  const exists = existsSync(file);
  let text = "";
  let settings: Record<string, unknown> = {};
  if (exists) {
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      return { plan: { state: "unreadable", file, reason: `cannot read the file, so it is left alone (${(error as NodeJS.ErrnoException).code ?? "read error"})` } };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Never the parser's message: it can quote a piece of the file, and the file may hold a secret.
      return { plan: { state: "unreadable", file, reason: "not valid JSON, so it is left alone" } };
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return { plan: { state: "unreadable", file, reason: "not a JSON object, so it is left alone" } };
    settings = parsed as Record<string, unknown>;
  }
  let planned: ReturnType<typeof planInstall>;
  try {
    planned = planInstall(settings, options.sensors ?? defaultSensorPaths());
  } catch {
    return { plan: { state: "unreadable", file, reason: "the settings do not have the expected shape, so they are left alone" } };
  }
  const id = planId(text, plannedText(planned.next));
  if (planned.changes.length === 0) return { plan: { state: "connected", file, changes: [], planId: id } };
  return { plan: { state: "plan", file, changes: planned.changes, planId: id, exists }, next: planned.next };
}

/** The plan alone: what `zenarch setup` would change. Writes nothing. */
export const buildConnectPlan = (options: ConnectPlanOptions = {}): ConnectPlan => compute(options).plan;

export type ConnectResult =
  | { written: true; backup: string | null; changes: string[]; undo: boolean }
  | { written: false; plan: ConnectPlan };

/** Re-read the file and rebuild the plan; write only when its id is the one the human saw. The audit goes first. */
export function applyConnectPlan(wanted: string, options: ConnectPlanOptions, hooks: { audit: (changes: string[]) => void; record?: (s: ConnectState) => void; accepted?: () => void }, now: Date = new Date()): ConnectResult {
  const { plan, next } = compute(options);
  if (plan.state !== "plan" || next === undefined || plan.planId !== wanted) return { written: false, plan };
  hooks.audit(plan.changes);
  const backup = writeSettings(plan.file, next, now);
  hooks.accepted?.();
  // What the undo needs to check later: hashes and the backup's base name, never the text. No record, no undo.
  let undo = false;
  try {
    hooks.record?.({ v: 1, active: true, wrote: sha256(plannedText(next)), hadFile: backup !== "", backup: backup === "" ? null : path.basename(backup), backupSha: backup === "" ? null : sha256(readFileSync(backup)), at: now.toISOString() } as ConnectState);
    undo = hooks.record !== undefined;
  } catch {
    undo = false;
  }
  return { written: true, backup: backup === "" ? null : path.basename(backup), changes: plan.changes, undo };
}

/** GET /api/connect-claude shows the plan and writes nothing. POST writes the plan with this id (P1-103). */
export function connectClaudeRoute(home: string, options: ConnectPlanOptions = {}, changed: () => void = () => undefined): Route {
  return async (req, res, url) => {
    if (url.pathname !== CONNECT_CLAUDE_PATH) return false;
    if (req.method === "GET" || req.method === "HEAD") return reply(res, 200, { ...buildConnectPlan(options), undo: undoView(home, connectFile(options)) });
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const handler: Handler = (h, _action, now) =>
      applyConnectPlan(String(_action.params["plan"]), options, {
        audit: (changes) => void new AuditLog(h).append({ actor: "human", action: "claude.connect", target: "claude-code", detail: { changes } }, { at: now }),
        record: (s) => saveConnectState(h, s),
        accepted: () => void recordAccepted(h, options.sensors ?? defaultSensorPaths(), now),
      }, now);
    const out = await requestAction({ kind: "claude.connect", target: "claude-code", params: b, source: { kind: "human" } }, { home, handlers: { "claude.connect": handler } });
    if (out.outcome === "done") {
      const r = out.result as ConnectResult;
      if (r.written) changed();
      if (r.written) return reply(res, 200, { written: true, backup: r.backup, changes: r.changes, undo: r.undo });
      return reply(res, 409, { written: false, error: r.plan.state === "plan" ? "the settings file changed since the plan was shown" : r.plan.state === "connected" ? "Claude Code is already connected" : "the settings file cannot be used", plan: r.plan });
    }
    if (out.outcome === "failed") return reply(res, 500, { error: "nothing was written" });
    return reply(res, out.rule === "params" ? 400 : 403, { error: out.why, rule: out.rule });
  };
}
