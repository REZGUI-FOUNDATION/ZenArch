import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPack, MAX_PACK, receiptText } from "../src/core/context-pack.ts";
import type { Receipt } from "../src/core/receipts.ts";
import { DESTINATIONS } from "../src/core/sensitivity.ts";

const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
const model = DESTINATIONS["local-model"]!;
const session = DESTINATIONS["agent-session"]!;

function receipt(i: number, summary = `step ${i} done`, extra = ""): Receipt {
  return {
    id: `r-0000000${i}`, task: "t-0000abcd", action: "task.report", askedBy: { kind: "human" }, ran: { kind: "session", target: "session:s1" },
    claim: { summary: summary + extra }, proof: { files: [{ path: `src/${i}.ts`, exists: true }], commands: [{ command: "npm test", ok: i % 2 === 0 }] },
    effect: "1 file edited", undo: `git restore src/${i}.ts`, at: `2026-12-15T10:0${i}:00.000Z`,
  };
}

test("the pack keeps the order brief, hand-over, receipts newest first, reports; same parts, same text", () => {
  const parts = { brief: "# Task\nFix it", handOver: "Picked up from s0", receipts: [receipt(1), receipt(2)], reports: [{ level: 2, task: "t-0000beef", text: "Child done" }] };
  const a = buildPack(parts, session);
  assert.equal(a.text, buildPack(parts, session).text);
  const at = (s: string) => a.text.indexOf(s);
  assert.ok(at("## Brief") < at("## Hand-over") && at("## Hand-over") < at("r-00000002") && at("r-00000002") < at("r-00000001") && at("r-00000001") < at("## Report of level 2"));
  assert.deepEqual(a.held, []);
  assert.equal(a.left, 0);
  assert.equal(a.label.level, "S2");
  assert.match(receiptText(receipt(1)), /Claim \(the lead's words, not proof\)/);
});

test("a section with a secret is held for a model and a session; the placeholder never repeats it", () => {
  for (const dest of [model, session]) {
    const p = buildPack({ brief: "Do it", receipts: [receipt(1, "token ", fakeKey)] }, dest);
    assert.doesNotMatch(p.text, /zzzzzzzz/);
    assert.match(p.text, /\[held back: protected data\]/);
    assert.deepEqual(p.held.map((h) => [h.section, h.label.level]), [["receipt r-00000001", "S3"]]);
    assert.equal(p.label.level, "S3");
  }
});

test("past the size limit the oldest receipts go first and a line says how many", () => {
  const big = "x".repeat(900);
  const receipts = Array.from({ length: 9 }, (_, i) => receipt(i + 1, big.repeat(9)));
  const p = buildPack({ brief: "b", receipts }, session);
  assert.ok(Buffer.byteLength(p.text) <= MAX_PACK);
  assert.ok(p.left > 0);
  assert.match(p.text, new RegExp(`\\(${p.left} older receipts? left out\\)`));
  assert.match(p.text, /r-00000009/, "the newest receipt stays");
  assert.doesNotMatch(p.text, /r-00000001/, "the oldest goes first");
});
