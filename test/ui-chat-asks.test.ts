// P6-163: the permission requests of the headless reply that runs come into the chat as their cards.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ASK_SKEW_MS, asksSince, canAlways } from "../ui/src/lib/decisions.ts";
import type { Decision } from "../ui/src/lib/decisions.ts";
import { translate } from "../ui/src/lib/i18n.ts";

const at = (ms: number): string => new Date(ms).toISOString();
const ask = (id: string, ms: number, extra: Partial<Decision> = {}): Decision => ({ id, ts: at(ms), expires: at(ms + 120_000), tool: "Bash", input: "npm test", ...extra });

test("chat asks: only the requests made since the reply started, oldest first", () => {
  const start = Date.parse("2026-12-18T10:00:00Z");
  const list = [ask("late", start + 9000), ask("old", start - ASK_SKEW_MS - 1), ask("soon", start + 1000), ask("skew", start - 1000)];
  assert.deepEqual(asksSince(list, start).map((d) => d.id), ["skew", "soon", "late"]);
  assert.deepEqual(asksSince([], start), []);
});

test("chat asks: the card keeps the Needs you rules: no Always for L3 or an unknown level", () => {
  const start = Date.parse("2026-12-18T10:00:00Z");
  assert.equal(canAlways(ask("a", start, { risk: "L3", cwd: "C:/p" })), false);
  assert.equal(canAlways(ask("b", start, { cwd: "C:/p" })), false);
  assert.equal(canAlways(ask("c", start, { risk: "L1", cwd: "C:/p" })), true);
});

test("chat asks: the words say to answer here, and the link goes to Needs you, in both languages", () => {
  assert.match(translate("en", "wait.why.permission"), /Answer here/);
  assert.equal(translate("en", "wait.why.permission.go"), "Open in Needs you");
  assert.match(translate("ar", "wait.why.permission.go"), /يحتاجك/);
});
