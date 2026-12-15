// P2-023: each pending request carries the policy engine's level, and the card reads it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { withRisk } from "../src/core/decision-risk.ts";
import type { PendingDecision } from "../src/core/decisions.ts";
import { parseDecisions, riskStep } from "../ui/src/lib/decisions.ts";

const home = "/home/u";
const data = "/home/u/.zenarch";
const req = (tool_name: string, tool_input: unknown, cwd = "/home/u/work/app"): PendingDecision => ({ id: "i", ts: "2026-12-15T12:00:00Z", expires: "2026-12-15T12:01:00Z", tool_name, tool_input, cwd });

test("withRisk: the engine's level, L4 for the fixed deny list", () => {
  const levels = withRisk([
    req("Read", { file_path: "src/a.ts" }),
    req("Edit", { file_path: "/home/u/work/app/src/a.ts" }),
    req("mcp__x__send", {}),
    req("Bash", { command: "git push --force" }),
    req("Bash", { command: "rm -rf ~" }),
    req("Write", { file_path: `${data}/decisions/answers/x.json` }),
  ], data, home).map((d) => d.risk);
  assert.deepEqual(levels, ["L0", "L1", "L2", "L3", "L4", "L4"]);
});

test("withRisk keeps every field of the request", () => {
  const [d] = withRisk([req("Read", { file_path: "a" })], data, home);
  assert.equal(d?.tool_name, "Read");
  assert.equal(d?.cwd, "/home/u/work/app");
});

test("the card reads a known level only; the shape fills one quarter per level", () => {
  const body = (risk: unknown) => JSON.stringify({ pending: [{ id: "a", ts: "t", expires: "e", tool_name: "Bash", tool_input: { command: "ls" }, risk }] });
  assert.equal(parseDecisions(body("L3"))?.[0]?.risk, "L3");
  for (const bad of ["L5", "high", 2, null]) assert.equal(parseDecisions(body(bad))?.[0]?.risk, undefined);
  assert.deepEqual((["L0", "L1", "L2", "L3", "L4"] as const).map(riskStep), [0, 1, 2, 3, 4]);
});
