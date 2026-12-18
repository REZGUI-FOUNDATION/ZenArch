import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { GatewayError } from "../src/core/local-model-client.ts";
import { readOperations } from "../src/core/operations.ts";
import { savePolicy } from "../src/core/policy-store.ts";
import { startServer } from "../src/server/http.ts";
import { planRoute } from "../src/server/plan-route.ts";
import { plansView } from "../src/core/plan-service.ts";
import { createStream } from "../src/server/sse.ts";

const good = { goal: "tiny app", steps: [{ id: "a", title: "design", role: "design", after: [], check: { kind: "human", detail: "" } }, { id: "b", title: "build", role: "build", after: ["a"], check: { kind: "tests", detail: "" } }] };

async function setup(answer: string | null = JSON.stringify(good)) {
  const home = mkdtempSync(path.join(tmpdir(), "zen-planroute-"));
  const kicks = { n: 0, changed: 0 };
  const s = await startServer({ home, port: 0, token: "tok", routes: [planRoute(home, { register: () => [{ id: "session:a1", name: "Ana", mayLead: true }], kick: () => void kicks.n++, changed: () => void kicks.changed++, complete: () => async () => { if (answer === null) throw new GatewayError("no-model", "no model is connected"); return answer; } })] });
  const call = (method: string, p: string, body?: unknown, origin = true): Promise<{ status: number; text: string; lines: Record<string, unknown>[] }> => new Promise((resolve) => {
    const headers: Record<string, string> = { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", "content-type": "application/json", ...(origin ? { origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" } : {}) };
    const req = request({ host: "127.0.0.1", port: s.port, path: p, method, headers }, (res) => {
      let t = "";
      res.on("data", (c: Buffer) => (t += c.toString("utf8")));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: t, lines: t.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as Record<string, unknown>) }));
    });
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  return { home, kicks, call, close: async () => { await s.close(); rmSync(home, { recursive: true, force: true }); } };
}
const json = (r: { text: string }) => JSON.parse(r.text) as Record<string, any>;

test("normal mode: the plan streams, waits for the person, and accept starts it", async () => {
  const t = await setup();
  try {
    const r = await t.call("POST", "/api/plan", { goal: "build me a tiny app" });
    assert.equal(r.status, 200);
    assert.deepEqual(r.lines[0], { step: "asking" });
    const last = r.lines.at(-1)!;
    assert.equal(last["mode"], "normal");
    assert.equal(last["accepted"], false);
    assert.deepEqual(last["stages"], [["a"], ["b"]]);
    const id = last["planId"] as string;
    assert.equal(readOperations(t.home).operations[0]!.state, "proposed");
    const list = json(await t.call("GET", "/api/plans"));
    assert.equal(list["plans"].length, 1);
    assert.equal(list["plans"][0].state, "proposed");
    const acc = await t.call("POST", "/api/plan/accept", { planId: id });
    assert.equal(acc.status, 200);
    assert.equal(json(acc)["plan"].state, "accepted");
    assert.ok(t.kicks.n >= 2);
    assert.equal((await t.call("POST", "/api/plan/accept", { planId: id })).status, 409, "not a proposal twice");
    const one = json(await t.call("GET", `/api/plans/${id}`));
    assert.deepEqual(one["plan"].steps.map((s: { id: string }) => s.id), ["a", "b"]);
    assert.equal((await t.call("GET", "/api/plans/op-00000000")).status, 404);
  } finally {
    await t.close();
  }
});

test("godmode: the plan is accepted at once", async () => {
  const t = await setup();
  try {
    const r = await t.call("POST", "/api/plan", { goal: "build me a tiny app", godmode: true });
    const last = r.lines.at(-1)!;
    assert.deepEqual([last["mode"], last["accepted"]], ["godmode", true]);
    assert.equal(readOperations(t.home).operations[0]!.state, "accepted");
    // The policy has godmode off: the bar alone does not start it.
    savePolicy(t.home, { kind: "human" }, { godmode: false });
    const off = (await t.call("POST", "/api/plan", { goal: "again", godmode: true })).lines.at(-1)!;
    assert.deepEqual([off["mode"], off["accepted"]], ["normal", false]);
  } finally {
    await t.close();
  }
});

test("change: free before acceptance, confirmed after; stop; answer; bad input", async () => {
  const t = await setup();
  try {
    const id = (await t.call("POST", "/api/plan", { goal: "g" })).lines.at(-1)!["planId"] as string;
    const next = { ...good, steps: [...good.steps, { id: "c", title: "review", role: "review", after: ["b"], check: { kind: "review", detail: "" } }] };
    const free = await t.call("POST", "/api/plan/change", { planId: id, plan: next });
    assert.equal(free.status, 200);
    assert.deepEqual(json(free)["changes"], ["added c: review"]);
    await t.call("POST", "/api/plan/accept", { planId: id });
    const later = { ...next, steps: next.steps.map((s) => (s.id === "c" ? { ...s, title: "final review" } : s)) };
    const ask = await t.call("POST", "/api/plan/change", { planId: id, plan: later });
    assert.equal(ask.status, 409);
    assert.equal(json(ask)["needsConfirm"], true);
    assert.equal(readOperations(t.home).operations[0]!.steps[2]!.title, "review", "nothing written without the confirm");
    assert.equal((await t.call("POST", "/api/plan/change", { planId: id, plan: later, confirm: true })).status, 200);
    assert.equal(readOperations(t.home).operations[0]!.steps[2]!.title, "final review");
    assert.equal((await t.call("POST", "/api/plan/change", { planId: id, plan: { goal: "x", steps: [] }, confirm: true })).status, 400);
    assert.equal((await t.call("POST", "/api/plan/answer", { planId: id, answer: "maybe" })).status, 400);
    assert.equal((await t.call("POST", "/api/plan/answer", { planId: id, answer: "resume" })).status, 409);
    assert.equal((await t.call("POST", "/api/plan/stop", { planId: id })).status, 200);
    assert.equal(readOperations(t.home).operations[0]!.state, "stopped");
    assert.equal((await t.call("POST", "/api/plan/stop", { planId: id })).status, 409);
    assert.equal((await t.call("POST", "/api/plan/stop", { planId: "nope" })).status, 400);
  } finally {
    await t.close();
  }
});

test("no model gives the connect action; bad goal; write checks; GET on a write path", async () => {
  const t = await setup(null);
  try {
    const r = await t.call("POST", "/api/plan", { goal: "g" });
    assert.deepEqual(r.lines.at(-1), { error: "no model is connected", code: "no-model", connect: true });
    assert.equal((await t.call("POST", "/api/plan", { goal: "" })).status, 400);
    assert.equal((await t.call("POST", "/api/plan", { goal: "g" }, false)).status, 403);
    assert.equal((await t.call("GET", "/api/plan/accept")).status, 405);
    assert.equal(readOperations(t.home).operations.length, 0);
  } finally {
    await t.close();
  }
});

test("the live stream sends a plan event when plans change", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-plansse-"));
  const stream = createStream(home, { plans: () => ({ plans: plansView(home) }) });
  const s = await startServer({ home, port: 0, token: "tok", routes: [stream.route] });
  try {
    const seen = await new Promise<string>((resolve) => {
      let text = "";
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/stream", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok" } }, (res) => {
        res.on("data", (c: Buffer) => {
          text += c.toString("utf8");
          if (text.includes("event: plan")) {
            req.destroy();
            resolve(text);
          }
        });
        setTimeout(() => stream.plansChanged(), 150);
      });
      req.end();
    });
    assert.match(seen, /event: plan\ndata: \{"plans":\[\]\}/);
  } finally {
    stream.close();
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});

test("recipes: list, a recipe fills a plan without the model, a plan is saved as a recipe", async () => {
  const t = await setup(null); // no model: a recipe must not need one
  try {
    const list = json(await t.call("GET", "/api/plan/recipes"));
    assert.deepEqual(list["recipes"].map((r: { id: string }) => r.id), ["build-app", "fix-bug", "research"]);
    const r = await t.call("POST", "/api/plan", { goal: "a tiny tracker", recipe: "fix-bug" });
    const last = r.lines.at(-1)!;
    assert.equal(last["accepted"], false);
    assert.equal((last["plan"] as { steps: unknown[] }).steps.length, 5);
    assert.equal((await t.call("POST", "/api/plan", { goal: "x", recipe: "nope" })).lines.at(-1)!["code"], "recipe");
    const saved = json(await t.call("POST", "/api/plan/recipes", { name: "Mine", plan: last["plan"], goal: "a tiny tracker" }));
    assert.match(saved["recipe"].id, /^r-/);
    assert.equal(json(await t.call("GET", "/api/plan/recipes"))["recipes"].length, 4);
    assert.equal((await t.call("POST", "/api/plan/recipes", { name: "", plan: {} })).status, 400);
  } finally {
    await t.close();
  }
});
