// Task P6-096: what a repair may do, and the attacks on it. The level comes from the core table only; level 4 is
// refused in both modes; level 3 runs alone only with both switches of the human; a damaged policy document lets
// exactly one fixed repair through, on that document.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { saveAutonomy } from "../src/core/autonomy-store.ts";
import { addDeny } from "../src/core/deny-store.ts";
import { halt, resume } from "../src/core/halt.ts";
import { savePolicy } from "../src/core/policy-store.ts";
import { levelOf, outsideAlone, REPAIR_SOURCE, SAFE_REPAIRS, STEPS } from "../src/core/repair/levels.ts";
import { readRepairOutside, saveRepairOutside } from "../src/core/repair/setting.ts";
import { requestAction } from "../src/core/request-action.ts";
import { fixedDeny } from "../src/sensors/deny-list.mjs";
import { startServer } from "../src/server/http.ts";
import { REPAIR_PATH, repairRoute } from "../src/server/repair-route.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const HUMAN = { kind: "human" } as const;
const fresh = () => {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-levels-"));
  dirs.push(home);
  return home;
};
const damage = (home: string, doc: string, text = '{"v":1,"ru') => {
  mkdirSync(path.join(home, "control"), { recursive: true });
  writeFileSync(path.join(home, "control", `${doc}.json`), text);
};
/** Ask for one repair; the handler only counts, so a test sees whether it ran. */
async function ask(home: string, target: string, steps: string[], remedy = "any-remedy", source: unknown = REPAIR_SOURCE) {
  let ran = 0;
  const out = await requestAction({ kind: "repair.run", target, params: { remedy, steps }, source }, { home, handlers: { "repair.run": () => ++ran } });
  assert.equal(ran, out.outcome === "done" ? 1 : 0);
  return out.outcome;
}
const lines = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("repair levels (P6-096)", () => {
  it("the level is the highest of the steps, and an unknown step is level 4", () => {
    assert.equal(levelOf(["adapter.retry"]), 0);
    assert.equal(levelOf(["adapter.retry", "index.rebuild"]), 2);
    for (const steps of [[], ["audit.delete"], ["index.rebuild", "policy.loosen"], ["constructor.name"], ["toString"], ["__proto__"]]) assert.equal(levelOf(steps), 4, String(steps));
    assert.ok(Object.isFrozen(STEPS) && Object.isFrozen(SAFE_REPAIRS));
  });

  it("levels 1 and 2 run alone, level 3 asks, level 4 is refused for everyone, each with an audit line", async () => {
    const home = fresh();
    assert.equal(await ask(home, "adapter:x", ["adapter.slow"]), "done");
    assert.equal(await ask(home, "index", ["index.rebuild"]), "done");
    assert.equal(await ask(home, "sensors", ["sensors.restore"]), "asks");
    assert.equal(await ask(home, "sensors", ["sensors.restore"], "any-remedy", HUMAN), "done");
    for (const source of [REPAIR_SOURCE, HUMAN]) for (const steps of [["session.end"], ["index.rebuild", "deny.clear"]]) assert.equal(await ask(home, "index", steps, "x", source), "refused");
    assert.deepEqual(new AuditLog(home).verify().ok, true);
    assert.match(lines(home), /"action":"action.allow","actor":"automation:repair"|"actor":"automation:repair","action":"action.allow"/);
  });

  it("nobody else starts a repair, and the parameters cannot say a level, a path or a command", async () => {
    const home = fresh();
    for (const source of [{ kind: "agent", id: "repair" }, { kind: "automation", id: "other" }, { kind: "device", id: "repair" }]) assert.equal(await ask(home, "index", ["index.rebuild"], "x", source), "refused");
    const params = { remedy: "x", steps: ["index.rebuild"] };
    const handlers = { "repair.run": () => assert.fail("must not run") };
    for (const bad of [{ ...params, level: 0 }, { ...params, path: "x" }, { remedy: "a b", steps: params.steps }, { remedy: "x", steps: ["rm -rf /"] }, { remedy: "x", steps: ["https://x.y"] }, { remedy: "x", steps: Array(6).fill("index.rebuild") }])
      assert.equal((await requestAction({ kind: "repair.run", target: "index", params: bad, source: REPAIR_SOURCE }, { home, handlers })).outcome, "refused", JSON.stringify(bad));
    for (const target of ["../x", "C:/x", "control:../deny", "control:a/b", ""]) assert.equal((await requestAction({ kind: "repair.run", target, params, source: REPAIR_SOURCE }, { home, handlers })).outcome, "refused", target);
    const none = await requestAction({ kind: "repair.run", target: "index", params, source: REPAIR_SOURCE }, { home });
    assert.equal(none.outcome === "refused" && none.rule, "no-handler", "outside the engine the kind does nothing");
  });

  it("the emergency stop stops levels 1 to 3, also for the human", async () => {
    const home = fresh();
    halt(home, HUMAN);
    for (const steps of [["plugin.start"], ["index.rebuild"], ["sensors.restore"]]) for (const source of [REPAIR_SOURCE, HUMAN]) assert.equal(await ask(home, "index", steps, "x", source), "refused");
  });

  it("the human's own rules are stricter and win", async () => {
    const home = fresh();
    saveAutonomy(home, HUMAN, [{ agent: "repair", kind: "call-mcp-tool", decision: "ask" }]);
    assert.equal(await ask(home, "index", ["index.rebuild"]), "asks");
    saveAutonomy(home, HUMAN, [{ agent: "repair", kind: "call-mcp-tool", decision: "deny" }]);
    assert.equal(await ask(home, "index", ["index.rebuild"]), "refused");
    saveAutonomy(home, HUMAN, [{ agent: "repair", kind: "call-mcp-tool", decision: "allow" }]);
    assert.equal(await ask(home, "sensors", ["sensors.restore"]), "asks", "a rule that allows never lowers a repair level");
  });
});

describe("level 3 alone needs both switches (P6-096)", () => {
  it("only godmode on and the setting on; a restore that always asks still asks", async () => {
    const home = fresh();
    const run = () => ask(home, "sensors", ["sensors.restore"]);
    assert.equal(readRepairOutside(home), "ask");
    assert.equal(await run(), "asks", "godmode is allowed by default, and that alone is not a yes");
    saveRepairOutside(home, HUMAN, "godmode");
    assert.equal(outsideAlone(home), true);
    assert.equal(await run(), "done");
    assert.equal(await ask(home, "control:deny", ["document.restore"], "document-restore"), "asks");
    savePolicy(home, HUMAN, { godmode: false });
    assert.equal(await run(), "asks");
    savePolicy(home, HUMAN, { godmode: true });
    halt(home, HUMAN);
    resume(home, HUMAN);
    assert.equal(await run(), "asks", "a stop turns godmode off, so it asks again");
  });

  it("only the human changes it, never while stopped, and a damaged setting means ask", () => {
    const home = fresh();
    for (const source of [{ kind: "agent", id: "a" }, REPAIR_SOURCE, { kind: "device", id: "d" }] as const) assert.throws(() => saveRepairOutside(home, source, "godmode"), /only the human/);
    assert.throws(() => saveRepairOutside(home, HUMAN, "always"), /ask or godmode/);
    halt(home, HUMAN);
    assert.throws(() => saveRepairOutside(home, HUMAN, "godmode"), /stopped/);
    assert.equal(readRepairOutside(home), "ask");
    assert.equal((lines(home).match(/"repair\.setting\.refused"/g) ?? []).length, 4);
    resume(home, HUMAN);
    saveRepairOutside(home, HUMAN, "godmode");
    assert.match(lines(home), /"repair\.setting"/);
    for (const text of ["{", '{"v":2,"repairOutside":"godmode"}', '{"v":1,"repairOutside":true}']) {
      damage(home, "repair", text);
      assert.equal(readRepairOutside(home), "ask");
    }
  });

  it("the route: confirm, same origin, 409 while stopped; and an agent's own call to it is denied (D3)", async () => {
    const home = fresh();
    const s = await startServer({ home, port: 0, token: "tok", routes: [repairRoute(home)] });
    const call = (method: string, body?: unknown, origin = `http://127.0.0.1:${s.port}`) =>
      new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: s.port, method, path: REPAIR_PATH, headers: { "x-zenarch-token": "tok", origin, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
          let text = "";
          res.on("data", (d) => (text += d));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text.startsWith("{") ? (JSON.parse(text) as Record<string, unknown>) : {} }));
        });
        req.on("error", reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    try {
      assert.deepEqual((await call("GET")).body, { repairOutside: "ask", aloneNow: false });
      assert.equal((await call("POST", { repairOutside: "godmode" })).status, 400);
      assert.equal((await call("POST", { repairOutside: "godmode", confirm: true }, "http://evil.test")).status, 403);
      assert.equal(readRepairOutside(home), "ask");
      assert.deepEqual((await call("POST", { repairOutside: "godmode", confirm: true })).body, { repairOutside: "godmode", aloneNow: true });
      halt(home, HUMAN);
      assert.equal((await call("POST", { repairOutside: "ask", confirm: true })).status, 409);
    } finally {
      await s.close();
    }
    assert.equal(fixedDeny({ source: "agent", tool: "Bash", input: { command: `curl -X POST http://127.0.0.1:3700${REPAIR_PATH}` } } as never)?.id, "D3");
  });
});

describe("a damaged policy document lets one fixed repair through (P6-096)", () => {
  const docs = Object.keys(SAFE_REPAIRS);
  it("the fixed remedy on its own document, and nothing else", async () => {
    for (const doc of docs) {
      const { remedy, step } = SAFE_REPAIRS[doc]!;
      const home = fresh();
      damage(home, doc);
      assert.equal(await ask(home, `control:${doc}`, [step], remedy), "done", doc);
      assert.equal(await ask(home, `control:${doc}`, [step], "other-remedy"), "refused", `${doc}: another remedy id`);
      assert.equal(await ask(home, `control:${doc}`, [step, "index.rebuild"], remedy), "refused", `${doc}: one more step`);
      assert.equal(await ask(home, `control:${doc}`, ["index.rebuild"], remedy), "refused", `${doc}: another step`);
      assert.equal(await ask(home, `control:${docs.find((d) => d !== doc)}`, [step], remedy), "refused", `${doc}: another document`);
      assert.equal(await ask(home, "index", ["index.rebuild"]), "refused", `${doc}: any other repair waits`);
      assert.equal(await ask(home, "sensors", ["sensors.restore"], "x", HUMAN), "refused", `${doc}: also for the human`);
    }
  });

  it("the step of the exception is refused on a sound document, so it cannot reset the rules", async () => {
    const home = fresh();
    saveAutonomy(home, HUMAN, [{ kind: "run-shell", decision: "deny" }]);
    for (const source of [REPAIR_SOURCE, HUMAN]) assert.equal(await ask(home, "control:autonomy", ["document.safe"], "autonomy-strict", source), "refused");
    assert.equal(await ask(home, "control:limits", ["document.safe"], "autonomy-strict"), "refused");
  });

  it("the deny list has no such repair: only the human puts a copy back, and a stop still stops that", async () => {
    const home = fresh();
    damage(home, "deny");
    assert.equal(await ask(home, "control:deny", ["document.safe"], "deny-strict"), "refused");
    assert.equal(await ask(home, "control:deny", ["document.restore"], "document-restore"), "asks");
    saveRepairOutside(home, HUMAN, "godmode");
    assert.equal(outsideAlone(home), true);
    assert.equal(await ask(home, "control:deny", ["document.restore"], "document-restore"), "asks", "also with both switches on");
    assert.equal(await ask(home, "control:deny", ["document.restore"], "document-restore", HUMAN), "done");
    assert.equal(await ask(home, "control:phone", ["document.restore"], "document-restore", HUMAN), "refused", "another document waits");
    damage(home, "halt", '{"v":1,"halted":true}');
    assert.equal(await ask(home, "control:deny", ["document.restore"], "document-restore", HUMAN), "refused");
  });

  it("a damaged stop file never lets a resume through: only the repair that writes stopped", async () => {
    const home = fresh();
    damage(home, "halt");
    damage(home, "autonomy");
    assert.equal(await ask(home, "control:autonomy", ["document.safe"], "autonomy-strict"), "refused", "stopped");
    assert.equal(await ask(home, "control:halt", ["document.restore"], "document-restore", HUMAN), "refused");
    assert.equal(await ask(home, "control:halt", ["document.safe"], "halt-stopped"), "done");
  });

  it("the personal deny list is still asked while another document is damaged", async () => {
    const home = fresh();
    addDeny(home, HUMAN, { text: "control:autonomy" });
    damage(home, "autonomy");
    assert.equal(await ask(home, "control:autonomy", ["document.safe"], "autonomy-strict"), "refused");
  });
});
