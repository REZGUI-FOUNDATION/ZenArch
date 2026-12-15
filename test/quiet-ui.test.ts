import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuiet } from "../src/core/quiet-hours.ts";
import { applyQuiet, fetchQuiet, isQuietAt, parseQuiet, QUIET_OFF, saveQuiet } from "../ui/src/lib/quiet.ts";

const night = { on: true, from: "22:00", to: "07:00", passes: "critical" } as const;

test("the browser reads the same quiet hours as the core", () => {
  assert.deepEqual(parseQuiet({ ...night, levels: [] }), night);
  assert.equal(parseQuiet({ ...night, passes: "info" }), undefined);
  assert.equal(parseQuiet({ ...night, from: "7:00" }), undefined);
  for (const q of [night, { ...night, from: "09:15", to: "17:45" }, QUIET_OFF]) {
    for (let m = 0; m < 24 * 60; m += 15) {
      const at = new Date(2026, 11, 15, 0, m);
      assert.equal(isQuietAt(q, at), isQuiet(q, at), `${q.from}-${q.to} at ${m}`);
    }
  }
});

test("in quiet hours a Needs-you alert is held, then counted in one digest", () => {
  const fresh = { fresh: ["a", "b"], notify: true, sound: true };
  const held = applyQuiet(fresh, true, "critical", 1);
  assert.deepEqual(held, { notify: false, sound: false, held: 3, digest: 0 });
  assert.deepEqual(applyQuiet(fresh, true, "decision", 0), { notify: true, sound: true, held: 0, digest: 0 }, "decisions may pass when the human chose so");
  assert.deepEqual(applyQuiet({ fresh: [], notify: false, sound: false }, false, "critical", 3), { notify: false, sound: false, held: 0, digest: 3 });
  assert.deepEqual(applyQuiet({ fresh: [], notify: false, sound: false }, false, "critical", 0).digest, 0);
});

test("the Settings client reads and saves, and keeps a refusal's reason", async () => {
  const ok = (async () => new Response(JSON.stringify({ ...night, levels: ["critical"] }), { status: 200 })) as typeof fetch;
  assert.deepEqual(await fetchQuiet(ok), night);
  assert.deepEqual(await saveQuiet(night, ok), { ok: true, quiet: night });
  const refused = (async () => new Response(JSON.stringify({ error: "from and to must differ" }), { status: 400 })) as typeof fetch;
  assert.deepEqual(await saveQuiet(night, refused), { ok: false, why: "from and to must differ" });
  const down = (async () => { throw new Error("offline"); }) as typeof fetch;
  assert.equal(await fetchQuiet(down), undefined);
  assert.deepEqual(await saveQuiet(night, down), { ok: false });
});
