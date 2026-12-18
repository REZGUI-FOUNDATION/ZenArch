// The Claude model and effort kept in the browser (P1-040): only allow-listed words survive.
import assert from "node:assert/strict";
import { test } from "node:test";
import { godmodeAfterPick, modeAfterGodmode, modelName, parseChoice, readChoice, saveChoice, saveMode } from "../ui/src/lib/claude-choice.ts";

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

test("godmode is one switch: the chat's Bypass and the top bar's godmode move together (board 18/12/2026)", () => {
  // The top bar turns godmode on: the chat goes to Bypass; off: the chat leaves Bypass, other modes stay.
  assert.equal(modeAfterGodmode("plan", false, true), "bypassPermissions");
  assert.equal(modeAfterGodmode("bypassPermissions", true, false), undefined);
  assert.equal(modeAfterGodmode("plan", true, false), "plan");
  // A first reading never turns Bypass on by itself (godmode is allowed by default), but a stale Bypass with godmode off ends.
  assert.equal(modeAfterGodmode(undefined, undefined, true), undefined);
  assert.equal(modeAfterGodmode("bypassPermissions", undefined, false), undefined);
  assert.equal(modeAfterGodmode("auto", undefined, undefined), "auto");
  // Picking Bypass under the box turns godmode on; leaving Bypass turns it off; other picks change nothing.
  assert.equal(godmodeAfterPick(undefined, "bypassPermissions", false), true);
  assert.equal(godmodeAfterPick(undefined, "bypassPermissions", true), undefined);
  assert.equal(godmodeAfterPick("bypassPermissions", "plan", true), false);
  assert.equal(godmodeAfterPick("auto", "plan", true), undefined);
});
