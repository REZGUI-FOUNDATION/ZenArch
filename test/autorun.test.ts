// P1-089: the auto-run signal. The CLI writes start and end through the bus, the audit log and the journal;
// the fold and the situation report read them; a run with no end goes stale at its `until`.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { runRun } from "../src/cli/run.ts";
import { AuditLog } from "../src/core/audit.ts";
import { activeAutoRuns } from "../src/core/autorun.ts";
import { Journal } from "../src/core/journal.ts";
import type { JournalRecord } from "../src/core/journal.ts";
import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";
import { currentSitrep } from "../src/server/source.ts";
import { autoRunning } from "../ui/src/lib/glow.ts";

const dirs: string[] = [];
const home = () => {
  const d = mkdtempSync(path.join(tmpdir(), "zenarch-autorun-"));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const io = () => {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s) }, out, err };
};
const T0 = new Date("2026-12-15T22:00:00.000Z");
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const rec = (type: string, data: unknown, min: number, source = "zenarch"): JournalRecord => ({ v: 1, id: `${type}-${min}`, ts: at(min).toISOString(), type, source, data });

test("fold: a started run is active until its end", () => {
  const start = rec("autorun.start", { run: "r1", by: "night-run", task: "P1-089", until: at(120).toISOString() }, 0);
  assert.deepEqual(activeAutoRuns([start], at(5)), [{ run: "r1", by: "night-run", task: "P1-089", startedAt: at(0).toISOString(), until: at(120).toISOString() }]);
  assert.deepEqual(activeAutoRuns([start, rec("autorun.end", { run: "r1" }, 10)], at(11)), []);
  assert.equal(activeAutoRuns([start, rec("autorun.end", { run: "r1" }, 10)], at(9)).length, 1, "the end counts only from its time");
});

test("fold: a run with no end goes stale at until; other sources and bad data are ignored", () => {
  const start = rec("autorun.start", { run: "r1", by: "night-run", until: at(30).toISOString() }, 0);
  assert.equal(activeAutoRuns([start], at(29)).length, 1);
  assert.deepEqual(activeAutoRuns([start], at(30)), []);
  assert.deepEqual(activeAutoRuns([rec("autorun.start", { run: "r2", by: "x", until: at(30).toISOString() }, 0, "claude-code")], at(1)), []);
  assert.deepEqual(activeAutoRuns([rec("autorun.start", { run: "r3", by: "", until: "soon" }, 0)], at(1)), []);
});

test("cli: start then end writes the journal and the audit log, and the report follows", async () => {
  const h = home();
  const a = io();
  assert.equal(await runRun(["start", "--by", "night-run", "--task", "P1-089", "--minutes", "60", "--home", h], a.io, () => at(0)), 0);
  const id = a.out[0]!;
  const mid = buildSitrep(new Journal(h).readAll().records, { from: at(-60), to: at(1) });
  assert.deepEqual(mid.autoRuns.map((r) => [r.run, r.by, r.task, r.until]), [[id, "night-run", "P1-089", at(60).toISOString()]]);
  assert.match(sitrepMarkdown(mid), /## Auto runs\n\n- night-run on P1-089: since/);
  const b = io();
  assert.equal(await runRun(["end", "--home", h], b.io, () => at(2)), 0);
  assert.deepEqual(b.out, ["Ended 1 auto run."]);
  assert.deepEqual(buildSitrep(new Journal(h).readAll().records, { from: at(-60), to: at(3) }).autoRuns, []);
  const log = new AuditLog(h);
  assert.deepEqual(log.verify(), { ok: true, count: 2 });
});

test("cli: bad input is refused; an unknown run id is an error", async () => {
  const h = home();
  for (const args of [[], ["go"], ["start", "--minutes", "0", "--home", h], ["start", "--by", "bad/name", "--home", h], ["end", "x", "y", "--home", h]]) {
    const c = io();
    assert.notEqual(await runRun(args, c.io, () => at(0)), 0, args.join(" "));
  }
  const c = io();
  assert.equal(await runRun(["end", "nope", "--home", h], c.io, () => at(0)), 1);
});

test("audit: two AuditLog objects (two routes, or the CLI and the server) extend one chain", () => {
  const h = home();
  const one = new AuditLog(h);
  const two = new AuditLog(h);
  one.append({ actor: "board", action: "a" }, { at: at(0) });
  two.append({ actor: "automation", action: "b" }, { at: at(1) });
  one.append({ actor: "board", action: "c" }, { at: at(2) });
  assert.deepEqual(new AuditLog(h).verify(), { ok: true, count: 3 });
});

test("server report carries the active run; the UI helper drops it after until", async () => {
  const h = home();
  const now = new Date();
  assert.equal(await runRun(["start", "--minutes", "5", "--home", h], io().io, () => now), 0);
  const runs = currentSitrep(h, new Date(now.getTime() + 1000)).autoRuns;
  assert.equal(runs.length, 1);
  assert.equal(autoRunning(runs, now.getTime() + 60_000), true);
  assert.equal(autoRunning(runs, now.getTime() + 5 * 60_000), false);
  assert.equal(autoRunning(undefined, now.getTime()), false);
});
