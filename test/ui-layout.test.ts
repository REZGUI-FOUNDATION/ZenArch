import assert from "node:assert/strict";
import { test } from "node:test";
import { PANELS, moveTo, parseOrder } from "../ui/src/lib/layout.ts";

test("a saved order is cleaned: unknown and repeated ids dropped, missing panels added", () => {
  assert.deepEqual(parseOrder(null), [...PANELS]);
  assert.deepEqual(parseOrder("{bad"), [...PANELS]);
  assert.deepEqual(parseOrder(`{"a":1}`), [...PANELS]);
  const order = parseOrder(`["needs","nope","rows","needs"]`);
  assert.deepEqual(order.slice(0, 2), ["needs", "rows"]);
  assert.equal(order.length, PANELS.length);
  assert.equal(new Set(order).size, PANELS.length);
});

test("moving a panel keeps every other panel in its order", () => {
  const order = [...PANELS];
  assert.deepEqual(moveTo(order, "needs", 0).slice(0, 3), ["needs", "rows", "report"]);
  assert.deepEqual(moveTo(order, "rows", 99).at(-1), "rows");
  assert.deepEqual(moveTo(order, "rows", -5), order);
  assert.equal(moveTo(order, "report", 1), order);
});
