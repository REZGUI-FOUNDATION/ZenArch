// Types for deny-list.mjs (plain JavaScript with no dependencies).

export interface DenyCase { id: "D1" | "D2" | "D3" | "D4" | "D5" | "D6"; why: string; match: (facts: unknown) => boolean }
export interface DenyRequest { tool: string; input?: unknown; cwd?: string; home?: string; data?: string }

export function facts(request: DenyRequest): unknown;
export const DENY_LIST: readonly DenyCase[];
export function fixedDeny(request: DenyRequest): DenyCase | undefined;
