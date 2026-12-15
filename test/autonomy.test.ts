import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { type AutonomyRule, resolveAutonomy } from "../src/core/autonomy.ts";

const rules: AutonomyRule[] = [
  { kind: "edit-project-files", decision: "ask" },
  { kind: "edit-project-files", project: "site", decision: "allow" },
  { kind: "edit-project-files", agent: "reviewer", decision: "deny" },
  { kind: "edit-project-files", agent: "builder", project: "site", decision: "allow" },
  { kind: "run-shell", decision: "allow" },
  { kind: "run-shell", decision: "deny" },
  { kind: "publish", decision: "allow" },
  { kind: "change-autonomy", agent: "builder", decision: "allow" },
];

describe("autonomy rules (P4-033)", () => {
  it("the most specific rule wins: agent and project, agent, project, kind", () => {
    assert.equal(resolveAutonomy(rules, { agent: "builder", project: "site", kind: "edit-project-files" }).decision, "allow");
    assert.equal(resolveAutonomy(rules, { agent: "reviewer", project: "site", kind: "edit-project-files" }).decision, "deny", "agent beats project");
    assert.equal(resolveAutonomy(rules, { agent: "other", project: "site", kind: "edit-project-files" }).decision, "allow");
    assert.equal(resolveAutonomy(rules, { agent: "other", project: "docs", kind: "edit-project-files" }).decision, "ask");
  });

  it("on a tie the strictest decision wins", () => {
    const r = resolveAutonomy(rules, { kind: "run-shell" });
    assert.equal(r.decision, "deny");
    assert.equal(r.why, "rule run-shell: deny");
  });

  it("floors hold even against an allow rule", () => {
    const pub = resolveAutonomy(rules, { kind: "publish" });
    assert.equal(pub.decision, "ask");
    assert.match(pub.why, /never below ask/);
    assert.equal(resolveAutonomy(rules, { agent: "builder", kind: "change-autonomy" }).decision, "ask");
    assert.equal(resolveAutonomy([{ kind: "publish", decision: "deny" }], { kind: "publish" }).decision, "deny", "a floor never loosens");
  });

  it("with no rule the default table applies (board Q4); there is no global switch", () => {
    assert.deepEqual(resolveAutonomy([], { kind: "read" }), { decision: "allow", why: "no rule: the default table says allow" });
    assert.equal(resolveAutonomy([], { kind: "edit-project-files", project: "app", trusted: true }).decision, "allow");
    assert.equal(resolveAutonomy([], { kind: "edit-project-files", project: "app" }).decision, "ask", "not trusted");
    assert.equal(resolveAutonomy([], { kind: "edit-project-files", trusted: true }).decision, "ask", "no project");
    for (const kind of ["run-shell", "git-push", "send-message", "spend"] as const) assert.equal(resolveAutonomy([], { kind, project: "app", trusted: true }).decision, "ask", kind);
    assert.equal(resolveAutonomy([], { kind: "publish", trusted: true }).decision, "ask");
    assert.equal(resolveAutonomy([{ kind: "read", decision: "deny" }], { kind: "read" }).decision, "deny", "a rule beats the default");
    assert.equal(resolveAutonomy(rules, { kind: "git-push" }).decision, "ask");
  });
});
