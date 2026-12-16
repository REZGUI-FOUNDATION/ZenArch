import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { planInstall, defaultSensorPaths } from "../src/adapters/claude-code/setup.ts";
import { planPolicy, planPolicyRemove, policyDenyRules, rulePath } from "../src/adapters/claude-code/setup-policy.ts";
import { runSetup } from "../src/cli/setup.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const SCRIPT = "/opt/zenarch/dist/sensors/policy.mjs";

describe("zenarch setup --policy (P2-116)", () => {
  it("adds the policy hook with onFailure block and the deny rules of D1 and D2", () => {
    const { next, changes } = planPolicy({ hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "mine" }] }] } }, SCRIPT, "/home/u/.zenarch");
    const groups = (next["hooks"] as Record<string, unknown[]>)["PreToolUse"]!;
    assert.equal(groups.length, 2, "the user's own hook stays");
    assert.deepEqual(groups[1], { matcher: "*", hooks: [{ type: "command", command: `node "${SCRIPT}"`, timeout: 5, onFailure: "block" }] });
    assert.deepEqual((next["permissions"] as { deny: string[] }).deny, [
      "Read(~/.claude/.credentials.json)",
      "Edit(~/.claude/.credentials.json)",
      "Edit(//home/u/.zenarch/control/**)",
      "Edit(//home/u/.zenarch/decisions/**)",
      "Edit(//home/u/.zenarch/audit/**)",
      "Edit(//home/u/.zenarch/policy/**)",
      "Read(//home/u/.zenarch/decisions/answer.key)",
      "Read(//home/u/.zenarch/auth-token)",
    ]);
    assert.equal(changes.length, 2);
    assert.deepEqual(planPolicy(next, SCRIPT, "/home/u/.zenarch").changes, [], "a second run changes nothing");
  });

  it("Windows data homes become POSIX rule paths", () => {
    assert.equal(rulePath("C:\\Users\\u\\.zenarch"), "//c/Users/u/.zenarch");
    assert.equal(policyDenyRules("C:\\Users\\u\\.zenarch")[2], "Edit(//c/Users/u/.zenarch/control/**)");
  });

  it("--remove takes the hook and our rules out and keeps the user's", () => {
    const installed = planPolicy({ permissions: { deny: ["Bash(rm:*)"] } }, SCRIPT, "/d").next;
    const { next, changes } = planPolicyRemove(installed, "/d");
    assert.deepEqual(next, { permissions: { deny: ["Bash(rm:*)"] } });
    assert.deepEqual(changes, ["remove the PreToolUse policy hook", "remove the ZenArch deny rules"]);
  });

  it("plain setup never adds the policy hook; --policy does, and only with --yes it writes", () => {
    assert.doesNotMatch(JSON.stringify(planInstall({}, defaultSensorPaths()).next), /policy\.mjs|onFailure/);
    const dir = mkdtempSync(path.join(tmpdir(), "zenarch-setup-policy-"));
    dirs.push(dir);
    const file = path.join(dir, "settings.json");
    writeFileSync(file, "{}");
    const out: string[] = [];
    const io = { out: (s: string) => out.push(s), err: (s: string) => out.push(s) };
    assert.equal(runSetup(["--settings", file], io), 0);
    assert.doesNotMatch(out.join("\n"), /policy hook/);
    assert.equal(runSetup(["--policy", "--settings", file], io), 0);
    assert.match(out.join("\n"), /add the PreToolUse policy hook/);
    assert.equal(readFileSync(file, "utf8"), "{}", "nothing written without --yes");
    assert.equal(runSetup(["--policy", "--yes", "--settings", file], io), 0);
    assert.match(readFileSync(file, "utf8"), /"onFailure": "block"/);
    assert.equal(runSetup(["--remove", "--yes", "--settings", file], io), 0);
    assert.doesNotMatch(readFileSync(file, "utf8"), /policy\.mjs|credentials/);
  });
});
