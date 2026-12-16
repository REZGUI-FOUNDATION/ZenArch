import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Journal } from "../src/core/journal.ts";
import { mayLead, readLeads, setLeadMark } from "../src/core/leads.ts";
import { agentsRoute, registerView } from "../src/server/agents-route.ts";
import { startServer } from "../src/server/http.ts";

const HUMAN = { kind: "human" as const };
const tmp = (): string => mkdtempSync(path.join(tmpdir(), "zen-leads-"));

test("no agent may lead before the human marks it; only the human marks (board answer Q4)", () => {
  const home = tmp();
  try {
    assert.equal(mayLead(home, "session:s1"), false, "no mark, no lead");
    assert.throws(() => setLeadMark(home, { kind: "agent", id: "s1" }, "session:s1", true), /only the human/);
    assert.throws(() => setLeadMark(home, { kind: "automation", id: "x" }, "session:s1", true), /only the human/);
    assert.equal(setLeadMark(home, HUMAN, "session:s1", true, new Date("2026-12-15T10:00:00Z")), true);
    assert.equal(setLeadMark(home, HUMAN, "session:s1", true), false, "already marked");
    assert.deepEqual(readLeads(home), { "session:s1": { marked: "2026-12-15T10:00:00.000Z" } });
    assert.equal(mayLead(home, "agent:c1/a1"), false);
    assert.equal(setLeadMark(home, HUMAN, "session:s1", false), true);
    assert.equal(mayLead(home, "session:s1"), false);
    assert.throws(() => setLeadMark(home, HUMAN, "../etc", true), /register id/);
    assert.throws(() => setLeadMark(home, HUMAN, "session:s1", "yes"), /true or false/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a broken or hand-edited leads.json gives no lead it should not", () => {
  const home = tmp();
  try {
    mkdirSync(path.join(home, "control"), { recursive: true });
    writeFileSync(path.join(home, "control", "leads.json"), "{ not json");
    assert.throws(() => readLeads(home), /damaged/);
    writeFileSync(path.join(home, "control", "leads.json"), JSON.stringify({ v: 1, leads: { "session:ok": { marked: "x" }, "bad id": { marked: "x" }, "session:nomark": true } }));
    assert.deepEqual(Object.keys(readLeads(home)), ["session:ok"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

function post(port: number, p: string, body: unknown, method = "POST"): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(out) as Record<string, unknown> }));
    });
    req.on("error", reject);
    req.end(method === "POST" ? JSON.stringify(body) : undefined);
  });
}

test("POST /api/agents/lead marks and clears, audited; the register shows mayLead", async () => {
  const home = tmp();
  new Journal(home).append("hook.session-start", { hook_event_name: "SessionStart", session_id: "s1", cwd: "/work/blog" }, { source: "claude-code" });
  const s = await startServer({ home, port: 0, token: "tok", routes: [agentsRoute(home)] });
  try {
    assert.equal(registerView(home).agents[0]!.mayLead, false);
    const r = await post(s.port, "/api/agents/lead", { id: "session:s1", may: true });
    assert.deepEqual([r.status, r.json["mayLead"], r.json["changed"]], [200, true, true]);
    assert.equal(registerView(home).agents[0]!.mayLead, true);
    assert.equal((await post(s.port, "/api/agents/lead", { id: "session:s1", may: false })).status, 200);
    assert.equal((await post(s.port, "/api/agents/lead", { id: "nope", may: true })).status, 400);
    assert.equal((await post(s.port, "/api/agents/lead", {}, "GET")).status, 405);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    for (const a of ["agent.lead.mark", "agent.lead.unmark"]) assert.ok(audit.includes(`"action":"${a}"`), a);
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
});
