// Types for secrets.mjs (the sensor itself is plain JavaScript with no dependencies).

/** How many secrets of each type were replaced. */
export type Found = Record<string, number>;

/** Replace every secret in a string with [REDACTED:<type>]. */
export function redact(text: string): { text: string; found: Found };

/** Copy a JSON-like value with all strings redacted; values under secret-like keys are replaced whole. */
export function redactDeep(value: unknown): { value: unknown; found: Found };

/** True when a key name (password, token, api_key, cookie, ...) says its value is secret. */
export function isSecretKey(key: string): boolean;
