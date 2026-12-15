import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRaised, defaultRequired, required, tally } from "../src/core/multi-approval.ts";

const at = "2026-12-15T10:00:00.000Z";
const approvers = new Set(["human-owner", "human-aaaa0001"]);

test("with two approvers L3 needs two, L2 one; alone, one; L4 never", () => {
  assert.equal(defaultRequired("L3", 2), 2);
  assert.equal(defaultRequired("L2", 2), 1);
  assert.equal(defaultRequired("L3", 1), 1);
  assert.equal(defaultRequired("L4", 5), Number.POSITIVE_INFINITY);
  assert.equal(required("L2", "spend", { spend: 2 }, 2), 2, "the owner may raise");
  assert.equal(required("L3", "spend", { spend: 1 }, 2), 2, "never lower than the default");
});

test("one approval of an L3 action waits; a second distinct approver approves; the same human counts once", () => {
  const need = required("L3", "git-push", {}, 2);
  assert.deepEqual(tally([{ human: "human-owner", answer: "allow", at }], need, approvers), { state: "waiting", by: ["human-owner"], missing: 1 });
  assert.equal(tally([{ human: "human-owner", answer: "allow", at }, { human: "human-owner", answer: "allow", at }], need, approvers).state, "waiting");
  assert.equal(tally([{ human: "human-owner", answer: "allow", at }, { human: "human-aaaa0001", answer: "allow", at }], need, approvers).state, "approved");
});

test("one deny ends it; a viewer's answer does not count", () => {
  const t = tally([{ human: "human-owner", answer: "allow", at }, { human: "human-aaaa0001", answer: "deny", at }], 2, approvers);
  assert.equal(t.state, "denied");
  assert.equal(t.deniedBy, "human-aaaa0001");
  assert.equal(tally([{ human: "human-viewer1", answer: "allow", at }], 1, approvers).state, "waiting");
});

test("the owner's counts: at least one, at most the number of approvers", () => {
  assert.deepEqual(checkRaised({ spend: 2 }, 2), { spend: 2 });
  assert.match((checkRaised({ spend: 0 }, 2) as { error: string }).error, /at least one/);
  assert.match((checkRaised({ spend: 3 }, 2) as { error: string }).error, /only 2/);
  assert.ok("error" in checkRaised([], 2));
});
