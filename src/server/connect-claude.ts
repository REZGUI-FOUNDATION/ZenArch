// The plan to connect Claude Code (task P1-102, design docs/design/P1-064-connect-claude-code.md).
// `buildConnectPlan` is pure with respect to the file: it reads the user's Claude Code settings file and
// returns what `zenarch setup` would change, and a plan id, the SHA-256 of the current file text and the
// planned text. It never writes. The write route (P1-103) calls the same function again and compares ids.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { claudeConfigDir, defaultEnv } from "../adapters/claude-code/discover.ts";
import type { Env } from "../adapters/claude-code/discover.ts";
import { defaultSensorPaths, planInstall } from "../adapters/claude-code/setup.ts";
import type { SensorPaths } from "../adapters/claude-code/setup.ts";
import type { Route } from "./http.ts";
import { reply } from "./write.ts";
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

/** Read the file and plan the install. An unreadable or invalid file is an answer, never an exception. */
export function buildConnectPlan(options: ConnectPlanOptions = {}): ConnectPlan {
  const file = connectFile(options);
  const exists = existsSync(file);
  let text = "";
  let settings: Record<string, unknown> = {};
  if (exists) {
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      return { state: "unreadable", file, reason: `cannot read the file, so it is left alone: ${(error as NodeJS.ErrnoException).code ?? "read error"}` };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      return { state: "unreadable", file, reason: `not valid JSON, so it is left alone: ${(error as Error).message}` };
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return { state: "unreadable", file, reason: "not a JSON object, so it is left alone" };
    settings = parsed as Record<string, unknown>;
  }
  let planned: ReturnType<typeof planInstall>;
  try {
    planned = planInstall(settings, options.sensors ?? defaultSensorPaths());
  } catch (error) {
    return { state: "unreadable", file, reason: `the settings do not have the expected shape, so they are left alone: ${(error as Error).message}` };
  }
  const id = planId(text, plannedText(planned.next));
  if (planned.changes.length === 0) return { state: "connected", file, changes: [], planId: id };
  return { state: "plan", file, changes: planned.changes, planId: id, exists };
}

/** GET /api/connect-claude: shows the plan, writes nothing. Only on the 127.0.0.1 listener (never given to the phone listener). */
export function connectClaudeRoute(options: ConnectPlanOptions = {}): Route {
  return async (req, res, url) => {
    if (url.pathname !== CONNECT_CLAUDE_PATH) return false;
    if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
    return reply(res, 200, buildConnectPlan(options));
  };
}
