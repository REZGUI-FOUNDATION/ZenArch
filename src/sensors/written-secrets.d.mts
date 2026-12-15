// Types for written-secrets.mjs (plain JavaScript with no dependencies).

export const WRITING_TOOLS: readonly string[];
export const MAX_SCAN_BYTES: number;

/** The written file of a hook event, or undefined when the event is not a file write. */
export function writtenFile(data: unknown): string | undefined;

/** The kinds of secret in the file, [] when clean, undefined when it is not checked. */
export function secretKinds(file: string): string[] | undefined;

export interface WrittenSecret {
  session_id: string | undefined;
  cwd: string | undefined;
  tool_name: string;
  file_path: string;
  kinds: string[];
}

/** The `secret.written` journal data for a hook event, or undefined when nothing was found. */
export function writtenSecret(data: unknown): WrittenSecret | undefined;
