// Types for observe.mjs (the hook itself is plain JavaScript with no dependencies).

/** The data root: ZENARCH_HOME when it is an absolute path, else ~/.zenarch. */
export function dataHome(env?: Record<string, string | undefined>, userHome?: string): string | undefined;

/** The journal type for a hook event name, for example PreToolUse -> hook.pre-tool-use. */
export function eventType(name: unknown): string;

/** Copy of a value with every string over 2000 characters cut and marked. */
export function truncateStrings(value: unknown, depth?: number): unknown;
/** Keeps only the size, keys and yes/no and number fields of `tool_response` (board 19/12/2026). */
export function trimResponse<T extends Record<string, unknown>>(parsed: T): T & { tool_response?: Record<string, unknown> };

export interface BuiltEvent {
  type: string;
  data: unknown;
  session: string | undefined;
  event: string;
}

/** Turn the raw stdin text into an event; bad input gives a minimal event with an error note. */
export function buildEvent(text: string, tooBig: boolean): BuiltEvent;

/** Write the journal line and the heartbeat under `home`. */
export function record(home: string, built: BuiltEvent, now?: Date): void;
