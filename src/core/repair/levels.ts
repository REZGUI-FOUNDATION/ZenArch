// The repair levels (P6-096, design docs/design/P6-090-self-repair.md, "Levels"). This table is core code: no
// setting, lesson or shared repair reaches it. A repair names steps; the level is the highest of its steps, read
// here and never taken from the repair. A step this table does not know is level 4, and level 4 is refused in both
// modes, also for the human: ZenArch never loosens a protection, deletes a log or ends an agent session to repair.
import { loadPolicySettings } from "../../sensors/policy-settings.mjs";
import { evaluate } from "../../sensors/policy-engine.mjs";
import type { PolicyDecision } from "../../sensors/policy-engine.mjs";
import type { ActionEnvelope } from "../actions.ts";
import { lessonState } from "./lessons.ts";
import { readRepairOutside } from "./setting.ts";
import { levelOf, STEPS } from "./steps-table.ts";
import type { RepairLevel } from "./steps-table.ts";

export { levelOf, STEPS };
export type { RepairLevel };

/**
 * The only repairs that act while a policy document is damaged, one fixed remedy and one fixed step per document.
 * Each result is at least as strict as the safe reading: stopped, godmode off, no trust, no rule that allows,
 * no remembered approval. The personal deny list is not here: a lost entry cannot be excluded, so it asks.
 */
export const SAFE_REPAIRS: Readonly<Record<string, { remedy: string; step: string }>> = Object.freeze({
  halt: { remedy: "halt-stopped", step: "document.safe" },
  policy: { remedy: "policy-strict", step: "document.safe" },
  autonomy: { remedy: "autonomy-strict", step: "document.safe" },
  approvals: { remedy: "approvals-none", step: "document.safe" },
  "budget-stops": { remedy: "stops-again", step: "document.own" },
});
/** Who acts when ZenArch repairs itself. */
export const REPAIR_SOURCE = Object.freeze({ kind: "automation", id: "repair" } as const);
/** The remedy that puts back the last good copy of a document, only after the human said yes. */
export const RESTORE = "document-restore";

/** The godmode switch in the top bar. Anything unreadable means off. */
function godmodeOn(home: string): boolean {
  const { policy, damaged } = loadPolicySettings(home);
  return !damaged.includes("policy") && policy.godmode === true;
}

/** True when level 3 may run alone: both switches of the human say so. Anything unreadable means no. */
export const outsideAlone = (home: string): boolean => godmodeOn(home) && readRepairOutside(home) === "godmode";

/** Decide one `repair.run`. The policy engine looks too, and the stricter answer wins. Reads the settings only. */
export function decideRepair(home: string, a: ActionEnvelope, now: Date = new Date()): PolicyDecision {
  const steps = a.params["steps"] as string[];
  const remedy = a.params["remedy"] as string;
  const level = levelOf(steps);
  const say = (decision: PolicyDecision["decision"], rule: string, why: string): PolicyDecision => ({ decision, level: `L${level}` as PolicyDecision["level"], kind: "call-mcp-tool", rule, why });
  if (a.source.kind !== "human" && !(a.source.kind === REPAIR_SOURCE.kind && a.source.id === REPAIR_SOURCE.id)) return say("deny", "repair-level", "Refused: only ZenArch and the human start a repair.");
  if (level === 4) return say("deny", "repair-level", "Refused: ZenArch never does this to repair itself, in any mode.");

  const loaded = loadPolicySettings(home);
  const doc = /^control:(.+)$/.exec(a.target)?.[1] ?? "";
  const human = a.source.kind === "human";
  const safe = Object.hasOwn(SAFE_REPAIRS, doc) ? SAFE_REPAIRS[doc] : undefined;
  const fixed = safe !== undefined && loaded.damaged.includes(doc) && remedy === safe.remedy && steps.length === 1 && steps[0] === safe.step;
  if (steps.includes("document.safe") && !fixed) return say("deny", "repair-level", "Refused: this step is only for its own damaged policy document.");
  if (loaded.damaged.length > 0 && !fixed) {
    // Putting back a copy always asks (STEPS), so letting it past here can only end in a question or the human's yes.
    const copy = loaded.damaged.includes(doc) && remedy === RESTORE && steps.length === 1 && steps[0] === "document.restore";
    if (!copy) return say("deny", "settings", `Refused: the ${loaded.damaged.join(", ")} settings are damaged.`);
  }
  // A damaged stop file reads as stopped. The one repair allowed then writes "stopped" into it.
  const settings = fixed && doc === "halt" ? { ...loaded.settings, halted: false } : loaded.settings;
  const policy = evaluate({ source: a.source.kind, ...(a.source.id === undefined ? {} : { agent: a.source.id }), trusted: false, mode: "normal", tool: "mcp__zenarch__repair_run", input: { path: a.target, remedy }, data: home }, settings);
  if (policy.decision === "deny") return { ...policy, level: `L${level}` as PolicyDecision["level"] };
  if (policy.decision === "ask" && policy.rule.startsWith("autonomy:") && !human) return say("ask", policy.rule, policy.why);
  // What ZenArch learned (P6-100): it may ask where the table would not, and a promotion the human gave to this one
  // remedy stands for `repairOutside`, never for the godmode switch, never for a step that always asks.
  const learned = lessonState(home, a.params["symptom"], remedy, steps, now);
  if (learned === "demoted" && !human) return say("ask", "repair-lesson", "Asks: this repair failed twice in a row.");
  // Not the core's own (P6-102): it asks at every level, also 0, until the human promoted it for what it did here.
  if (a.params["origin"] !== undefined && !human && learned !== "promoted") return say("ask", "repair-shared", "Asks: this repair did not come from the core, and you did not let it run alone.");
  if (level < 3) return say("allow", "repair-level", `Allowed: a repair of level ${level} inside ZenArch.`);
  if (human) return say("allow", "repair-level", "Allowed: the human said yes to this repair.");
  if (steps.some((s) => STEPS[s]!.asks === true)) return say("ask", "repair-level", "Asks: nothing proves that you accepted exactly this before.");
  if (outsideAlone(home)) return say("allow", "repair-level", "Allowed: you let ZenArch put its own entries back in godmode.");
  if (learned === "promoted" && godmodeOn(home)) return say("allow", "repair-lesson", "Allowed: you let this one repair run alone in godmode.");
  return say("ask", "repair-level", "Asks: this repair changes something outside ZenArch.");
}
