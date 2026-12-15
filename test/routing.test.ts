import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { MAX_RULES, parseRouting, readRouting, routeFor, setRouting } from "../src/core/routing.ts";

const human = { kind: "human" as const };
const rules = [
  { id: "docs", kind: "docs", target: "gateway:local" },
  { id: "code", kind: "code", target: "session:abc-1" },
  { id: "docs-2", kind: "docs", target: "session:abc-2" },
];

test("the human sets the rules and the orchestra lead; the audit keeps rule ids only", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-routing-"));
  try {
    assert.deepEqual(readRouting(home), { rules: [] });
    setRouting(home, human, { rules, orchestra: "session:lead-1" });
    assert.deepEqual(readRouting(home), { rules, orchestra: "session:lead-1" });
    setRouting(home, human, { orchestra: null });
    assert.deepEqual(readRouting(home), { rules });
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.match(/"action":"routing.change"/g)?.length, 2);
    assert.match(audit, /"rules":\["docs","code","docs-2"\]/);
    assert.doesNotMatch(audit, /gateway:local/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("an agent source and bad rules are refused and write nothing", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-routing-"));
  try {
    assert.throws(() => setRouting(home, { kind: "agent", id: "a" }, { rules }), /only the human/);
    assert.throws(() => setRouting(home, human, { rules: [{ id: "x", kind: "docs", target: "https://example.com" }] }), /target/);
    assert.throws(() => setRouting(home, human, { rules: [rules[0], rules[0]] }), /unique id/);
    assert.throws(() => setRouting(home, human, { rules: [{ id: "x", kind: "a\nb", target: "gateway:g" }] }), /kind/);
    const many = Array.from({ length: MAX_RULES + 1 }, (_, i) => ({ id: `r${i}`, kind: "k", target: "gateway:g" }));
    assert.throws(() => setRouting(home, human, { rules: many }), /at most/);
    assert.throws(() => setRouting(home, human, { orchestra: "agent:co/x" }), /session/);
    assert.throws(() => setRouting(home, human, {}), /nothing/);
    assert.equal(existsSync(path.join(home, "control", "routing.json")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the first matching rule wins; no rule means no routing (pure)", () => {
  assert.equal(routeFor(rules, "docs")?.id, "docs");
  assert.equal(routeFor(rules, " code ")?.target, "session:abc-1");
  assert.equal(routeFor(rules, "design"), undefined);
  assert.equal(routeFor(rules, undefined), undefined);
  assert.equal(routeFor([], "docs"), undefined);
});

test("a broken document reads as no rules", () => {
  assert.deepEqual(parseRouting(null), { rules: [] });
  assert.deepEqual(parseRouting({ rules: [rules[0], { id: "bad" }], orchestra: "x" }), { rules: [] });
  assert.deepEqual(parseRouting({ rules: "docs", orchestra: "session:s1" }), { rules: [], orchestra: "session:s1" });
});
