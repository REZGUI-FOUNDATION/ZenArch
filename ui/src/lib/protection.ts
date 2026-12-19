// The protection level of a session as GET /api/agents gives it (P6-151). The server decides the level; the screen
// only says it. Pure.
export type ProtectionLevel = "watched" | "asks" | "guarded";
export interface Protection {
  level: ProtectionLevel;
  /** A higher level whose hook is installed but not seen in this session yet. */
  notSeen?: "asks" | "guarded";
  godmode: boolean;
  /** Godmode is on and was checked with test payloads only (P2-117 is not done). */
  godmodeTestOnly?: true;
}

/** The command that shows the plan of the guard (`zenarch setup --policy`): it writes nothing without `--yes`. */
export const GUARD_COMMAND = "zenarch setup --policy";

/** The button "Turn on the guard" is offered only while the policy hook is neither seen nor installed. */
export const offersGuard = (p: Protection): boolean => p.level !== "guarded" && p.notSeen !== "guarded";

/** What a session shows: one mode, never two marks side by side (audit 18/12/2026 item 2.6). */
export type ShownMode = ProtectionLevel | "godmode";

/**
 * The one effective mode of a session. In godmode Claude Code runs in bypassPermissions, so its own questions (and the
 * question hook) do not come: "Asks you" would be false, and godmode is the mode that holds. The guard still answers in
 * godmode (docs/policy.md, "The two modes"), so the explanation keeps whether it was seen. Pure.
 */
export const shownMode = (p: Protection): ShownMode => (p.godmode ? "godmode" : p.level);

/** The two sentences of the explanation: what is covered and what is not, for the mode shown. Pure. */
type ProtectKey = keyof typeof import("./i18n-protect.ts").protectEn;
export function coverKeys(p: Protection): { does: ProtectKey; not: ProtectKey } {
  if (!p.godmode) return { does: `protect.${p.level}.does` as const, not: `protect.${p.level}.not` as const };
  return p.level === "guarded" ? { does: "protect.godmode.guarded.does", not: "protect.guarded.not" } : { does: "protect.watched.does", not: "protect.godmode.not" };
}

/** The "installed, not seen yet" note: in godmode the question hook never comes, so only the guard's note is kept. */
export const notSeenOf = (p: Protection): Protection["notSeen"] => (p.godmode && p.notSeen === "asks" ? undefined : p.notSeen);
