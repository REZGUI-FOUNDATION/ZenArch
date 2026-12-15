import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { startServer } from "../src/server/http.ts";
import { tasksRoute } from "../src/server/tasks-route.ts";

type Res = { status: number; json: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown, sameOrigin = true): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json" };
  if (sameOrigin) Object.assign(headers, { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(out) as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test("tasks routes: create, edit, move, archive, recurring; project by index only; every write audited", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-tasks-route-"));
  const folder = mkdtempSync(path.join(tmpdir(), "zen-project-"));
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(home, "launch.json"), JSON.stringify({ folders: [folder] }));
  const s = await startServer({ home, port: 0, token: "tok", routes: [tasksRoute(home)] });
  const post = (p: string, b: unknown) => call(s.port, "POST", p, b);
  try {
    const made = await post("/api/tasks", { title: "Write the report", goal: "secret goal text", project: 0 });
    assert.equal(made.status, 200);
    const task = made.json["task"] as { id: string; project: string; status: string };
    assert.equal(task.project, folder);
    assert.equal(task.status, "inbox");
    assert.equal((await post("/api/tasks/edit", { id: task.id, title: "Write it" })).status, 200);
    assert.equal(((await post("/api/tasks/move", { id: task.id, status: "doing" })).json["task"] as { status: string }).status, "doing");

    const list = await call(s.port, "GET", "/api/tasks");
    assert.deepEqual((list.json["tasks"] as { title: string }[]).map((t) => t.title), ["Write it"]);
    assert.equal(list.json["problems"], 0);

    const r = await post("/api/tasks/recurring", { fields: { title: "Daily" }, rule: { every: "day", at: "09:00" }, timeZone: "UTC" });
    assert.equal(r.status, 200);
    assert.equal(((await call(s.port, "GET", "/api/tasks")).json["recurring"] as unknown[]).length, 1);
    assert.equal((await post("/api/tasks/recurring/archive", { id: r.json["id"] })).status, 200);
    assert.equal(((await call(s.port, "GET", "/api/tasks")).json["recurring"] as unknown[]).length, 0);

    assert.equal((await post("/api/tasks/archive", { id: task.id })).status, 200);
    assert.equal(((await call(s.port, "GET", "/api/tasks")).json["tasks"] as unknown[]).length, 0);
    assert.equal(((await call(s.port, "GET", "/api/tasks?archived=1")).json["tasks"] as unknown[]).length, 1);

    // Refusals: a path instead of an index, a bad status, an unknown id, a cross-site write, a bad zone.
    assert.equal((await post("/api/tasks", { title: "x", project: folder })).status, 400);
    assert.equal((await post("/api/tasks", { title: "x", project: 3 })).status, 400);
    assert.equal((await post("/api/tasks/move", { id: task.id, status: "nope" })).status, 400);
    assert.equal((await post("/api/tasks/move", { id: "t-00000000", status: "done" })).status, 404);
    assert.equal((await call(s.port, "POST", "/api/tasks", { title: "x" }, false)).status, 403);
    assert.equal((await post("/api/tasks/recurring", { fields: { title: "x" }, rule: { every: "day", at: "09:00" }, timeZone: "No/Where" })).status, 400);

    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    for (const a of ["task.create", "task.edit", "task.move", "task.archive", "task.recurring.create", "task.recurring.archive"]) assert.match(audit, new RegExp(`"${a.replace(/\./g, "\\.")}"`), a);
    assert.equal(audit.includes("secret goal text"), false, "the goal text stays out of the audit log");
    const records = readFileSync(path.join(home, "control", "tasks.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { source: { kind: string } });
    assert.ok(records.every((x) => x.source.kind === "human"));
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
    rmSync(folder, { recursive: true, force: true });
  }
});
