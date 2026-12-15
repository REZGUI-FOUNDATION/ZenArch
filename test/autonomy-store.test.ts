// Milestone M4-E (task P4-034): the system never grants itself a permission.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { resolveAutonomy } from "../src/core/autonomy.ts";
import { AutonomyRefused, readAutonomy, readTrustedProjects, saveAutonomy, saveTrustedProjects } from "../src/core/autonomy-store.ts";

const temp = () => mkdtempSync(path.join(tmpdir(), "zen-autonomy-"));
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
const grant = [{ kind: "git-push", agent: "builder", decision: "allow" }];

describe("autonomy rules in the control state (P4-034, milestone M4-E)", () => {
  it("the human's change is saved and audited with before and after", () => {
    const home = temp();
    assert.deepEqual(readAutonomy(home), []);
    saveAutonomy(home, { kind: "human" }, grant);
    assert.deepEqual(readAutonomy(home), grant);
    assert.equal(resolveAutonomy(readAutonomy(home), { agent: "builder", kind: "git-push" }).decision, "allow");
    assert.match(audit(home), /"action":"autonomy\.change".*"after":\["git-push \(agent builder\): allow"\]/);
  });

  it("an agent, an automation or a device can never change it: refused, audited, nothing written", () => {
    const home = temp();
    for (const kind of ["agent", "automation", "device"] as const) {
      assert.throws(() => saveAutonomy(home, { kind, id: "builder" }, grant), AutonomyRefused);
    }
    assert.equal(existsSync(path.join(home, "control", "autonomy.json")), false);
    assert.equal(resolveAutonomy(readAutonomy(home), { agent: "builder", kind: "git-push" }).decision, "ask");
    assert.equal((audit(home).match(/autonomy\.refused/g) ?? []).length, 3);
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 3 });
  });

  it("refuses unknown kinds, unknown fields and bad decisions", () => {
    const home = temp();
    for (const bad of [[{ kind: "everything", decision: "allow" }], [{ kind: "read", decision: "maybe" }], [{ kind: "read", decision: "allow", global: true }], "all"]) {
      assert.throws(() => saveAutonomy(home, { kind: "human" }, bad), /invalid rules/);
    }
    assert.deepEqual(readAutonomy(home), []);
  });

  it("trusted projects (P4-036): only the human sets them, rules and list keep each other", () => {
    const home = temp();
    assert.deepEqual(readTrustedProjects(home), []);
    for (const kind of ["agent", "automation", "device"] as const) {
      assert.throws(() => saveTrustedProjects(home, { kind, id: "x" }, ["app"]), AutonomyRefused);
    }
    assert.deepEqual(readTrustedProjects(home), [], "nothing written on a refusal");
    saveAutonomy(home, { kind: "human" }, grant);
    assert.deepEqual(saveTrustedProjects(home, { kind: "human" }, ["app", "app", "site"]), ["app", "site"]);
    assert.deepEqual(readAutonomy(home), grant, "the rules are kept");
    saveAutonomy(home, { kind: "human" }, []);
    assert.deepEqual(readTrustedProjects(home), ["app", "site"], "the list is kept");
    const trusted = readTrustedProjects(home).includes("app");
    assert.equal(resolveAutonomy([], { kind: "edit-project-files", project: "app", trusted }).decision, "allow");
    assert.match(audit(home), /"action":"autonomy\.trusted".*"after":\["app","site"\]/);
    assert.throws(() => saveTrustedProjects(home, { kind: "human" }, [""]), /invalid trusted projects/);
  });
});
