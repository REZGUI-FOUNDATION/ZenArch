// Autonomy per agent, project and kind of action (task P4-033, design docs/design/P4-005-autonomy.md).
// Pure: a rule table in, one decision out. Never one global switch: a rule names a kind of action and,
// optionally, an agent and a project. The most specific matching rule wins (agent and project, then agent,
// then project, then kind only); on a tie the strictest decision wins (deny, then ask, then allow).
// Floors no rule can lower: changing security settings, changing autonomy and publishing always at least ask.
// With no matching rule, the default table applies (board 15/12/2026, Q4, task P4-036): `read` is allowed,
// `edit-project-files` is allowed in a project the human marked as trusted, everything else asks. Such a result
// has no `rule`; the policy engine then applies its own default table, which agrees.
// Zero dependencies, so the policy hook runs it with `node` alone (src/core/autonomy.ts re-exports it).

export const ACTION_KINDS = Object.freeze([
  "read",
  "edit-project-files",
  "run-shell",
  "fetch-web",
  "call-mcp-tool",
  "git-push",
  "publish",
  "send-message",
  "spend",
  "change-security-settings",
  "change-autonomy",
]);

/** Kinds that never go below "ask", whatever a rule says. */
export const FLOORS = Object.freeze({ "change-security-settings": "ask", "change-autonomy": "ask", publish: "ask" });
export const DEFAULT_DECISION = "ask";

const STRICT = { allow: 0, ask: 1, deny: 2 };
export const stricter = (a, b) => (STRICT[a] >= STRICT[b] ? a : b);

// 3 = agent and project, 2 = agent only, 1 = project only, 0 = kind only; -1 = does not match.
function specificity(rule, req) {
  if (rule.kind !== req.kind) return -1;
  if (rule.agent !== undefined && rule.agent !== req.agent) return -1;
  if (rule.project !== undefined && rule.project !== req.project) return -1;
  return (rule.agent !== undefined ? 2 : 0) + (rule.project !== undefined ? 1 : 0);
}

/** The decision for one request. */
export function resolveAutonomy(rules, req) {
  let best;
  let bestScore = -1;
  for (const rule of rules) {
    const score = specificity(rule, req);
    if (score < 0) continue;
    if (score > bestScore || (score === bestScore && best && STRICT[rule.decision] > STRICT[best.decision])) {
      best = rule;
      bestScore = score;
    }
  }
  const chosen = best?.decision ?? defaultDecision(req);
  const floor = FLOORS[req.kind];
  const decision = floor ? stricter(chosen, floor) : chosen;
  const why = best ? `rule ${describeRule(best)}` : `no rule: the default table says ${chosen}`;
  const floored = decision !== chosen ? `; ${req.kind} is never below ${floor}` : "";
  return best ? { decision, rule: best, why: why + floored } : { decision, why: why + floored };
}

/** The default table, used when no rule matches. */
export function defaultDecision(req) {
  if (req.kind === "read") return "allow";
  if (req.kind === "edit-project-files" && req.trusted === true && req.project !== undefined) return "allow";
  return DEFAULT_DECISION;
}

/** "kind for agent X in project Y: decision", for audit lines and the UI. */
export function describeRule(rule) {
  const scope = [rule.agent !== undefined ? `agent ${rule.agent}` : "", rule.project !== undefined ? `project ${rule.project}` : ""].filter(Boolean).join(", ");
  return `${rule.kind}${scope ? ` (${scope})` : ""}: ${rule.decision}`;
}
