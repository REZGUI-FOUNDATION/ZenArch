// Task P4-041 (review): the stop fold reads only what was appended, and a stop never outlives the server that wrote it.
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { BudgetStopWatcher, REFRESH_MS, STOPS_DOC } from "../src/core/budget-stop.ts";
import { saveBudgets } from "../src/core/budget-store.ts";
import { loadPolicySettings, parseStops, STOPS_MAX_AGE_MS } from "../src/sensors/policy-settings.mjs";

const dirs: string[] = [];
const home = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-stop-inc-"));
  dirs.push(dir);
  mkdirSync(path.join(dir, "events"));
  mkdirSync(path.join(dir, "control"));
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const human = { kind: "human" as const };
const now = new Date(Date.UTC(2026, 11, 16, 10, 30));
const day = (d: Date) => d.toISOString().slice(0, 10);
const line = (session: string, at: Date, type = "hook.pre-tool-use") => `${JSON.stringify({ v: 1, id: `${session}-${at.getTime()}-${Math.random()}`, ts: at.toISOString(), type, source: "claude-code", data: { session_id: session, cwd: "/w/site" } })}\n`;
const lines = (session: string, n: number, at = now) => Array.from({ length: n }, (_, i) => line(session, new Date(at.getTime() - 30_000 + i))).join("");
const file = (h: string, d: Date) => path.join(h, "events", `${day(d)}.jsonl`);
const noAudit = () => undefined;
const rule = (h: string, limit: number) => saveBudgets(h, human, [{ metric: "tool-calls", limit, action: "stop" }], now);

describe("the stop fold is incremental", () => {
  it("reads only the lines added since the last tick, and the counts add up", () => {
    const h = home();
    rule(h, 5);
    writeFileSync(file(h, now), lines("s1", 3));
    const w = new BudgetStopWatcher(h);
    assert.deepEqual(w.refresh(now, noAudit), {});
    assert.equal(w.lastLines, 3);
    assert.equal(w.refresh(now, noAudit) && w.lastLines, 0, "an idle tick reads no line");
    appendFileSync(file(h, now), lines("s1", 3));
    assert.deepEqual(Object.keys(w.refresh(now, noAudit)), ["session:s1"]);
    assert.equal(w.lastLines, 3, "only the new lines");
  });

  it("a torn line is counted once it is whole, not before", () => {
    const h = home();
    rule(h, 3);
    const third = line("s1", now);
    writeFileSync(file(h, now), lines("s1", 2) + third.slice(0, 40));
    const w = new BudgetStopWatcher(h);
    assert.deepEqual(w.refresh(now, noAudit), {});
    assert.equal(w.lastLines, 2);
    appendFileSync(file(h, now), third.slice(40));
    assert.deepEqual(Object.keys(w.refresh(now, noAudit)), ["session:s1"]);
    assert.equal(w.lastLines, 1);
  });

  it("a day that leaves the window starts the fold again; a shrunk or replaced file starts it again too", () => {
    const h = home();
    rule(h, 4);
    const next = new Date(now.getTime() + 86_400_000);
    writeFileSync(file(h, now), lines("s1", 3));
    const w = new BudgetStopWatcher(h);
    w.refresh(now, noAudit);
    writeFileSync(file(h, next), lines("s1", 2, next));
    assert.deepEqual(Object.keys(w.refresh(next, noAudit)), ["session:s1"], "yesterday's 3 and today's 2");
    assert.equal(w.lastLines, 2, "yesterday stays folded: only the new day file is read");
    const third = new Date(next.getTime() + 86_400_000);
    assert.deepEqual(w.refresh(third, noAudit), {}, "two days on, the first day leaves the window: its 3 calls no longer count");
    assert.equal(w.lastLines, 2, "the fold started again from the two days in the window");
    truncateSync(file(h, next), 0);
    writeFileSync(file(h, next), lines("s1", 1, next));
    assert.deepEqual(Object.keys(w.refresh(next, noAudit)), ["session:s1"], "the shrunk file starts again: yesterday's 3 and the 1 now in it reach 4");
    assert.equal(w.lastLines, 4);
    const replaced = `${file(h, next)}.new`;
    writeFileSync(replaced, lines("s2", 4, next));
    renameSync(replaced, file(h, next));
    assert.deepEqual(Object.keys(w.refresh(next, noAudit)), ["session:s2"], "the replaced file is read from its start");
  });

  it("with no stop rule no journal line is read, and the stops are cleared", () => {
    const h = home();
    writeFileSync(file(h, now), lines("s1", 50));
    const w = new BudgetStopWatcher(h);
    assert.deepEqual(w.refresh(now, noAudit), {});
    assert.equal(w.lastLines, 0);
    rule(h, 5);
    assert.deepEqual(Object.keys(w.refresh(now, noAudit)), ["session:s1"]);
    assert.equal(w.lastLines, 50);
    saveBudgets(h, human, [], now);
    assert.deepEqual(w.refresh(now, noAudit), {});
    assert.equal(w.lastLines, 0);
  });
});

describe("a stop does not outlive its reason (P4-041)", () => {
  const stops = { "session:s1": "budget reached: tool-calls 6 of 5" };
  const write = (h: string, at: Date | undefined) => writeFileSync(path.join(h, "control", `${STOPS_DOC}.json`), JSON.stringify({ v: 1, ...(at === undefined ? {} : { at: at.toISOString() }), stops }));

  it("the hook side ignores a document older than 24 hours, one with no time, and keeps a fresh one", () => {
    const h = home();
    const t = new Date(Date.UTC(2026, 11, 16, 12));
    write(h, new Date(t.getTime() - STOPS_MAX_AGE_MS + 60_000));
    assert.deepEqual(loadPolicySettings(h, t).settings.stops, stops);
    write(h, new Date(t.getTime() - STOPS_MAX_AGE_MS - 60_000));
    assert.deepEqual(loadPolicySettings(h, t).settings.stops, {});
    write(h, undefined);
    assert.deepEqual(loadPolicySettings(h, t).settings.stops, {});
    assert.deepEqual(parseStops({ v: 1, at: "not a time", stops }), {});
  });

  it("the server writes the time, and writes an unchanged document again after an hour", () => {
    const h = home();
    rule(h, 2);
    writeFileSync(file(h, now), lines("s1", 3));
    const w = new BudgetStopWatcher(h);
    const doc = () => JSON.parse(readFileSync(path.join(h, "control", `${STOPS_DOC}.json`), "utf8")) as { at: string };
    w.refresh(now, noAudit);
    assert.equal(doc().at, now.toISOString());
    const soon = new Date(now.getTime() + 10_000);
    w.refresh(soon, noAudit);
    assert.equal(doc().at, now.toISOString(), "unchanged: not rewritten at every tick");
    const later = new Date(now.getTime() + REFRESH_MS);
    w.refresh(later, noAudit);
    assert.equal(doc().at, later.toISOString(), "an hour on: written again, so the hooks see the server is alive");
  });
});
