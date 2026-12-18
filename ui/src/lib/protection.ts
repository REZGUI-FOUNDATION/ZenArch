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
