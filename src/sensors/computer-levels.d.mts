// Types for computer-levels.mjs (plain JavaScript with no dependencies).
import type { Classified } from "./risk.mjs";

export interface ComputerAction { verb: string; url?: string; text?: string }
export interface ComputerHosts { payments?: readonly string[]; security?: readonly string[] }
export type ToolReader = (input: unknown) => ComputerAction;

export const VERBS: Readonly<Record<string, readonly [string, string]>>;
export const TOOLS: Readonly<Record<string, ToolReader>>;
export const MAX_TEXT: number;
export function onHost(host: string, list: readonly string[] | undefined): boolean;
export function hasCardNumber(text: string): boolean;
export function classifyAction(action: ComputerAction, hosts?: ComputerHosts): Classified;
export function classifyComputer(tool: unknown, input: unknown, hosts?: ComputerHosts, tools?: Readonly<Record<string, ToolReader>>): Classified | undefined;
