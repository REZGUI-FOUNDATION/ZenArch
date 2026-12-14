// The Claude model and effort kept in the browser (P1-040): only allow-listed words survive.
import assert from "node:assert/strict";
import { test } from "node:test";
import { modelName, parseChoice } from "../ui/src/lib/claude-choice.ts";

test("parseChoice keeps known words and drops the rest", () => {
  assert.deepEqual(parseChoice('{"model":"opus","effort":"high"}'), { model: "opus", effort: "high" });
  assert.deepEqual(parseChoice('{"model":"gpt-9","effort":"ultra"}'), {});
  assert.deepEqual(parseChoice("not json"), {});
  assert.deepEqual(parseChoice(null), {});
});

test("modelName capitalises the alias", () => {
  assert.equal(modelName("sonnet"), "Sonnet");
});
