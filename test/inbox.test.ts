// Task P6-044: the inbox fold and its read-state log.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import type { Capture } from "../src/core/captures.ts";
import { readRecords } from "../src/core/control.ts";
import { foldInbox, INBOX_LOG, type InboxSources, markInbox, MAX_ITEMS } from "../src/core/inbox.ts";
import type { JournalRecord } from "../src/core/journal.ts";

const t = (h: number) => new Date(Date.UTC(2026, 11, 15, h)).toISOString();
const now = new Date(Date.UTC(2026, 11, 15, 20));
const D = "11111111-1111-4111-8111-111111111111";
const C = "22222222-2222-4222-8222-222222222222";
const rec = (id: string, type: string, ts: string, data: unknown): JournalRecord => ({ v: 1, id, ts, type, data });
const capture = (over: Partial<Capture> = {}): Capture => ({ id: C, kind: "link", at: t(5), from: "pc", label: { level: "S2", reason: "capture" }, url: "https://example.com/a", ...over });
const sources = (over: Partial<InboxSources> = {}): InboxSources => ({
  decisions: [{ id: D, ts: t(3), expires: t(23), tool_name: "Bash", tool_input: {} }],
  steps: [{ task: "t-00000001", title: "Release", step: "s-00000001", text: "sign the tag", asked: { kind: "agent", id: "a" }, since: t(1), waitingMs: 0 }],
  records: [rec("j1", "channel.message", t(4), { channel: "telegram", name: "my chat", label: { level: "S2" }, text: "body" }), rec("j2", "webhook.received", t(6), { hook: "h1", name: "builds", label: { level: "S3" }, body: "secret body" }), rec("j3", "other.type", t(7), {})],
  captures: [capture()],
  ...over,
});
const ids = (r: { items: { id: string }[] }) => r.items.map((i) => i.id);

describe("the inbox fold (P6-044)", () => {
  it("lists each source once: to do oldest first, then unread newest first; the same twice", () => {
    const out = foldInbox(sources(), [], now);
    assert.deepEqual(ids(out), ["step:t-00000001/s-00000001", `decision:${D}`, "webhook:j2", `capture:${C}`, "message:j1"]);
    assert.deepEqual(foldInbox(sources(), [], now), out);
    assert.equal(out.more, 0);
    assert.ok(!JSON.stringify(out).includes("body"), "titles never hold a body");
    assert.equal(out.items.find((i) => i.kind === "webhook")!.label, "S3");
  });

  it("moves read items below unread ones, ignores reads of decisions and of other sources, drops old read ones", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-inbox-"));
    markInbox(home, { kind: "human" }, "webhook:j2", true, now);
    assert.throws(() => markInbox(home, { kind: "agent", id: "x" }, "message:j1", true, now), /only the human/);
    assert.throws(() => markInbox(home, { kind: "human" }, `decision:${D}`, true, now), /by its answer/);
    const log = readRecords(home, INBOX_LOG).records;
    assert.equal(log.length, 1);
    const forged = [...log, { ...log[0]!, seq: 9, source: { kind: "agent" as const, id: "x" }, id: "message:j1" }];
    assert.deepEqual(ids(foldInbox(sources(), forged, now)).slice(2), [`capture:${C}`, "message:j1", "webhook:j2"]);
    const later = new Date(Date.UTC(2027, 0, 30));
    assert.ok(!ids(foldInbox(sources({ decisions: [], steps: [] }), log, later)).includes("webhook:j2"));
    markInbox(home, { kind: "human" }, "webhook:j2", false, now);
    assert.ok(ids(foldInbox(sources(), readRecords(home, INBOX_LOG).records, later)).includes("webhook:j2"));
  });

  it("counts a sorted capture as read, and caps the list", () => {
    const out = foldInbox(sources({ captures: [capture({ project: "site" })] }), [], now);
    assert.equal(out.items.find((i) => i.kind === "capture")!.read, true);
    const many = Array.from({ length: MAX_ITEMS + 3 }, (_, i) => rec(`m${i}`, "channel.message", t(4), {}));
    const big = foldInbox(sources({ records: many }), [], now);
    assert.equal(big.items.length, MAX_ITEMS);
    assert.equal(big.more, 6);
  });
});
