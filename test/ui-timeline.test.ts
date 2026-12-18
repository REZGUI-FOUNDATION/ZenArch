import assert from "node:assert/strict";
import { test } from "node:test";
import { timelineAr, timelineEn } from "../ui/src/lib/i18n-timeline.ts";
import type { TimelineEntry } from "../src/core/timeline.ts";
import type { Entry } from "../ui/src/lib/timeline.ts";
import { counts, dayMarks, fetchTimeline, keeps, parseTimeline, whatOf } from "../ui/src/lib/timeline.ts";

const e = (kind: string, extra: Record<string, unknown> = {}) => ({ at: "2026-12-17T10:00:00.000Z", kind, who: "agent", text: "x", what: "tool", ref: "journal:1", ...extra });

test("parse drops broken entries and keeps the server order", () => {
  const v = parseTimeline({ entries: [e("tool"), { kind: "tool" }, e("nope"), e("file", { at: "not a time" }), e("file", { what: "file" })], total: 9, capped: true });
  assert.deepEqual(v.entries.map((x) => x.kind), ["tool", "file"]);
  assert.equal(v.total, 9);
  assert.equal(v.capped, true);
  assert.deepEqual(parseTimeline("nonsense").entries, []);
});

test("the chips: decisions, files, problems (a failed step is a problem too)", () => {
  const list = parseTimeline({ entries: [e("decision"), e("policy"), e("file"), e("tool", { ok: false }), e("tool", { ok: true }), e("problem")] }).entries;
  assert.deepEqual(counts(list), { all: 6, decisions: 2, files: 1, problems: 2 });
  assert.equal(keeps("files", list[0]!), false);
});

test("a day mark starts each new local day; an unknown code reads as other", () => {
  const list = [e("tool"), e("tool", { at: "2026-12-17T10:00:05.000Z" }), e("tool", { at: "2026-12-20T10:00:00.000Z" })] as never[];
  assert.deepEqual(dayMarks(list), [true, false, true]);
  assert.equal(whatOf(e("note", { what: "policy.refused" }) as never), "other");
  assert.equal(whatOf(e("note", { what: "allowed" }) as never), "allowed");
});

test("fetch: the server's reason on a refusal, a failed read on no answer", async () => {
  const no = await fetchTimeline({ session: "s" }, (async () => new Response(JSON.stringify({ error: "nothing is recorded for it" }), { status: 404 })) as typeof fetch);
  assert.deepEqual(no, { ok: false, status: 404, why: "nothing is recorded for it" });
  const down = await fetchTimeline({ task: "t-00000000" }, (async () => { throw new Error("down"); }) as typeof fetch);
  assert.deepEqual(down, { ok: false, status: 0 });
});

test("English and Arabic have the same words", () => {
  assert.deepEqual(Object.keys(timelineAr).sort(), Object.keys(timelineEn).sort());
});

// The server and the page agree on the entry shape.
const toUi = (x: TimelineEntry): Entry => x;
void toUi;
