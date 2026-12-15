// The risk level of each pending permission request (P2-023, design docs/design/P2-030-policy-engine.md).
// The policy engine gives the level: L0 to L3 from the classifier, L4 when the fixed deny list matches.
// Only the level goes to the card; the engine's settings are not needed for it.
import { homedir } from "node:os";
import { evaluate } from "../sensors/policy-engine.mjs";
import type { Level } from "../sensors/risk.mjs";
import type { PendingDecision } from "./decisions.ts";

export type RiskedDecision = PendingDecision & { risk: Level };

/** Each request with its level. `data` is ZenArch's data home, `userHome` the user's home folder. */
export function withRisk(list: readonly PendingDecision[], data: string, userHome: string = homedir()): RiskedDecision[] {
  return list.map((d) => ({ ...d, risk: evaluate({ tool: d.tool_name, input: d.tool_input, home: userHome, data, ...(d.cwd !== undefined ? { cwd: d.cwd } : {}) }).level }));
}
