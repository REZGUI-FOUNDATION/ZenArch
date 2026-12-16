// Types for trusted-folders.mjs (plain JavaScript with no dependencies).
export interface Places { home: string; data: string }
export function folderProblem(folder: unknown, places: Places): string | undefined;
export function isTrustedFolder(trusted: readonly unknown[], cwd: unknown, places: Places): boolean;
export function sessionTrusted(trusted: readonly unknown[], payload: { cwd?: unknown; permission_mode?: unknown }, places: Places): boolean;
