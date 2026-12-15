// Types for shell.mjs (the splitter itself is plain JavaScript with no dependencies).

export interface SimpleCommand { words: string[]; redirects: string[] }
export interface Split { commands: SimpleCommand[]; ok: boolean }

export function commandName(word: string | undefined): string;
export function splitShell(text: string, dialect?: "bash" | "powershell", depth?: number): Split;
export function stripWrappers(words: readonly string[]): string[];
