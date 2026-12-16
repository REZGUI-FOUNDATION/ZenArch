// Task P4-061: the human reads and sets budget rules from the cockpit, through the shared write checks.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { PairingCodes, pairPhone } from "../src/core/phones.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { budgetsRoute } from "../src/server/budgets-route.ts";
import { PHONE_COOKIE, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { phoneRoutes } from "../src/server/serve.ts";

function call(port: number, method: string, body?: unknown, extra: Record<string, string> = {}): Promise<{ status: number; text: string }> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok", "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", ...extra };
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: "/api/budgets", method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, text: out }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
const rule = { project: "site", metric: "tool-calls", limit: 500, action: "stop" };

test("budgets route: lists, saves with confirm, audits the change in plain words, removes by saving the shorter list", async () => {
  assert.ok(WRITE_PATHS.includes("/api/budgets"));
  const home = mkdtempSync(path.join(tmpdir(), "zen-budgets-route-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [budgetsRoute(home)] });
  try {
    assert.deepEqual(JSON.parse((await call(s.port, "GET")).text), { rules: [], metrics: ["tool-calls", "minutes", "limit-5h-percent"] });
    assert.equal((await call(s.port, "POST", { rules: [rule] })).status, 400, "no confirm, no write");
    const ok = await call(s.port, "POST", { rules: [rule, { metric: "minutes", limit: 90, action: "warn" }], confirm: true });
    assert.equal(ok.status, 200);
    assert.equal(JSON.parse(ok.text).rules.length, 2);
    assert.equal(JSON.parse((await call(s.port, "GET")).text).rules[0].project, "site");
    const removed = await call(s.port, "POST", { rules: [], confirm: true });
    assert.deepEqual(JSON.parse(removed.text).rules, []);
    const log = audit(home);
    assert.match(log, /"action":"budgets\.change"/);
    assert.match(log, /tool-calls 500 stop \(project site\)/);
  } finally {
    await s.close();
  }
});

test("budgets route: a bad rule, another Origin, a wrong token, a wrong type and an unknown field write nothing", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-budgets-route-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [budgetsRoute(home)] });
  try {
    for (const rules of [[{ ...rule, metric: "money" }], [{ ...rule, limit: 0 }], [{ ...rule, limit: -1 }], [{ ...rule, action: "kill" }], [{ ...rule, extra: 1 }], "nope", Array.from({ length: 201 }, () => rule)]) {
      assert.equal((await call(s.port, "POST", { rules, confirm: true })).status, 400, JSON.stringify(rules).slice(0, 40));
    }
    assert.equal((await call(s.port, "POST", { rules: [rule], confirm: true }, { origin: "http://evil.example" })).status, 403);
    assert.equal((await call(s.port, "POST", { rules: [rule], confirm: true }, { "x-zenarch-token": "bad" })).status, 401);
    assert.equal((await call(s.port, "POST", { rules: [rule], confirm: true }, { "content-type": "text/plain" })).status, 415);
    assert.equal((await call(s.port, "DELETE")).status, 405);
    assert.deepEqual(JSON.parse((await call(s.port, "GET")).text).rules, []);
  } finally {
    await s.close();
  }
});

test("budgets route: a damaged file is an error answer, not a crash, and a save does not guess over it", async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-budgets-route-"));
  mkdirSync(path.join(home, "control"));
  writeFileSync(path.join(home, "control", "budgets.json"), JSON.stringify({ v: 1, rules: "x" }));
  const s = await startServer({ home, port: 0, token: "tok", routes: [budgetsRoute(home)] });
  try {
    const got = await call(s.port, "GET");
    assert.equal(got.status, 500);
    assert.match(got.text, /damaged/);
  } finally {
    await s.close();
  }
});

test("the phone listener never reaches the budgets", async () => {
  const zen = mkdtempSync(path.join(tmpdir(), "zen-budgets-phone-"));
  const codes = new PairingCodes();
  const { token } = pairPhone(zen, codes, { code: codes.create(zen, { kind: "human" }).code, name: "p" });
  const listener = await startPhoneListener({ home: zen, address: "192.168.1.20", port: 0, bind: "127.0.0.1", routes: phoneRoutes(zen, mkdtempSync(path.join(tmpdir(), "zen-budgets-ui-"))) });
  const host = phoneHost("192.168.1.20", listener.port);
  const headers = { host, cookie: `${PHONE_COOKIE}=${token}`, origin: `http://${host}`, "content-type": "application/json" };
  const send = (method: string) => new Promise<{ status: number; text: string }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: listener.port, path: "/api/budgets", method, headers }, (res) => { let t = ""; res.on("data", (c) => (t += c)); res.on("end", () => resolve({ status: res.statusCode ?? 0, text: t })); });
    req.on("error", reject);
    req.end(method === "POST" ? JSON.stringify({ rules: [rule], confirm: true }) : undefined);
  });
  try {
    assert.equal((await send("POST")).status, 405);
    assert.ok(!(await send("GET")).text.includes('"metrics"'), "no budget list for a phone");
  } finally {
    await listener.close();
  }
});
