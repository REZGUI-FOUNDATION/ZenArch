// The Claude model and effort picked under the box (P1-040). Kept in the browser; used when a new Claude chat
// starts (the server allow-lists the same words, P1-039). A running session keeps the model it started with.
export const CLAUDE_MODELS = ["fable", "opus", "sonnet", "haiku"] as const;
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type ClaudeModel = (typeof CLAUDE_MODELS)[number];
export type Effort = (typeof EFFORTS)[number];
/** Permission modes (P1-046), the same allow-list as the server. bypassPermissions is godmode (board 14/12/2026). */
export const MODES = ["manual", "acceptEdits", "plan", "auto", "bypassPermissions"] as const;
export type Mode = (typeof MODES)[number];
export interface ClaudeChoice { model?: ClaudeModel; effort?: Effort; mode?: Mode }

const KEY = "zenarch:claude-choice";

/** A stored value, field by field; anything unknown is dropped. Pure. */
export function parseChoice(raw: string | null): ClaudeChoice {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? "{}");
  } catch {
    return {};
  }
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  const out: ClaudeChoice = {};
  if ((CLAUDE_MODELS as readonly unknown[]).includes(o["model"])) out.model = o["model"] as ClaudeModel;
  if ((EFFORTS as readonly unknown[]).includes(o["effort"])) out.effort = o["effort"] as Effort;
  if ((MODES as readonly unknown[]).includes(o["mode"])) out.mode = o["mode"] as Mode;
  return out;
}

export function readChoice(): ClaudeChoice {
  try {
    return parseChoice(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

/** Save the model and effort; the stored permission mode stays unless `c` names one (the two menus save apart). */
export function saveChoice(c: ClaudeChoice): void {
  const prev = readChoice().mode;
  const out: ClaudeChoice = { ...c };
  if (!("mode" in c) && prev !== undefined) out.mode = prev;
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
  } catch {
    // silent: private mode: the choice lasts for this page only
  }
}

/** Save the permission mode alone; undefined means Claude Code's own default. */
export function saveMode(m: Mode | undefined): void {
  const { mode: _old, ...rest } = readChoice();
  try {
    localStorage.setItem(KEY, JSON.stringify(m === undefined ? rest : { ...rest, mode: m }));
  } catch {
    // silent: private mode: the choice lasts for this page only
  }
}

/** The display name of a model alias: "opus" becomes "Opus". Pure. */
export const modelName = (m: ClaudeModel): string => m.charAt(0).toUpperCase() + m.slice(1);

// Godmode is one switch for the person (board 18/12/2026): the top bar's godmode and Bypass permissions under the box turn
// on and off together. A bypass chat while godmode is off would get the normal rules and stop at cards (ModeSwitch.tsx).

/** The chat's mode after the top bar's godmode reads `now` (it read `before`). Pure. */
export function modeAfterGodmode(mode: Mode | undefined, before: boolean | undefined, now: boolean | undefined): Mode | undefined {
  if (now === false && mode === "bypassPermissions") return undefined;
  if (now === true && before === false) return "bypassPermissions";
  return mode;
}

/** What the top bar's godmode chip says (board 18/12/2026): "on" only when the chat is in Bypass permissions and godmode is
 *  allowed; "allowed" alone is not on, so it reads "off" with a "Turn on" that does what picking Bypass does. Pure. */
export function godmodeShown(mode: Mode | undefined, god: boolean | undefined, stopped: boolean): "on" | "off" | "stopped" | "unknown" {
  if (stopped) return "stopped";
  if (god === undefined) return "unknown";
  return god && mode === "bypassPermissions" ? "on" : "off";
}

/** The chat mode the chip's button picks: "Turn on" is Bypass, "Turn off" is back to Claude Code's default. Pure. */
export const chipPick = (on: boolean): Mode | undefined => (on ? "bypassPermissions" : undefined);

/** What the top bar's godmode must become when the chat's mode goes from `prev` to `next`: true, false, or undefined (as it is). Pure. */
export function godmodeAfterPick(prev: Mode | undefined, next: Mode | undefined, god: boolean | undefined): boolean | undefined {
  if (next === "bypassPermissions") return god === true ? undefined : true;
  if (prev === "bypassPermissions" && god === true) return false;
  return undefined;
}
