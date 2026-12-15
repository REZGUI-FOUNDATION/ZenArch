// Types for policy-inbox.mjs (plain JavaScript with no dependencies).
import type { PolicyDecision } from "./policy-engine.mjs";

export interface InboxContext { session?: string; tool?: string; mode?: string; source?: string; hook?: string; counted?: boolean }
export interface InboxEntry {
  v: 1; ts: string; session?: string; tool?: string; mode: "normal" | "godmode"; source: string; hook?: string;
  decision: PolicyDecision["decision"]; level: PolicyDecision["level"]; kind: PolicyDecision["kind"]; rule?: string; counted?: true;
}
export function inboxFile(data: string): string;
export function inboxEntry(result: Pick<PolicyDecision, "decision" | "level" | "kind" | "rule">, context: InboxContext, now?: Date): InboxEntry;
export function appendInbox(data: string, entry: InboxEntry): void;
