// The protection level of each session (P6-151, docs/design/P6-150-honest-status.md section 1). Pure: journal
// records, audit lines and the settings facts go in, one level per session comes out. Signals only (rule 13):
// a level shows only what was SEEN in that session; a hook that is installed but not seen lowers the level and says so.
//   watched : the observation hook is seen (every row has it); nothing is asked or refused.
//   asks    : the PermissionRequest hook is installed and seen in this session (a `permission-request` event, or
//             one of its own answers in the audit log). The native allow rules still apply.
//   guarded : the PreToolUse policy hook answered in this session (a refusal or a question in the audit log).
//             A line that only counted what would have asked (the three-day watch) is not an answer.
import type { JournalRecord } from "./journal.ts";
import type { InstalledGuards } from "../adapters/claude-code/hooks-installed.ts";

export type ProtectionLevel = "watched" | "asks" | "guarded";

/** Godmode has been checked live only in part: P2-117 still has "one live session in godmode" open (tasks/phase-2.md). */
export const GODMODE_LIVE_CHECKED = false;

export interface Protection {
  level: ProtectionLevel;
  /** A higher level whose hook is written in the settings but was not seen in this session yet. */
  notSeen?: "asks" | "guarded";
  /** The session runs in bypassPermissions and godmode is on in the policy. */
  godmode: boolean;
  /** Present with `godmode`: the live check P2-117 is not done, so only test payloads were tried. */
  godmodeTestOnly?: true;
}

/** The part of an audit line this reads: the actor (`agent:<session>`), the action and the hook that wrote it. */
export interface PolicyLine { actor: string; action: string; detail?: unknown }

export interface ProtectionInput {
  /** Hook records of the journal (`hook.<event>`, source claude-code). */
  records: Iterable<JournalRecord>;
  /** Audit lines whose action starts with `policy.`. */
  lines: Iterable<PolicyLine>;
  /** The settings facts; undefined when the file could not be read (nothing is then claimed). */
  installed: InstalledGuards | undefined;
  /** `godmode` of the policy document. */
  godmodeOn: boolean;
}

const rec = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});

/** The level of every session that has a hook record. Pure. */
export function protectionLevels(input: ProtectionInput): Map<string, Protection> {
  const seen = new Set<string>();
  const permissionSeen = new Set<string>();
  const bypass = new Map<string, boolean>();
  for (const r of input.records) {
    if (r.source !== "claude-code" || !r.type.startsWith("hook.")) continue;
    const d = rec(r.data);
    const id = d["session_id"];
    if (typeof id !== "string" || id === "") continue;
    seen.add(id);
    if (r.type === "hook.permission-request") permissionSeen.add(id);
    const mode = d["permission_mode"];
    if (typeof mode === "string") bypass.set(id, mode === "bypassPermissions");
  }
  const guardAnswered = new Set<string>();
  for (const l of input.lines) {
    if (!l.action.startsWith("policy.") || !l.actor.startsWith("agent:")) continue;
    const id = l.actor.slice("agent:".length);
    const d = rec(l.detail);
    if (d["hook"] === "PreToolUse" && d["counted"] !== true && (l.action === "policy.deny" || l.action === "policy.ask")) guardAnswered.add(id);
    if (d["hook"] === "PermissionRequest") permissionSeen.add(id);
  }
  const out = new Map<string, Protection>();
  for (const id of seen) {
    const asks = permissionSeen.has(id) && input.installed?.permission === true;
    const level: ProtectionLevel = guardAnswered.has(id) ? "guarded" : asks ? "asks" : "watched";
    const p: Protection = { level, godmode: input.godmodeOn && bypass.get(id) === true };
    if (level === "watched" && input.installed?.permission === true) p.notSeen = "asks";
    if (level !== "guarded" && input.installed?.policy === true) p.notSeen = "guarded";
    if (p.godmode && !GODMODE_LIVE_CHECKED) p.godmodeTestOnly = true;
    out.set(id, p);
  }
  return out;
}
