// The diff of a profile and its undo snapshot (task P8-063, design docs/design/P8-060-profiles.md).
// Pure: the current state and a checked profile in, one shown line per change out. Nothing applies here:
// the human sees every line and confirms once; P8-069 sends the confirmed lines through requestAction.
// Plugins are never in the diff as changes: each one is a registry install the human starts (P8-043).
import type { AutonomyRule, Decision } from "./autonomy.ts";
import type { Profile } from "./profile.ts";
import type { QuietHours } from "./quiet-hours.ts";

/** What a profile can change, as it is now. Autonomy holds every rule; the profile touches kind-wide ones only. */
export interface ProfileState {
  level: Profile["level"];
  tabsOff: string[];
  autonomy: AutonomyRule[];
  quietHours: QuietHours;
}

export type DiffLine =
  | { part: "level"; text: string; to: Profile["level"] }
  | { part: "tab"; text: string; tab: string; off: boolean }
  | { part: "autonomy"; text: string; kind: AutonomyRule["kind"]; to: Decision }
  | { part: "quiet"; text: string; to: QuietHours };

/** The values before the change, kept so one undo can put them back. Only the parts the diff touches. */
export interface UndoSnapshot { v: 1; profile: string; level?: ProfileState["level"]; tabsOff?: string[]; autonomy?: AutonomyRule[]; quietHours?: QuietHours }

const LEVEL_NAME: Record<Profile["level"], string> = { seat: "Central Command", ops: "Operations room", hq: "Headquarters" };
const VERB: Record<Decision, string> = { allow: "Run without asking", ask: "Ask first", deny: "Refuse" };
const kindWide = (r: AutonomyRule): boolean => r.agent === undefined && r.project === undefined;

export function profileDiff(state: ProfileState, profile: Profile): { lines: DiffLine[]; undo: UndoSnapshot } {
  const lines: DiffLine[] = [];
  const undo: UndoSnapshot = { v: 1, profile: profile.id };
  if (profile.level !== state.level) {
    lines.push({ part: "level", text: `Switch the view to ${LEVEL_NAME[profile.level]}`, to: profile.level });
    undo.level = state.level;
  }
  const want = new Set<string>(profile.tabs.off);
  // A profile names the tabs it turns off; a tab it does not name is turned back on.
  for (const tab of new Set([...state.tabsOff, ...want])) {
    if (tab === "settings" || want.has(tab) === state.tabsOff.includes(tab)) continue;
    lines.push({ part: "tab", text: `${want.has(tab) ? "Turn off" : "Turn on"} the ${tab} tab`, tab, off: want.has(tab) });
  }
  if (lines.some((l) => l.part === "tab")) undo.tabsOff = [...state.tabsOff];
  for (const rule of profile.autonomy) {
    const now = state.autonomy.find((r) => kindWide(r) && r.kind === rule.kind)?.decision;
    if (now === rule.decision) continue;
    lines.push({ part: "autonomy", text: `${VERB[rule.decision]}: ${rule.kind}${now === undefined ? "" : ` (now: ${VERB[now].toLowerCase()})`}`, kind: rule.kind, to: rule.decision });
  }
  if (lines.some((l) => l.part === "autonomy")) undo.autonomy = state.autonomy.map((r) => ({ ...r }));
  const q = profile.attention.quietHours;
  if (q !== null && JSON.stringify(q) !== JSON.stringify(state.quietHours)) {
    lines.push({ part: "quiet", text: q.on ? `Quiet hours from ${q.from} to ${q.to}; ${q.passes} alerts still pass` : "Turn quiet hours off", to: q });
    undo.quietHours = { ...state.quietHours };
  }
  return { lines, undo };
}

/** The state after the undo snapshot is put back: only the parts the snapshot holds change. */
export function restore(state: ProfileState, undo: UndoSnapshot): ProfileState {
  return {
    level: undo.level ?? state.level,
    tabsOff: undo.tabsOff !== undefined ? [...undo.tabsOff] : state.tabsOff,
    autonomy: undo.autonomy !== undefined ? undo.autonomy.map((r) => ({ ...r })) : state.autonomy,
    quietHours: undo.quietHours ?? state.quietHours,
  };
}

/** The state after every line is applied: what P8-069 must reach, and what the tests check against. */
export function applyLines(state: ProfileState, lines: readonly DiffLine[]): ProfileState {
  const next: ProfileState = { ...state, tabsOff: [...state.tabsOff], autonomy: state.autonomy.map((r) => ({ ...r })) };
  for (const l of lines) {
    if (l.part === "level") next.level = l.to;
    else if (l.part === "tab") next.tabsOff = l.off ? [...next.tabsOff, l.tab] : next.tabsOff.filter((t) => t !== l.tab);
    else if (l.part === "quiet") next.quietHours = l.to;
    else next.autonomy = [...next.autonomy.filter((r) => !(kindWide(r) && r.kind === l.kind)), { kind: l.kind, decision: l.to }];
  }
  return next;
}
