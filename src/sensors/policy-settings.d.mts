// Types for policy-settings.mjs (plain JavaScript with no dependencies).
import type { Mode, PolicySettings } from "./policy-engine.mjs";

export interface PolicyDoc { v: 1; state: "watching" | "on"; since: string | undefined; godmode: boolean }
export const DEFAULT_POLICY: Readonly<PolicyDoc>;
export function parsePolicy(value: unknown): PolicyDoc | undefined;
export const HALT_MESSAGE: string;
export function parseHalt(value: unknown): { halted: boolean; since?: string; by?: string } | undefined;
export function modeOf(permissionMode: unknown, policy: PolicyDoc | undefined): Mode;
export function loadPolicySettings(data: string, now?: Date): { policy: PolicyDoc; settings: Required<Pick<PolicySettings, "autonomy" | "approvals" | "deny" | "halted" | "stops">>; trusted: string[]; damaged: string[] };
export function agentOf(sessionId: unknown): { agent?: string };
export const MAX_STOPS_BYTES: number;
export const STOPS_MAX_AGE_MS: number;
export function parseStops(value: unknown, now?: Date): Record<string, string> | undefined;
