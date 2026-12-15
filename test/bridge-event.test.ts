// Task P5-010: the bridge event format v1.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MAX_EVENT_BYTES, parseBridgeEvent } from "../src/core/bridge-event.ts";

describe("bridge event format v1 (P5-010)", () => {
  it("accepts the four states with an optional message and time", () => {
    for (const state of ["working", "idle", "stuck", "needs-you"]) assert.deepEqual(parseBridgeEvent(JSON.stringify({ v: 1, state })), { ok: true, event: { v: 1, state } });
    const r = parseBridgeEvent(JSON.stringify({ v: 1, state: "stuck", message: "build failed", at: "2026-12-15T10:00:00Z" }));
    assert.deepEqual(r, { ok: true, event: { v: 1, state: "stuck", message: "build failed", at: "2026-12-15T10:00:00Z" } });
  });

  it("refuses bad input with a reason", () => {
    const bad: [string, RegExp][] = [
      ["not json", /not JSON/],
      ["[1]", /JSON object/],
      [JSON.stringify({ v: 2, state: "idle" }), /v must be 1/],
      [JSON.stringify({ v: 1, state: "done" }), /state must be/],
      [JSON.stringify({ v: 1, state: "idle", screen: "x" }), /unknown field "screen"/],
      [JSON.stringify({ v: 1, state: "idle", message: 5 }), /message must be a string/],
      [JSON.stringify({ v: 1, state: "idle", message: "x".repeat(501) }), /over 500/],
      [JSON.stringify({ v: 1, state: "idle", at: "yesterday" }), /ISO time/],
      [JSON.stringify({ v: 1, state: "idle", message: "y".repeat(MAX_EVENT_BYTES) }), /at most/],
    ];
    for (const [text, reason] of bad) {
      const r = parseBridgeEvent(text);
      assert.equal(r.ok, false, text.slice(0, 40));
      if (!r.ok) assert.match(r.reason, reason);
    }
  });

  it("redacts a secret in the message", () => {
    const key = ["sk", "ant", "x".repeat(30)].join("-");
    const r = parseBridgeEvent(JSON.stringify({ v: 1, state: "stuck", message: `failed with ${key}` }));
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.event.message?.includes(key), false);
  });
});
