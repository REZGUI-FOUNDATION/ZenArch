// Task P6-109: a paired phone does not ask again for what its listener does not have, and reads the rest slowly.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PHONE_PACE_MS, paceWait, readOffered } from "../ui/src/lib/offered.ts";

test("a path that answered 404 is not asked again; another answer, or an error, is asked again", async () => {
  const asked: string[] = [];
  const f = (async (u: string) => { asked.push(u); return new Response("{}", { status: u === "/a" ? 404 : 500 }); }) as typeof fetch;
  for (const p of ["/a", "/a", "/b", "/b"]) await readOffered(p, f);
  assert.deepEqual(asked, ["/a", "/b", "/b"]);
  assert.equal((await readOffered("/a", f)).status, 404);
  await assert.rejects(readOffered("/c", (async () => { throw new Error("down"); }) as typeof fetch));
  assert.equal((await readOffered("/c", (async () => new Response("{}")) as typeof fetch)).status, 200);
});

test("a change waits for the rest of the pace, then shows", () => {
  assert.equal(paceWait(1000, 1000, PHONE_PACE_MS), PHONE_PACE_MS);
  assert.equal(paceWait(1000, 1000 + PHONE_PACE_MS - 1, PHONE_PACE_MS), 1);
  assert.equal(paceWait(1000, 99_000_000, PHONE_PACE_MS), 0);
});
