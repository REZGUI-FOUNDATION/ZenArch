// Types for lock.mjs (the hook itself is plain JavaScript with no dependencies).

/** What the hook prints for one input: "" for nothing, or the PreToolUse deny JSON. Throws on file errors. */
export function handle(text: string, home: string, now?: Date): string;
