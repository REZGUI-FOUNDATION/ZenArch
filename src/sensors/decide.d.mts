// Types for decide.mjs (the decision hook is plain JavaScript with no dependencies).

export interface PendingRequest {
  v: 1; id: string; ts: string; expires: string; tool_name: string; tool_input: unknown;
  session_id: string | undefined; agent_id: string | undefined; cwd: string | undefined; permission_mode: string | undefined;
  /** The waiting hook process, set by the script itself. */
  pid?: number;
}
export type HookOutput = { hookSpecificOutput: { hookEventName: "PermissionRequest"; decision: { behavior: "allow" | "deny"; message?: string } } };

/** The wait in ms from ZENARCH_DECIDE_WAIT_MS (0 to 120000), else 120000. */
export function waitMs(env?: Record<string, string | undefined>): number;
/** The redacted pending record for a PermissionRequest payload, or undefined for anything else. */
export function pendingRequest(text: string, id: string, now?: Date, wait?: number): PendingRequest | undefined;
/** The hook output for an answer file's text, or undefined unless it is a clean allow or deny. */
export function hookOutput(text: string): HookOutput | undefined;
/** The output only when the answer's mac matches the key (P2-119); else the reason it was refused. */
export function verifiedOutput(text: string, id: string, key: string | undefined): { output: HookOutput; reason?: undefined } | { output?: undefined; reason: "no-key" | "malformed" | "bad-mac" };
/** One journal line `decision.refused` with the request id and the reason. */
export function logRefused(home: string, id: string, reason: string, now?: Date): void;
/** The policy engine's allow or deny before the card (P2-036), with its inbox line; undefined means the card. */
export function engineAnswer(text: string, data: string, userHome?: string, now?: Date): { output: HookOutput; entry: import("./policy-inbox.mjs").InboxEntry | undefined } | undefined;
/** Write `<home>/decisions/pending/<id>.json` (temp file + rename, owner-only); the answers folder is made too. */
export function writePending(home: string, record: PendingRequest): void;
