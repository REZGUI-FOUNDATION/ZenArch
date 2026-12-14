// The Claude model and effort kept in the browser (P1-040): only allow-listed words survive.
import assert from "node:assert/strict";
import { test } from "node:test";
import { modelName, parseChoice, readChoice, saveChoice, saveMode } from "../ui/src/lib/claude-choice.ts";

test("parseChoice keeps known words and drops the rest", () => {
  assert.deepEqual(parseChoice('{"model":"opus","effort":"high"}'), { model: "opus", effort: "high" });
  assert.deepEqual(parseChoice('{"model":"gpt-9","effort":"ultra"}'), {});
  assert.deepEqual(parseChoice("not json"), {});
  assert.deepEqual(parseChoice(null), {});
});

test("modelName capitalises the alias", () => {
  assert.equal(modelName("sonnet"), "Sonnet");
});

test("permission mode: allow-listed, saved apart from model and effort (P1-046)", () => {
  assert.deepEqual(parseChoice('{"mode":"plan"}'), { mode: "plan" });
  assert.deepEqual(parseChoice('{"mode":"bypassPermissions"}'), { mode: "bypassPermissions" });
  assert.deepEqual(parseChoice('{"mode":"dontAsk"}'), {});
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  saveMode("auto");
  saveChoice({ model: "opus" });
  assert.deepEqual(readChoice(), { model: "opus", mode: "auto" });
  saveMode(undefined);
  assert.deepEqual(readChoice(), { model: "opus" });
  delete (globalThis as { localStorage?: unknown }).localStorage;
});
