// The policy document in the control state (P2-034, contract docs/design/P2-030-policy-engine.md):
// <home>/control/policy.json holds the state (watching or on), the start of the watch and whether sessions
// started in bypassPermissions get the godmode rules. The hook reads it with src/sensors/policy-settings.mjs.
// Only the human changes it; a change from any other source is refused, audited (`policy.refused`) and
// nothing is written. Every accepted change is audited as `policy.change`, before and after.
import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import { DEFAULT_POLICY, type PolicyDoc, parsePolicy } from "../sensors/policy-settings.mjs";

export const POLICY_DOC = "policy";

/** Thrown when a change does not come from the human. */
export class PolicyRefused extends Error {
  override name = "PolicyRefused";
}

/** The saved policy; the defaults when the file is missing. A damaged file throws: nothing is guessed. */
export function readPolicy(home: string): PolicyDoc {
  const raw = readDoc(home, POLICY_DOC);
  if (raw === undefined) return { ...DEFAULT_POLICY };
  const parsed = parsePolicy(raw);
  if (parsed === undefined) throw new Error("the policy settings are damaged");
  return parsed;
}

export interface PolicyChange { godmode?: boolean; state?: "watching" | "on"; since?: string }

/** Apply a change. Only `source.kind === "human"` may; the caller proves that (write route checks). */
export function savePolicy(home: string, source: Source, change: PolicyChange, now: Date = new Date()): PolicyDoc {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "policy.refused", detail: { reason: "only the human changes the policy" } }, { at: now });
    throw new PolicyRefused(`the policy can only be changed by the human, not by ${source.kind}`);
  }
  const before = readPolicy(home);
  const after = parsePolicy({ ...before, ...change });
  if (after === undefined) throw new Error("invalid policy change");
  writeDoc(home, POLICY_DOC, after);
  audit.append({ actor: who, action: "policy.change", detail: { before: describe(before), after: describe(after) } }, { at: now });
  return after;
}

const describe = (p: PolicyDoc): string => `state ${p.state}${p.since ? ` since ${p.since}` : ""}, godmode ${p.godmode ? "on" : "off"}`;
