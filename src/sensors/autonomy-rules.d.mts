// Types for autonomy-rules.mjs (plain JavaScript with no dependencies).

export const ACTION_KINDS: readonly [
  "read", "edit-project-files", "run-shell", "fetch-web", "call-mcp-tool", "git-push", "publish", "send-message", "spend",
  "change-security-settings", "change-autonomy",
];
export type ActionKind = (typeof ACTION_KINDS)[number];
export type Decision = "allow" | "ask" | "deny";
export interface AutonomyRule { agent?: string; project?: string; kind: ActionKind; decision: Decision }
export interface AutonomyRequest {
  agent?: string;
  project?: string;
  kind: ActionKind;
  /** The project is on the human's trusted list (autonomy-store.ts). */
  trusted?: boolean;
}
export interface Resolved { decision: Decision; rule?: AutonomyRule; why: string }

export const FLOORS: Readonly<Partial<Record<ActionKind, Decision>>>;
export const DEFAULT_DECISION: Decision;
export function stricter(a: Decision, b: Decision): Decision;
export function defaultDecision(req: AutonomyRequest): Decision;
export function resolveAutonomy(rules: readonly AutonomyRule[], req: AutonomyRequest): Resolved;
export function describeRule(rule: AutonomyRule): string;
