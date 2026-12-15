// Types for risk.mjs (the classifier itself is plain JavaScript with no dependencies).
import type { ActionKind } from "../core/autonomy.ts";

export type Level = "L0" | "L1" | "L2" | "L3" | "L4";
export interface Classified { level: Level; kind: ActionKind; why: string }
export interface ClassifyRequest { tool: unknown; input?: unknown; cwd?: string; home?: string }
export interface ShellContext { cwd: string; home: string; tool: string }
export interface ClassifyOptions { spend?: readonly string[]; shell?: (command: string, context: ShellContext) => Classified }

export const LEVELS: readonly Level[];
export const SHELL_TOOLS: ReadonlySet<string>;
export function higher(a: Level, b: Level): Level;
export function normPath(p: string, cwd?: string, home?: string): string;
export function isInside(p: string, dir: string): boolean;
export function isSecurityFile(p: string): boolean;
export function classify(request: ClassifyRequest, options?: ClassifyOptions): Classified;
