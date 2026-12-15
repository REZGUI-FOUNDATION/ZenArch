import assert from "node:assert/strict";
import { test } from "node:test";
import { overall, QUOTA_NEAR, quotaNear } from "../ui/src/lib/glow.ts";
import type { QuotaCell } from "../ui/src/lib/api.ts";
import type { Kind, Row } from "../ui/src/lib/rows.ts";

const row = (kind: Kind, extra: Partial<Row> = {}): Row => ({ key: `s:${kind}`, name: kind, kind, paused: false, tool: "session", ...extra });
const none: QuotaCell = { recorded: false, why: "t" };
const now = Date.parse("2026-12-15T10:00:00.000Z");

test("glow: the most urgent state wins", () => {
  assert.equal(overall([], none, now), "idle");
  assert.equal(overall([row("idle")], none, now), "idle");
  assert.equal(overall([row("idle"), row("working")], none, now), "working");
  assert.equal(overall([row("working"), row("stuck")], none, now), "stuck");
  assert.equal(overall([row("stuck"), row("needs"), row("working")], none, now), "needs");
});

test("glow: an agent error is red, a plain stuck row is yellow", () => {
  assert.equal(overall([row("stuck", { note: "boom" })], none, now), "needs");
  assert.equal(overall([row("stuck")], none, now), "stuck");
});

test("glow: a quota window near the limit is yellow, only before its reset", () => {
  const q = (pct: number, resets?: string): QuotaCell => ({ recorded: true, ts: "", fiveHourPct: pct, ...(resets ? { fiveHourResetsAt: resets } : {}) });
  assert.equal(quotaNear(q(QUOTA_NEAR - 1), now), false);
  assert.equal(quotaNear(q(QUOTA_NEAR), now), true);
  assert.equal(quotaNear(q(95, "2026-12-15T11:00:00.000Z"), now), true);
  assert.equal(quotaNear(q(95, "2026-12-15T09:00:00.000Z"), now), false, "already reset");
  assert.equal(quotaNear({ recorded: true, ts: "", sevenDayPct: 92 }, now), true);
  assert.equal(overall([row("working")], q(95), now), "stuck");
  assert.equal(overall([row("needs")], q(95), now), "needs");
  assert.equal(overall([], none, now), "idle", "no recorded quota is no signal");
});

test("glow: blue auto run only from its signal, below needs and stuck, above working", () => {
  assert.equal(overall([row("working")], none, now), "working", "no signal, no blue");
  assert.equal(overall([row("working")], none, now, true), "autorun");
  assert.equal(overall([], none, now, true), "autorun");
  assert.equal(overall([row("stuck")], none, now, true), "stuck");
  assert.equal(overall([row("needs")], none, now, true), "needs");
});
