// Task P6-110: the same fault for the third time is a notice, from the incidents ZenArch measured.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { Health } from "../src/core/repair/check.ts";
import type { PartState } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { IncidentHistory } from "../src/core/repair/history.ts";
import type { SeenIncident } from "../src/core/repair/history.ts";
import { SharedRepairs } from "../src/core/repair/shared-load.ts";
import { markWarningSeen, warningsFrom } from "../src/core/repair/warnings.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { healthRoute, healthView, REPAIR_WARNING_PATH } from "../src/server/health-route.ts";
import { startServer } from "../src/server/http.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HOUR = 3_600_000;

const seenAt = (n: number, result: SeenIncident["result"], over: Partial<SeenIncident> = {}): SeenIncident =>
  ({ v: 1, incident: `inc-0000000${n}`, try: 1, part: "index", state: "broken", symptom: "index-unreadable", evidence: {}, cause: "index-damaged", remedy: "index-remove", steps: [], level: 2, result, allowed: "alone", rule: null, after: null, ms: 1, ts: `2026-12-1${n}T10:00:00.000Z`, ...over });
const times = (list: SeenIncident[], broken = false) => {
  const part = { part: "index", state: broken ? "broken" : "ok", ...(broken ? { symptom: "index-unreadable" } : {}), evidence: {}, checkedAt: "", since: "" } as PartState;
  return warningsFrom(list, [part], {}).map((w) => [w.times, w.now]);
};

describe("the early warning (P6-110)", () => {
  it("three real repairs of the same fault make one warning; seen starts the count again", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-warn-"));
    dirs.push(home);
    const world = { ahead: 0, get now() { return new Date(Date.now() + this.ahead); } };
    const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), freeBytes: async () => 1e12, now: () => world.now });
    const engine = new RepairEngine(ctx, new Health(ctx), { confirmMs: 0 });
    const history = new IncidentHistory(home, () => world.now);
    engine.onRecord = (d, at) => history.add(d, at);
    const shared = new SharedRepairs(home, { repairs: [], problems: [] });
    const view = () => healthView(home, engine, history, shared, world.now);
    const damage = async () => {
      world.ahead += HOUR;
      writeFileSync(path.join(home, "index.db"), "this is not a database, it only has its name".repeat(50));
      await engine.round();
      assert.equal(view().state, "ok", "each repair worked");
    };
    await damage();
    await damage();
    assert.deepEqual(view().warnings, []);
    await damage();
    const [w] = view().warnings;
    assert.deepEqual([view().warnings.length, w!.part, w!.symptom, w!.cause, w!.times, w!.now], [1, "index", "index-unreadable", "index-damaged", 3, false]);
    assert.deepEqual(healthView(home, engine, new IncidentHistory(home, () => world.now), shared, world.now).warnings, view().warnings, "the same after a restart");

    assert.ok(WRITE_PATHS.includes(REPAIR_WARNING_PATH) && !(PHONE_WRITE_PATHS as readonly string[]).includes(REPAIR_WARNING_PATH));
    assert.throws(() => markWarningSeen(home, { kind: "agent", id: "x" }, w!, world.now), /only the human/);
    const s = await startServer({ home, port: 0, token: "tok", routes: [healthRoute(home, engine, history, shared, () => world.now)] });
    const post = async (body: object) => {
      const origin = `http://127.0.0.1:${s.port}`;
      const r = await fetch(`${origin}${REPAIR_WARNING_PATH}`, { method: "POST", headers: { "x-zenarch-token": "tok", "content-type": "application/json", origin, "sec-fetch-site": "same-origin" }, body: JSON.stringify(body) });
      return { status: r.status, body: (await r.json()) as { health: { warnings: unknown[] } } };
    };
    try {
      assert.equal((await post({ part: "audit", symptom: "x", cause: "y" })).status, 404);
      const ok = await post({ part: w!.part, symptom: w!.symptom, cause: w!.cause });
      assert.deepEqual([ok.status, ok.body.health.warnings], [200, []]);
    } finally {
      await s.close();
    }
    await damage();
    await damage();
    assert.deepEqual(view().warnings, []);
    await damage();
    assert.equal(view().warnings[0]!.times, 3);
    writeFileSync(path.join(home, "control", "repair-warnings.json"), "{");
    assert.equal(view().warnings[0]!.times, 6, "a damaged record hides nothing");
  });

  it("the third time counts while it is there; a restart in the middle is no second time", () => {
    const two = [seenAt(1, "repaired"), seenAt(2, "repaired")];
    assert.deepEqual(times(two), []);
    assert.deepEqual(times([...two, seenAt(3, "set-aside")], true), [[3, true]]);
    assert.deepEqual(times([...two, seenAt(3, "set-aside"), seenAt(4, "asked")], true), [[3, true]]);
    assert.deepEqual(times([...two, seenAt(3, "set-aside")]), [], "it went away by itself");
    assert.deepEqual(times([1, 2, 3].map((n) => seenAt(n, "told")), true), []);
  });

  it("another part, symptom or cause is another fault; more tries of one incident are one time", () => {
    const two = [seenAt(1, "repaired"), seenAt(2, "repaired")];
    for (const over of [{ part: "audit" }, { symptom: "disk-low" }, { cause: "other" }] as const) assert.deepEqual(times([...two, seenAt(3, "repaired", over)]), []);
    assert.deepEqual(times([...two, seenAt(2, "rolled-back", { try: 0, ts: "2026-12-12T09:00:00.000Z" })]), []);
    assert.deepEqual(times([...two, seenAt(3, "repaired")].reverse()), [[3, false]], "in any order");
  });
});
