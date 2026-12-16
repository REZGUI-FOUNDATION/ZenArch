// Task P4-061: the Budgets card reads the server's list, builds the rule a form describes and posts the new list.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchBudgets, parseBudgets, ruleOf, saveBudgets } from "../ui/src/lib/budgets.ts";
import { budgetsAr, budgetsEn } from "../ui/src/lib/i18n-budgets.ts";

const good = { project: "site", metric: "tool-calls", limit: 500, action: "stop" };

test("parseBudgets: good rules parse; a bad metric, limit or action is left out", () => {
  assert.deepEqual(parseBudgets({ rules: [good, { metric: "money", limit: 1, action: "stop" }, { ...good, limit: 0 }, { ...good, action: "kill" }, null] }), [good]);
  assert.deepEqual(parseBudgets({}), []);
  assert.deepEqual(parseBudgets(null), []);
});

test("ruleOf: the scope decides the field, the limit must be a positive number, 5-hour at most 100", () => {
  const d = { scope: "all" as const, name: "", metric: "minutes" as const, limit: "90", action: "warn" as const };
  assert.deepEqual(ruleOf(d), { ok: true, rule: { metric: "minutes", limit: 90, action: "warn" } });
  assert.deepEqual(ruleOf({ ...d, scope: "project", name: " site " }), { ok: true, rule: { metric: "minutes", limit: 90, action: "warn", project: "site" } });
  assert.deepEqual(ruleOf({ ...d, scope: "agent", name: "session:abc" }), { ok: true, rule: { metric: "minutes", limit: 90, action: "warn", agent: "session:abc" } });
  assert.deepEqual(ruleOf({ ...d, scope: "project", name: " " }), { ok: false, why: "name" });
  for (const limit of ["", "0", "-3", "abc", "Infinity"]) assert.deepEqual(ruleOf({ ...d, limit }), { ok: false, why: "limit" }, limit);
  assert.deepEqual(ruleOf({ ...d, metric: "limit-5h-percent", limit: "101" }), { ok: false, why: "limit" });
  assert.equal(ruleOf({ ...d, metric: "limit-5h-percent", limit: "95" }).ok, true);
});

test("saveBudgets posts the whole list with confirm; a refusal gives the server's reason; no answer gives an empty reason", async () => {
  let sent = "";
  const ok = (async (_u: string, init?: RequestInit) => { sent = String(init?.body); return new Response(JSON.stringify({ rules: [good] }), { status: 200 }); }) as typeof fetch;
  assert.deepEqual(await saveBudgets([good as never], ok), { ok: true, rules: [good] });
  assert.deepEqual(JSON.parse(sent), { rules: [good], confirm: true });
  const no = (async () => new Response(JSON.stringify({ error: "invalid budget rules: limit" }), { status: 400 })) as typeof fetch;
  assert.deepEqual(await saveBudgets([], no), { ok: false, why: "invalid budget rules: limit" });
  assert.deepEqual(await saveBudgets([], (async () => { throw new Error("down"); }) as typeof fetch), { ok: false, why: "" });
  assert.deepEqual(await saveBudgets([], (async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as typeof fetch), { ok: false, why: "HTTP 200" }, "only a list from the server counts");
  assert.equal(await fetchBudgets((async () => new Response("x", { status: 500 })) as typeof fetch), undefined);
});

test("words: Arabic has every key and keeps the placeholders", () => {
  for (const k of Object.keys(budgetsEn) as (keyof typeof budgetsEn)[]) {
    assert.ok(budgetsAr[k] !== "");
    assert.deepEqual(budgetsAr[k].match(/\{\w+\}/g)?.sort() ?? [], budgetsEn[k].match(/\{\w+\}/g)?.sort() ?? [], k);
  }
});
