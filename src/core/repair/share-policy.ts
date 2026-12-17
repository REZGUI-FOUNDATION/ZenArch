// The decision on one sending of a shared repair (P6-107): the action `repair.share`, a publish outside this PC. The
// policy engine looks first, so the emergency stop, the deny lists and a rule of the human win. A publish always asks.
// The human's click is the answer to that question; for ZenArch itself the standing choice `always` is, for exactly
// this kind, this one repository and only while the choice holds. Nobody else may ask.
import { evaluate } from "../../sensors/policy-engine.mjs";
import type { PolicyDecision } from "../../sensors/policy-engine.mjs";
import { resolveAutonomy } from "../../sensors/autonomy-rules.mjs";
import { loadPolicySettings } from "../../sensors/policy-settings.mjs";
import type { ActionEnvelope } from "../actions.ts";
import { loadShare } from "./share.ts";

/** Who acts when ZenArch shares by the standing choice. */
export const SHARE_SOURCE = Object.freeze({ kind: "automation", id: "share" } as const);

export function decideShare(home: string, a: ActionEnvelope): PolicyDecision {
  const say = (decision: PolicyDecision["decision"], rule: string, why: string): PolicyDecision => ({ decision, level: "L3", kind: "publish", rule, why });
  const own = a.source.kind === SHARE_SOURCE.kind && a.source.id === SHARE_SOURCE.id;
  if (a.source.kind !== "human" && !own) return say("deny", "share", "Refused: only the human shares a repair.");
  const loaded = loadPolicySettings(home);
  if (loaded.damaged.length > 0) return say("deny", "settings", `Refused: the ${loaded.damaged.join(", ")} settings are damaged.`);
  const agent = a.source.id ?? a.source.kind;
  const policy = evaluate({ source: a.source.kind, agent, trusted: false, mode: "normal", tool: "mcp__zenarch__repair_share", input: { repository: a.target, ...a.params }, data: home }, loaded.settings);
  if (policy.decision === "deny") return policy;
  if (!own) return say("ask", policy.rule, policy.why);
  if (resolveAutonomy(loaded.settings.autonomy ?? [], { agent, kind: "publish" }).rule?.decision === "ask") return say("ask", "autonomy", "Asks: a rule of yours says that a publish asks.");
  let always = false;
  try {
    always = loadShare(home).mode === "always";
  } catch {
    // silent: damaged: no standing yes
  }
  return always ? say("allow", "share-always", "Allowed: you chose to always share a repair that passed every check.") : say("ask", "share", "Asks: a repair is shared only with your yes.");
}
