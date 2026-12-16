// Types for policy-engine.mjs (the engine itself is plain JavaScript with no dependencies).
import type { ActionKind, AutonomyRule, Decision } from "./autonomy-rules.mjs";
import type { Level } from "./risk.mjs";

export type Source = "human" | "model" | "agent" | "automation" | "device";
export type Mode = "normal" | "godmode";
export interface PolicyRequest {
  source?: Source; agent?: string; project?: string; trusted?: boolean; mode?: Mode;
  tool: string; input?: unknown; cwd?: string; home?: string;
  /** ZenArch's data home; `<home>/.zenarch` when missing. */
  data?: string;
}
export interface Approval { id: string; project?: string; tool: string; command: string }
export interface PersonalDeny { tool?: string; text: string }
export interface PolicySettings { autonomy?: readonly AutonomyRule[]; approvals?: readonly Approval[]; deny?: readonly PersonalDeny[]; spend?: readonly string[]; halted?: boolean; stops?: Readonly<Record<string, string>> }
export interface PolicyDecision { decision: Decision; level: Level; kind: ActionKind; rule: string; why: string }

export const GODMODE_ASKS: readonly ActionKind[];
export function commandText(tool: string, input: unknown): string;
export function personalMatch(entry: unknown, tool: string, text: string): boolean;
export function evaluate(request: PolicyRequest, settings?: PolicySettings): PolicyDecision;
