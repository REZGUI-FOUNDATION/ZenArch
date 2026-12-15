import { test } from "node:test";
import assert from "node:assert/strict";
import { acknowledge, emptyQueue, enqueue, nextBatch, PER_SECOND } from "../src/core/node-forward.ts";
import { CONNECTION_KINDS } from "../src/core/connections.ts";

test("a node is a connection kind", () => {
  assert.ok((CONNECTION_KINDS as readonly string[]).includes("node"));
});

test("events keep their order across a cut-off and leave only when the cockpit accepts them", () => {
  let q = enqueue(emptyQueue<number>(), [1, 2, 3]);
  const batch = nextBatch(q, 1);
  assert.deepEqual(batch, [1, 2, 3]);
  q = acknowledge(q, 0); // the send failed: the cockpit was out of reach
  q = enqueue(q, [4, 5]);
  assert.deepEqual(nextBatch(q, 1), [1, 2, 3, 4, 5]);
  q = acknowledge(q, 2);
  assert.deepEqual(q.events, [3, 4, 5]);
  assert.equal(acknowledge(q, 99).events.length, 0);
});

test("beyond the cap the oldest events are dropped and counted", () => {
  let q = enqueue(emptyQueue<number>(), [1, 2, 3, 4], 3);
  assert.deepEqual(q, { events: [2, 3, 4], dropped: 1 });
  q = enqueue(q, [5, 6], 3);
  assert.deepEqual(q, { events: [4, 5, 6], dropped: 3 });
});

test("at most ten events a second leave a node", () => {
  const q = enqueue(emptyQueue<number>(), Array.from({ length: 50 }, (_, i) => i));
  assert.equal(nextBatch(q, 0).length, 0);
  assert.equal(nextBatch(q, 1).length, PER_SECOND);
  assert.deepEqual(nextBatch(q, 2.9), q.events.slice(0, 2 * PER_SECOND));
});
