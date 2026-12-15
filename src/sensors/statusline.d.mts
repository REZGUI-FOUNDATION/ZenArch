// Types for statusline.mjs (the wrapper itself is plain JavaScript with no dependencies).

/** The rate_limits object of a status line payload, or undefined when it is missing or not an object. */
export function extractRateLimits(text: string): Record<string, unknown> | undefined;

/** Save { ts, rate_limits } to <home>/sensors/rate-limits.json. */
export function saveRateLimits(home: string, limits: unknown, now?: Date): void;

/** Git Bash for this Windows machine (CLAUDE_CODE_GIT_BASH_PATH, then git.exe on PATH, then usual folders), or undefined. */
export function findGitBash(env?: NodeJS.ProcessEnv, exists?: (file: string) => boolean): string | undefined;

/** How to start the user's command: Windows uses Git Bash, else PowerShell; other systems use sh. */
export function shellFor(
  command: string,
  platform?: NodeJS.Platform,
  env?: NodeJS.ProcessEnv,
  exists?: (file: string) => boolean,
): { file: string; args: string[]; shell: boolean };

/** The user's command time limit: ZENARCH_STATUSLINE_TIMEOUT_MS when it is a whole number from 100 to 30000, else 2000 ms. */
export function childTimeoutMs(value?: string): number;

/** Run the user's own command through Claude Code's shell with the given stdin; stdout bytes, empty on any failure or after the time limit (2 s by default). */
export function runUserCommand(command: string | undefined, input: Uint8Array): Promise<Uint8Array>;

/** The allow-listed fields of one session's status line (P1-045): model, effort, context and cache state. */
export interface SessionLineFields { model?: string; effort?: string; contextPct?: number; contextSize?: number; cacheWarm?: boolean; cacheExpiresAt?: number; /** cost.total_cost_usd: an estimate at list price, not a bill (P5-017). */ costUsd?: number }

/** The session id and its allow-listed fields from a status line payload, or undefined. */
export function extractSessionLine(text: string): { session: string; line: SessionLineFields } | undefined;

/** Save { ts, ...line } to <home>/sensors/lines/<session>.json. */
export function saveSessionLine(home: string, session: string, line: SessionLineFields, now?: Date): void;
