// Types for statusline.mjs (the wrapper itself is plain JavaScript with no dependencies).

/** The rate_limits object of a status line payload, or undefined when it is missing or not an object. */
export function extractRateLimits(text: string): Record<string, unknown> | undefined;

/** Save { ts, rate_limits } to <home>/sensors/rate-limits.json. */
export function saveRateLimits(home: string, limits: unknown, now?: Date): void;

/** Run the user's own command through the shell with the given stdin; stdout bytes, empty on any failure or after 2 s. */
export function runUserCommand(command: string | undefined, input: Uint8Array): Promise<Uint8Array>;
