// Types for policy.mjs (the hook itself is plain JavaScript with no dependencies).
import type { InboxEntry } from "./policy-inbox.mjs";
import type { loadPolicySettings } from "./policy-settings.mjs";

export interface HookOutput { hookSpecificOutput: { hookEventName: "PreToolUse"; permissionDecision: "deny" | "ask"; permissionDecisionReason: string } }
export function decide(text: string, options?: { data?: string; home?: string; load?: typeof loadPolicySettings; now?: Date }): { output?: HookOutput; entry?: InboxEntry };
