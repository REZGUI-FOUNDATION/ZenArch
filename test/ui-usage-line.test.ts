import assert from "node:assert/strict";
import { test } from "node:test";

import { cacheState, parseLine, tokens } from "../ui/src/lib/usage-line.ts";

test("parseLine keeps known fields and drops bad ones", () => {
  assert.deepEqual(parseLine({ ts: "2026-12-14T10:00:00Z", model: "Opus 5.5", effort: "high", contextPct: 8, contextSize: 200000, cacheWarm: true, cacheExpiresAt: 5, extra: "x" }),
    { ts: "2026-12-14T10:00:00Z", model: "Opus 5.5", effort: "high", contextPct: 8, contextSize: 200000, cacheWarm: true, cacheExpiresAt: 5 });
  assert.deepEqual(parseLine({ ts: "2026-12-14T10:00:00Z", contextPct: "8", cacheWarm: "yes" }), { ts: "2026-12-14T10:00:00Z" });
  assert.equal(parseLine({ model: "Opus" }), undefined);
  assert.equal(parseLine(null), undefined);
});

test("cacheState turns cold when the expiry has passed", () => {
  const ts = "2026-12-14T10:00:00Z";
  assert.equal(cacheState({ ts }, 0), undefined);
  assert.equal(cacheState({ ts, cacheWarm: false }, 0), "cold");
  assert.equal(cacheState({ ts, cacheWarm: true, cacheExpiresAt: 100 }, 99_000), "warm");
  assert.equal(cacheState({ ts, cacheWarm: true, cacheExpiresAt: 100 }, 100_000), "cold");
  assert.equal(cacheState({ ts, cacheWarm: true }, 1e15), "warm");
});

test("tokens", () => {
  assert.equal(tokens(200000), "200k");
  assert.equal(tokens(1_000_000), "1M");
});
