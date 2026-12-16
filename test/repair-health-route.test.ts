// P6-099, server half: the incidents, GET /api/health, the human's answer and retry, and the live `health` event.
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { halt } from "../src/core/halt.ts";
import { Journal } from "../src/core/journal.ts";
import { Health } from "../src/core/repair/check.ts";
import type { Check } from "../src/core/repair/check.ts";
import { checkContext } from "../src/core/repair/checks.ts";
import { RepairEngine } from "../src/core/repair/engine.ts";
import { IncidentHistory } from "../src/core/repair/history.ts";
import { SharedRepairs } from "../src/core/repair/shared-load.ts";
import { INCIDENT } from "../src/core/repair/incident.ts";
import type { Incident } from "../src/core/repair/incident.ts";
import { fixedDeny } from "../src/sensors/deny-list.mjs";
import { auditView } from "../src/server/audit-route.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { HEALTH_PATH, healthRoute, healthView, REPAIR_ANSWER_PATH, REPAIR_RETRY_PATH } from "../src/server/health-route.ts";
import type { HealthView } from "../src/server/health-route.ts";
import { startServer } from "../src/server/http.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";
import { createStream } from "../src/server/sse.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const tempHome = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-health-route-"));
  dirs.push(home);
  return home;
};

/** The engine with one fake part (`sensors`), whose level 3 remedy waits for the human, on a real server. */
async function setup() {
  const home = tempHome();
  const world = { broken: true, works: true };
  const ctx = checkContext(home, { settingsFile: path.join(home, "none.json"), freeBytes: async () => 1e12 });
  const none: Check = () => [];
  const sensors: Check = () => [world.broken ? { part: "sensors", state: "broken", symptom: "sensors-missing", evidence: { missing: 3 } } : { part: "sensors", state: "ok", evidence: {} }];
  const health = new Health(ctx, { disk: none, audit: none, control: none, index: none, plugin: none, adapter: none, sensors });
  const engine = new RepairEngine(ctx, health, { confirmMs: 0, remedies: [{ id: "put-back", symptom: "sensors-missing", cause: "entries-removed", steps: ["sensors.restore"] }], steps: { "sensors.restore": () => ((world.broken = !world.works), () => undefined) } });
  const history = new IncidentHistory(home);
  const shared = new SharedRepairs(home, { repairs: [], problems: [] });
  const stream = createStream(home, { pollMs: 60_000, health: () => healthView(home, engine, history, shared) });
  engine.onRecord = (d, at) => { history.add(d, at); stream.healthChanged(); };
  engine.onRound = () => stream.healthChanged();
  const s = await startServer({ home, port: 0, token: "tok", routes: [stream.route, healthRoute(home, engine, history, shared)] });
  const call = (method: string, at: string, body?: object, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; body: Record<string, unknown> & { health: HealthView } }>((resolve, reject) => {
      const h = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json", ...headers };
      const req = request({ host: "127.0.0.1", port: s.port, method, path: at, headers: h }, (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text.startsWith("{") ? JSON.parse(text) : {} }));
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  const audit = () => auditView(home).entries.map((e) => [e.actor, e.action, e.target, e.detail]);
  return { home, world, engine, port: s.port, call, audit, close: async () => { stream.close(); await s.close(); } };
}

describe("the health route (P6-099)", () => {
  it("shows the parts, what waits, the incidents and the setting; a yes runs the repair, once", async () => {
    const t = await setup();
    try {
      assert.equal(((await t.call("GET", HEALTH_PATH)).body as unknown as HealthView).state, "unknown", "before the first round");
      await t.engine.round();
      const v = (await t.call("GET", HEALTH_PATH)).body as unknown as HealthView;
      assert.deepEqual(Object.keys(v), ["v", "state", "parts", "waiting", "incidents", "warnings", "lessons", "shared", "setting"]);
      assert.equal(v.state, "broken");
      assert.equal(v.parts[0]!.repair, "waiting");
      const { since, ...w } = v.waiting[0]!;
      assert.ok(!Number.isNaN(Date.parse(since)));
      assert.deepEqual(w, { part: "sensors", symptom: "sensors-missing", evidence: { missing: 3 }, remedy: "put-back", cause: "entries-removed", level: 3, origin: "core" });
      assert.deepEqual(v.incidents.map((i) => [i.result, i.interrupted]), [["asked", false]]);
      assert.deepEqual(v.setting, { repairOutside: "ask", aloneNow: false });

      const answer = { part: "sensors", remedy: "put-back", yes: true };
      const done = await t.call("POST", REPAIR_ANSWER_PATH, answer);
      assert.deepEqual([done.status, done.body["ok"], done.body["result"], done.body.health.state], [200, true, "repaired", "ok"]);
      assert.deepEqual(done.body.health.waiting, []);
      assert.deepEqual(t.audit().filter((e) => e[1] === "repair.answer"), [["board", "repair.answer", "sensors", { remedy: "put-back", yes: true }]]);
      const again = await t.call("POST", REPAIR_ANSWER_PATH, answer);
      assert.deepEqual([again.status, again.body.health.state], [409, "ok"]);
      assert.equal(t.audit().filter((e) => e[1] === "repair.answer").length, 1, "a late yes is no decision");
    } finally {
      await t.close();
    }
  });

  it("a no sets the part aside; a retry brings it back and asks again; both are audited", async () => {
    const t = await setup();
    try {
      await t.engine.round();
      const no = await t.call("POST", REPAIR_ANSWER_PATH, { part: "sensors", remedy: "put-back", yes: false });
      assert.deepEqual([no.body["result"], no.body.health.parts[0]!.repair], ["declined", "set-aside"]);
      const retry = await t.call("POST", REPAIR_RETRY_PATH, { part: "sensors" });
      assert.deepEqual([retry.status, retry.body.health.parts[0]!.repair], [200, "waiting"]);
      assert.ok(t.audit().some((e) => e[1] === "repair.retry" && e[2] === "sensors"));
    } finally {
      await t.close();
    }
  });

  it("refuses a bad call, another site, an unknown part; says what happened when stopped or when the cure fails", async () => {
    const t = await setup();
    try {
      await t.engine.round();
      const ok = { part: "sensors", remedy: "put-back", yes: true };
      assert.equal((await t.call("POST", REPAIR_ANSWER_PATH, ok, { origin: "http://evil.example" })).status, 403);
      assert.equal((await t.call("POST", REPAIR_RETRY_PATH, { part: "sensors" }, { "x-zenarch-token": "no" })).status, 401);
      assert.equal((await t.call("POST", REPAIR_ANSWER_PATH, { ...ok, yes: "true" })).status, 400);
      assert.equal((await t.call("POST", REPAIR_ANSWER_PATH, { ...ok, remedy: "other" })).status, 409);
      assert.equal((await t.call("POST", REPAIR_RETRY_PATH, { part: "../x" })).status, 404);
      assert.equal((await t.call("POST", HEALTH_PATH, {})).status, 405);
      assert.equal(t.world.broken, true);
      t.world.works = false;
      assert.equal((await t.call("POST", REPAIR_ANSWER_PATH, ok)).body["result"], "rolled-back");
      t.world.works = true;
      await t.call("POST", REPAIR_RETRY_PATH, { part: "sensors" });
      halt(t.home, { kind: "human" });
      assert.equal((await t.call("POST", REPAIR_ANSWER_PATH, ok)).body["result"], "refused", "the stop wins over a yes");
      assert.equal(t.world.broken, true);
    } finally {
      await t.close();
    }
  });

  it("nothing runs when the audit log cannot take the line", async () => {
    const t = await setup();
    try {
      await t.engine.round();
      rmSync(path.join(t.home, "audit"), { recursive: true, force: true });
      writeFileSync(path.join(t.home, "audit"), "not a folder");
      const r = await t.call("POST", REPAIR_ANSWER_PATH, { part: "sensors", remedy: "put-back", yes: true });
      assert.equal(r.status, 500);
      assert.equal(t.world.broken, true);
      assert.equal(t.engine.state()[0]!.repair, "waiting", "it still waits");
    } finally {
      await t.close();
    }
  });

  it("the writes are for the human at the PC: on the write list, not on the phone, refused to an agent (D3)", () => {
    for (const p of [REPAIR_ANSWER_PATH, REPAIR_RETRY_PATH]) {
      assert.ok(WRITE_PATHS.includes(p));
      assert.ok(!PHONE_WRITE_PATHS.includes(p));
      assert.equal(fixedDeny({ source: "agent", tool: "Bash", input: { command: `curl -X POST http://127.0.0.1:3700${p}` }, } as never)?.id, "D3");
    }
  });

  it("the live stream sends `health` when a page connects and when a repair changes something", async () => {
    const t = await setup();
    try {
      const seen: HealthView[] = [];
      await new Promise<void>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: t.port, path: "/api/stream", headers: { "x-zenarch-token": "tok" } }, (res) => {
          let buf = "";
          res.on("data", (c) => {
            buf += c;
            for (let cut = buf.indexOf("\n\n"); cut >= 0; cut = buf.indexOf("\n\n")) {
              const data = /^event: health\ndata: (.*)$/m.exec(buf.slice(0, cut))?.[1];
              buf = buf.slice(cut + 2);
              if (data === undefined) continue;
              seen.push(JSON.parse(data) as HealthView);
              if (seen.length === 1) void t.engine.round();
              if (seen.at(-1)!.waiting.length === 1) { req.destroy(); resolve(); return; }
            }
          });
        });
        req.on("error", (e) => (seen.at(-1)?.waiting.length === 1 ? undefined : reject(e)));
        req.end();
      });
      assert.equal(seen[0]!.state, "unknown");
      assert.equal(seen.at(-1)!.incidents[0]!.result, "asked");
    } finally {
      await t.close();
    }
  });
});

describe("the incident history (P6-099)", () => {
  const one = (over: Partial<Incident> = {}): Incident => ({ v: 1, incident: "inc-0123abcd", try: 1, part: "index", state: "broken", symptom: "index-unreadable", evidence: { n: 1 }, cause: "c", remedy: "r", steps: [], level: 2, result: "started", allowed: "alone", rule: null, after: null, ms: 0, ...over });

  it("reads the journal of an earlier start, newest first, and tells a try that was cut short", () => {
    const home = tempHome();
    const journal = new Journal(home);
    const now = new Date("2026-12-16T12:00:00Z");
    journal.append(INCIDENT, one({ incident: "inc-00000001", result: "repaired" }), { at: new Date("2026-12-14T10:00:00Z") });
    journal.append("hook.stop", { note: '"type":"repair.incident"' }, { at: new Date("2026-12-16T10:00:00Z") });
    journal.append(INCIDENT, one({ incident: "inc-00000002" }), { at: new Date("2026-12-16T11:00:00Z") });
    journal.append(INCIDENT, one({ incident: "inc-00000003", result: "repaired" }), { at: new Date("2026-11-01T10:00:00Z") });
    const h = new IncidentHistory(home, () => now);
    assert.deepEqual(h.recent().map((i) => [i.incident, i.interrupted]), [["inc-00000002", true], ["inc-00000001", false]], "older than two weeks stays in the journal only");
    h.add(one({ incident: "inc-00000004" }), new Date("2026-12-16T12:00:01Z"));
    h.add(one({ incident: "inc-00000004", result: "repaired" }), new Date("2026-12-16T12:00:02Z"));
    assert.deepEqual(h.recent(1).map((i) => [i.incident, i.result]), [["inc-00000004", "repaired"]]);
  });

  it("leaves out a record with another shape: no free text and no path reaches the page", () => {
    const home = tempHome();
    mkdirSync(path.join(home, "events"));
    const line = (data: object) => `${JSON.stringify({ v: 1, id: "x", ts: "2026-12-16T11:00:00.000Z", type: INCIDENT, data })}\n`;
    const file = path.join(home, "events", "2026-12-16.jsonl");
    for (const bad of [{ ...one(), evidence: { where: "/home/me/file" } }, { ...one(), cause: "<b>click</b>" }, { ...one(), extra: 1 }, { ...one(), part: "C:/x" }, { v: 1 }]) appendFileSync(file, line(bad));
    appendFileSync(file, `{"type":"${INCIDENT}", torn`);
    assert.deepEqual(new IncidentHistory(home, () => new Date("2026-12-16T12:00:00Z")).recent(), []);
  });
});
