import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createTask, openStep, readTasks } from "../src/core/tasks.ts";
import { startServer } from "../src/server/http.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";

type Res = { status: number; json: Record<string, unknown> };
function post(port: number, p: string, body: unknown): Promise<Res> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method: "POST", headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(out) as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

test("step routes: the human opens a step and answers it; can't do needs a reason; every write audited without the text", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-steps-route-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [tasksRoute(home)] });
  const call = (p: string, b: unknown) => post(s.port, p, b);
  try {
    const t = createTask(home, { kind: "human" }, { title: "Release" });
    const opened = await call("/api/tasks/step", { id: t.id, text: "secret step text" });
    assert.equal(opened.status, 200);
    const task = opened.json["task"] as { status: string; steps: { id: string }[] };
    assert.equal(task.status, "waiting");
    const step = task.steps[0]!.id;

    assert.equal((await call("/api/tasks/step/answer", { id: t.id, step, answer: "maybe" })).status, 400);
    assert.equal((await call("/api/tasks/step/answer", { id: t.id, step, answer: "declined", note: "  " })).status, 400, "can't do needs a reason");
    assert.equal((await call("/api/tasks/step/answer", { id: t.id, step: "s-00000000", answer: "done" })).status, 404);
    const done = await call("/api/tasks/step/answer", { id: t.id, step, answer: "done", note: "secret note" });
    assert.equal(done.status, 200);
    assert.equal((done.json["task"] as { status: string }).status, "doing");
    assert.equal((await call("/api/tasks/step/answer", { id: t.id, step, answer: "done" })).status, 404, "answered once");

    // A lead's step, answered with can't do.
    const lead = openStep(home, { kind: "agent", id: "lead-1" }, t.id, "Plug in the phone").steps!.at(-1)!.id;
    const no = await call("/api/tasks/step/answer", { id: t.id, step: lead, answer: "declined", note: "no phone" });
    assert.equal(no.status, 200);
    assert.deepEqual(readTasks(home).tasks[0]!.steps!.map((x) => [x.state, x.answered !== undefined]), [["done", true], ["declined", true]]);

    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    for (const a of ["step.open", "step.done", "step.declined"]) assert.ok(audit.includes(`"action":"${a}"`), a);
    assert.ok(!audit.includes("secret"), "no step text or note in the audit");
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
