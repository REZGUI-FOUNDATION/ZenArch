// Types for shell-risk.mjs (plain JavaScript with no dependencies).
import type { Classified, ShellContext } from "./risk.mjs";

export function classifyWords(words: readonly string[], redirects: readonly string[], cwd: string, home: string): Classified;
export function classifyShell(command: string, context?: Partial<ShellContext>): Classified;
