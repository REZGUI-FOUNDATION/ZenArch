// Autonomy per agent, project and kind of action (task P4-033, design docs/design/P4-005-autonomy.md).
// The pure rules live in src/sensors/autonomy-rules.mjs, with no dependencies, so the policy hook
// (P2-110) runs the same code with `node` alone. This file keeps the import path of the core.

export {
  ACTION_KINDS,
  type ActionKind,
  type AutonomyRequest,
  type AutonomyRule,
  DEFAULT_DECISION,
  defaultDecision,
  type Decision,
  describeRule,
  FLOORS,
  type Resolved,
  resolveAutonomy,
  stricter,
} from "../sensors/autonomy-rules.mjs";
