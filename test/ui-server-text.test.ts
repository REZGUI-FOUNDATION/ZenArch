import assert from "node:assert/strict";
import { test } from "node:test";
import { foldInbox } from "../src/core/inbox.ts";
import { quotaCell } from "../src/core/sitrep.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { arrivedTitle, blockerText, quotaWhy } from "../ui/src/lib/server-text.ts";

const ar = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("ar", k, v);
const en = (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate("en", k, v);

test("the real quota sentences are translated, English stays the same", () => {
  for (const cell of [quotaCell(undefined), quotaCell({ ts: "x", rate_limits: {} })]) {
    assert.equal(cell.recorded, false);
    if (cell.recorded) continue;
    assert.equal(quotaWhy(cell.why, en), cell.why);
    assert.notEqual(quotaWhy(cell.why, ar), cell.why);
  }
});

test("blockers: known sentences are translated, unknown text is kept", () => {
  for (const b of ["API error", "API error: rate_limit", "repeated tool failures", "silent for 12 min"]) {
    assert.equal(blockerText(b, en), b);
    assert.notEqual(blockerText(b, ar), b);
  }
  assert.match(blockerText("silent for 12 min", ar), /12/);
  assert.match(blockerText("API error: rate_limit", ar), /rate_limit/);
  assert.equal(blockerText("something else", ar), "something else");
});

test("inbox titles from the real fold are translated, names and hosts are kept (P6-122)", () => {
  const at = "2026-12-16T10:00:00.000Z";
  const rec = (id: string, type: string, data: unknown) => ({ v: 1 as const, id, ts: at, type, data });
  const cap = (n: number, kind: "photo" | "screenshot" | "voice" | "link", url?: string) => ({ id: `${n}`, kind, at, from: "pc", label: { level: "S2" as const, reason: "capture" }, ...(url === undefined ? {} : { url }) });
  const { items } = foldInbox({
    decisions: [{ id: "d", ts: at, expires: at, tool_name: "Bash", tool_input: {} }],
    steps: [{ task: "t", title: "Release", step: "s", text: "x", asked: { kind: "agent", id: "a" }, since: at, waitingMs: 0 }],
    records: [rec("1", "channel.message", { name: "Sam" }), rec("2", "channel.message", {}), rec("3", "webhook.received", { name: "builds" }), rec("4", "webhook.received", {})],
    captures: [cap(1, "photo"), cap(2, "screenshot"), cap(3, "voice"), cap(4, "link"), cap(5, "link", "https://example.org/a")],
  }, [], new Date(at));
  assert.equal(items.length, 11);
  for (const i of items) assert.match(arrivedTitle(i.title, ar).replace(/^Bash/, ""), /^[\s\u0600-\u06ff]/, i.title);
  const all = items.map((i) => arrivedTitle(i.title, ar)).join("|");
  for (const name of ["Bash", "Release", "Sam", "builds", "example.org"]) assert.ok(all.includes(name), name);
  assert.equal(arrivedTitle("[masked]", ar), "[masked]");
});
