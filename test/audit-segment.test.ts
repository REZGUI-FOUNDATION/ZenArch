// Task P6-097: the repair of the audit log, and the attacks on it. A crash is explained (exit 3); everything that
// could hide tampering stays broken (exit 1), before and after the repair.
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { main } from "../src/cli/main.ts";
import { AuditLog, hashOf } from "../src/core/audit.ts";
import type { AuditEntry } from "../src/core/audit.ts";
import { auditBetween } from "../src/core/audit-read.ts";
import { SEGMENT_ACTION, startSegment } from "../src/core/audit-segment.ts";
import type { SegmentDetail } from "../src/core/audit-segment.ts";
import { halt } from "../src/core/halt.ts";
import { Journal } from "../src/core/journal.ts";
import { Health } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { foldIncidents } from "../src/core/repair/incident.ts";
import { requestAction } from "../src/core/request-action.ts";
import { auditView } from "../src/server/audit-route.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const T0 = Date.parse("2026-12-16T10:00:00Z");
const DAY = "2026-12-16";

function setup(entries = 5) {
  const home = mkdtempSync(path.join(tmpdir(), "zen-segment-"));
  dirs.push(home);
  const log = new AuditLog(home);
  for (let i = 0; i < entries; i++) log.append({ actor: "human", action: "demo.step", target: `t${i + 1}` }, { at: new Date(T0 + i * 1000) });
  const world = { now: new Date(T0 + 60_000) };
  const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), now: () => world.now, freeBytes: async () => 1e12 });
  const engine = new RepairEngine(ctx, new Health(ctx), { confirmMs: 0 });
  const file = (name = DAY) => path.join(home, "audit", `${name}.jsonl`);
  const verify = async () => {
    const out: string[] = [];
    const code = await main(["audit", "verify", "--home", home], { out: (s) => void out.push(s), err: (s) => void out.push(s) });
    return { code, out: out.join("\n") };
  };
  const add = (target: string) => new AuditLog(home).append({ actor: "human", action: "demo.step", target }, { at: world.now });
  const names = () => readdirSync(path.join(home, "audit")).sort();
  const segment = (name = `${DAY}.1`) => JSON.parse(readFileSync(file(name), "utf8").split("\n")[0]!) as AuditEntry & { detail: SegmentDetail };
  const results = () => foldIncidents(new Journal(home).readAll().records).map((i) => `${i.remedy} ${i.result} ${i.allowed}`);
  return { home, log, world, ctx, engine, file, verify, add, names, segment, results };
}
const HALF = '{"v":1,"seq":6,"ts":"2026-12-';
const round = (t: ReturnType<typeof setup>) => t.engine.round(["audit"]);

describe("the audit log goes on after a break (P6-097)", () => {
  it("a torn last line: the old file keeps every byte, the chain goes on, and verify explains with exit 3", async () => {
    const t = setup();
    appendFileSync(t.file(), HALF);
    const old = readFileSync(t.file());
    assert.throws(() => t.add("before"), /tail is broken/);
    assert.equal((await t.verify()).code, 1, "before the repair it is broken");
    await round(t);
    assert.deepEqual(t.results(), ["audit-segment repaired alone"]);
    assert.deepEqual(readFileSync(t.file()), old);
    assert.deepEqual(t.names(), [`${DAY}.1.jsonl`, `${DAY}.jsonl`], "and no temporary file is left");
    const s = t.segment();
    assert.deepEqual([s.seq, s.actor, s.action, s.target, s.prev], [6, "automation:repair", SEGMENT_ACTION, `${DAY}.jsonl`, t.log.hashAt(5)]);
    const { sha256, ...rest } = s.detail;
    assert.deepEqual(rest, { kind: "tail", reason: "torn last line", file: `${DAY}.jsonl`, size: old.length, last: { seq: 5, ts: "2026-12-16T10:00:04.000Z" }, unusable: 1, lost: 0 });
    assert.equal(t.add("after").seq, 7);
    const r = await t.verify();
    assert.equal(r.code, 3);
    for (const part of ["holds across 1 explained break: 7 entries", `audit/${DAY}.jsonl line 6: torn last line`, sha256, s.hash]) assert.ok(r.out.includes(part), part);
  });

  it("the same for a block of zeros, a garbage line with a newline, a file with nothing good, and a whole line without its end", async () => {
    for (const tail of ["\0".repeat(4096), "garbage\n"]) {
      const t = setup();
      appendFileSync(t.file(), tail);
      await round(t);
      assert.equal((await t.verify()).code, 3, JSON.stringify(tail.slice(0, 8)));
    }
    const none = setup(0);
    none.add("only");
    writeFileSync(none.file(), "\0\0\0");
    await round(none);
    assert.deepEqual([none.segment().seq, (await none.verify()).code], [1, 3]);
    const whole = setup();
    truncateSync(whole.file(), readFileSync(whole.file()).length - 1);
    await round(whole);
    assert.equal(whole.segment().seq, 6, "the fifth entry is whole, so it still counts");
    assert.equal((await whole.verify()).code, 3);
  });

  it("a break in a segment, and again: each one is explained", async () => {
    const t = setup();
    appendFileSync(t.file(), HALF);
    await round(t);
    t.add("a");
    appendFileSync(t.file(`${DAY}.1`), HALF);
    await round(t);
    t.add("b");
    assert.deepEqual(t.names(), [`${DAY}.1.jsonl`, `${DAY}.2.jsonl`, `${DAY}.jsonl`]);
    const r = await t.verify();
    assert.equal(r.code, 3);
    assert.match(r.out, /holds across 2 explained breaks: 9 entries/);
    t.world.now = new Date(T0 + 86_400_000);
    t.add("next day");
    assert.ok(t.names().includes("2026-12-17.jsonl"));
    assert.equal((await t.verify()).code, 3);
  });

  it("a clock that went back by months: the order is by number, both times are kept, and every reader sees the entries", async () => {
    const t = setup();
    t.world.now = new Date("2027-03-01T08:00:00Z");
    t.add("wrong clock");
    t.world.now = new Date("2026-12-16T11:00:00Z");
    assert.throws(() => t.add("x"), /back in time/);
    await round(t);
    assert.deepEqual(t.results(), ["audit-clock-segment repaired alone"]);
    const s = t.segment("2027-03-01.1");
    assert.deepEqual([s.ts, s.detail.last.ts, s.detail.kind, s.seq], ["2026-12-16T11:00:00.000Z", "2027-03-01T08:00:00.000Z", "clock", 7]);
    t.add("right clock");
    const r = await t.verify();
    assert.equal(r.code, 3);
    assert.match(r.out, /last entry before: 2027-03-01T08:00:00.000Z, first entry after: 2026-12-16T11:00:00.000Z/);
    const seen = auditBetween(t.home, new Date("2026-12-16T10:59:00Z"), new Date("2026-12-16T12:00:00Z")).map((e) => e.target);
    assert.deepEqual(seen, ["2027-03-01.jsonl", "right clock"]);
    assert.deepEqual(auditView(t.home).entries.slice(0, 2).map((e) => e.seq), [8, 7]);
    t.world.now = new Date("2027-03-02T08:00:00Z");
    t.add("the day comes");
    assert.equal((await t.verify()).code, 3);
  });

  it("a clock a minute behind is left to pass; a sound log gets no segment", async () => {
    const t = setup();
    t.world.now = new Date(T0 - 60_000);
    await round(t);
    assert.deepEqual([t.names(), t.results()], [[`${DAY}.jsonl`], []]);
    t.world.now = new Date(T0 + 60_000);
    await round(t);
    assert.deepEqual(t.names(), [`${DAY}.jsonl`]);
    assert.equal((await t.verify()).code, 0);
  });

  it("after the repair an action runs again; while stopped the repair waits", async () => {
    const t = setup();
    halt(t.home, { kind: "human" }, t.world.now);
    appendFileSync(t.file(), HALF);
    await round(t);
    assert.deepEqual([t.names(), t.results()], [[`${DAY}.jsonl`], ["audit-segment refused no"]]);
    const u = setup();
    appendFileSync(u.file(), HALF);
    const act = () => requestAction({ kind: "repair.run", target: "index", params: { remedy: "x", steps: ["index.rebuild"] }, source: { kind: "automation", id: "repair" } }, { home: u.home, now: u.world.now, handlers: { "repair.run": () => 1 } });
    await assert.rejects(act(), /tail is broken/);
    await round(u);
    assert.equal((await act()).outcome, "done");
  });

  it("two processes at the same moment: one segment wins, the other changes nothing", () => {
    const t = setup();
    appendFileSync(t.file(), HALF);
    const problem = new AuditLog(t.home).problem(t.world.now)!;
    startSegment(t.home, problem, t.world.now);
    const first = readFileSync(t.file(`${DAY}.1`));
    assert.throws(() => startSegment(t.home, problem, t.world.now), /another segment/, "a diagnosis from before is refused");
    assert.deepEqual(t.names(), [`${DAY}.1.jsonl`, `${DAY}.jsonl`]);
    assert.deepEqual(readFileSync(t.file(`${DAY}.1`)), first);
  });
});

describe("a repair never hides tampering (P6-097)", () => {
  /** Damage the end, let ZenArch repair, then run the attack. */
  async function repaired(before: (t: ReturnType<typeof setup>) => void = () => undefined) {
    const t = setup();
    before(t);
    appendFileSync(t.file(), HALF);
    await round(t);
    t.add("after");
    return t;
  }
  const lines = (file: string) => readFileSync(file, "utf8").split("\n");

  it("the old file changed after the repair, in a good line or in the damaged one, shows both hashes", async () => {
    for (const change of [(s: string) => s.replace('"t3"', '"tX"'), (s: string) => s.slice(0, -3), (s: string) => `${s}x`, (s: string) => `${s}\n`]) {
      const t = await repaired();
      writeFileSync(t.file(), change(readFileSync(t.file(), "utf8")));
      const r = await t.verify();
      assert.equal(r.code, 1);
      assert.match(r.out, /broken: audit\/2026-12-16\.jsonl line \d: the file changed after ZenArch started 2026-12-16\.1\.jsonl \(sha256 recorded [0-9a-f]{12}, found [0-9a-f]{12}\)/);
    }
  });

  it("a line in the middle changed first, then the end damaged so that ZenArch repairs", async () => {
    const t = await repaired((x) => writeFileSync(x.file(), readFileSync(x.file(), "utf8").replace('"t3"', '"tX"')));
    const r = await t.verify();
    assert.equal(r.code, 1);
    assert.match(r.out, /line 3: hash does not match the content; a crash damages only the last line/);
  });

  it("the last entry changed, with its newline or without: the log goes on, and verify stays broken", async () => {
    for (const cut of [false, true]) {
      const t = setup();
      const text = readFileSync(t.file(), "utf8").replace('"t5"', '"tX"');
      writeFileSync(t.file(), cut ? text.trimEnd() : text);
      await round(t);
      assert.equal(t.add("after").seq, 6);
      const r = await t.verify();
      assert.equal(r.code, 1);
      assert.match(r.out, /line 5: .*a crash does not change an entry/);
    }
  });

  it("several entries turned into garbage", async () => {
    const t = setup();
    const all = lines(t.file());
    writeFileSync(t.file(), [...all.slice(0, 3), "garbage", "garbage", ""].join("\n"));
    await round(t);
    assert.equal(t.segment().detail.unusable, 2);
    const r = await t.verify();
    assert.equal(r.code, 1);
    assert.match(r.out, /line 4: not valid JSON; a crash damages only the last line/);
  });

  it("entries cut away behind a damaged line, while ZenArch runs", async () => {
    const t = setup();
    await round(t); // the check saw entry 5
    writeFileSync(t.file(), `${lines(t.file()).slice(0, 2).join("\n")}\n${HALF}`);
    await round(t);
    assert.equal(t.segment().detail.lost, 3);
    const r = await t.verify();
    assert.equal(r.code, 1);
    assert.match(r.out, /3 entries that ZenArch had seen are gone/);
  });

  it("the same cut while ZenArch was off is caught by a head the human kept, as before", async () => {
    const t = setup();
    const head = `5:${t.log.head()!.hash.slice(0, 12)}`;
    writeFileSync(t.file(), `${lines(t.file()).slice(0, 2).join("\n")}\n${HALF}`);
    await round(t);
    for (let i = 0; i < 5; i++) t.add("more");
    const out: string[] = [];
    assert.equal(await main(["audit", "verify", "--home", t.home, "--head", head], { out: (s) => void out.push(s), err: () => undefined }), 1);
    assert.match(out.join(), /cut or changed at or before seq 5/);
  });

  it("the old file emptied or deleted, the segment deleted, or its first line cut off", async () => {
    const attacks: [(t: ReturnType<typeof setup>) => void, RegExp][] = [
      [(t) => writeFileSync(t.file(), ""), /no file before it/],
      [(t) => rmSync(t.file()), /no file before it/],
      [(t) => rmSync(t.file(`${DAY}.1`)), /line 6: torn last line/],
      [(t) => writeFileSync(t.file(`${DAY}.1`), lines(t.file(`${DAY}.1`)).slice(1).join("\n")), /line 6: torn last line/],
    ];
    for (const [attack, why] of attacks) {
      const t = await repaired();
      attack(t);
      const r = await t.verify();
      assert.equal(r.code, 1, String(why));
      assert.match(r.out, why);
    }
  });

  it("a forged segment: over a sound file, with another file name, or without the reason", async () => {
    const forge = (t: ReturnType<typeof setup>, change: (e: AuditEntry & { detail: SegmentDetail }) => void, name = `${DAY}.1`) => {
      const { hash: _old, ...body } = t.segment();
      const e = structuredClone(body) as AuditEntry & { detail: SegmentDetail };
      change(e);
      writeFileSync(t.file(name), `${JSON.stringify({ ...e, hash: hashOf(e) })}\n`);
    };
    const cases: [(e: AuditEntry & { detail: SegmentDetail }) => void, RegExp][] = [
      [(e) => void (e.detail.file = "2026-12-15.jsonl"), /names another file/],
      [(e) => void (e.action = "demo.step"), /torn last line/],
      [(e) => void (e.detail = { kind: "tail" } as SegmentDetail), /torn last line/],
      [(e) => void (e.detail.kind = "clock"), /torn last line/],
      [(e) => void (e.seq = 9), /seq is 9, expected 6/],
      [(e) => void (e.prev = "0".repeat(64)), /prev does not match/],
    ];
    for (const [change, why] of cases) {
      const t = await repaired();
      forge(t, change);
      const r = await t.verify();
      assert.equal(r.code, 1, String(why));
      assert.match(r.out, why);
    }
    // A segment that claims damage in a file that has none: the hash fits, the break is not there.
    const t = setup();
    const problem = { kind: "tail", file: `${DAY}.jsonl`, reason: "x" } as const;
    startSegment(t.home, problem, t.world.now);
    const r = await t.verify();
    assert.equal(r.code, 1);
    assert.match(r.out, /explains a break that is not there/);
  });

  it("a segment file with normal entries only is not accepted", async () => {
    const t = setup();
    writeFileSync(t.file(`${DAY}.1`), "");
    const e = t.add("x");
    writeFileSync(t.file(), lines(t.file()).slice(0, 5).join("\n") + "\n");
    writeFileSync(t.file(`${DAY}.1`), `${JSON.stringify(e)}\n`);
    const r = await t.verify();
    assert.equal(r.code, 1);
    assert.match(r.out, /does not start with its reason/);
  });
});
