// Task P6-016: a paired phone answers a human step, as the human on that phone; nothing else in /api/tasks.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { readRecords } from "../src/core/control.ts";
import type { Phone } from "../src/core/phones.ts";
import { createTask, openStep, readTasks } from "../src/core/tasks.ts";
import type { Route } from "../src/server/http.ts";
import { startServer } from "../src/server/http.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";
import { phoneOf } from "../src/server/phone-request.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";

function call(port: number, method: string, p: string, body?: unknown): Promise<number> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode ?? 0));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("a paired phone answers a step as human:phone:<id>; reads and other task writes are refused", async () => {
  assert.ok(PHONE_WRITE_PATHS.includes("/api/tasks/step/answer"));
  const home = mkdtempSync(path.join(tmpdir(), "zen-phone-step-"));
  const t = createTask(home, { kind: "human" }, { title: "Release" });
  const step = openStep(home, { kind: "human" }, t.id, "Sign the form").steps!.at(-1)!.id;
  const phone = { id: "0f0e0d0c-0b0a-4000-8000-000000000002" } as Phone;
  const asPhone: Route = async (req) => (phoneOf.set(req, phone), false);
  const s = await startServer({ home, port: 0, token: "tok", routes: [asPhone, tasksRoute(home)] });
  try {
    assert.equal(await call(s.port, "GET", "/api/tasks"), 403);
    assert.equal(await call(s.port, "POST", "/api/tasks", { title: "x" }), 403);
    assert.equal(await call(s.port, "POST", "/api/tasks/step", { id: t.id, text: "more" }), 403);
    assert.equal(await call(s.port, "POST", "/api/tasks/step/answer", { id: t.id, step, answer: "done" }), 200);
    assert.equal(readTasks(home).tasks.find((x) => x.id === t.id)?.steps?.[0]?.state, "done");
    const rec = readRecords(home, "tasks").records.find((r) => r.op === "step.done");
    assert.deepEqual(rec?.source, { kind: "human", id: `phone:${phone.id}` });
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.ok(audit.includes(`"source":"phone:${phone.id}"`));
  } finally {
    await s.close();
  }
});
