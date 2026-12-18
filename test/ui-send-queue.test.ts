import assert from "node:assert/strict";
import { test } from "node:test";
import { enqueue, MAX_QUEUED, nextFor, roomFor, without } from "../ui/src/lib/send-queue.ts";

const item = (id: string, key = "local") => ({ id, key, text: `msg ${id}`, files: [] });

test("the queue: in order per chat, a busy message keeps its place at the front, five at most per chat", () => {
  let q = enqueue(enqueue([], item("a")), item("b"));
  q = enqueue(q, item("x", "s:other"));
  assert.equal(nextFor(q, "local")?.id, "a");
  assert.equal(nextFor(q, "s:other")?.id, "x", "each chat has its own line");
  q = enqueue(without(q, "a"), item("a"), true);
  assert.deepEqual(q.filter((i) => i.key === "local").map((i) => i.id), ["a", "b"], "sent back as busy: first again");
  for (let i = 0; i < MAX_QUEUED + 2; i++) q = enqueue(q, item(`n${i}`));
  assert.equal(q.filter((i) => i.key === "local").length, MAX_QUEUED);
  assert.equal(roomFor(q, "local"), false);
  assert.equal(roomFor(q, "s:other"), true);
});
