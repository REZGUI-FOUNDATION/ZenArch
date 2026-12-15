// P2-112: the personal deny list. Human source only, audited without the entry's text, empty at start,
// and refused by the policy engine in both modes.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addDeny, readDeny, removeDeny } from "../src/core/deny-store.ts";
import { denyRoute, DENY_PATH } from "../src/server/deny-route.ts";
import { startServer } from "../src/server/http.ts";
import { evaluate } from "../src/sensors/policy-engine.mjs";
import { loadPolicySettings } from "../src/sensors/policy-settings.mjs";

const human = { kind: "human", id: "board" } as const;
const home = () => mkdtempSync(path.join(tmpdir(), "zen-deny-"));
const audit = (h: string) => (existsSync(path.join(h, "audit")) ? readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("") : "");

describe("personal deny list (P2-112)", () => {
  it("is empty at start; the human adds and removes; each change is audited without the text", () => {
    const h = home();
    assert.deepEqual(readDeny(h), []);
    assert.deepEqual(addDeny(h, human, { text: "  terraform destroy " }), [{ text: "terraform destroy" }]);
    addDeny(h, human, { tool: "Bash", text: "curl evil-host" });
    assert.equal(addDeny(h, human, { text: "terraform destroy" }).length, 2, "the same entry is kept once");
    assert.throws(() => removeDeny(h, human, 0, "something else"), /no longer/);
    assert.deepEqual(removeDeny(h, human, 0, "terraform destroy"), [{ tool: "Bash", text: "curl evil-host" }]);
    const log = audit(h);
    assert.equal((log.match(/"policy.change"/g) ?? []).length, 3);
    assert.ok(!log.includes("terraform") && !log.includes("evil-host"), "the entry's text stays out of the audit log");
  });

  it("refuses every other source, audited, with nothing written", () => {
    const h = home();
    for (const kind of ["agent", "automation", "device"] as const) {
      assert.throws(() => addDeny(h, { kind }, { text: "x" }), /only be changed by the human/);
      assert.throws(() => removeDeny(h, { kind }, 0, "x"), /only be changed by the human/);
    }
    assert.equal(existsSync(path.join(h, "control", "deny.json")), false);
    assert.equal((audit(h).match(/"policy.refused"/g) ?? []).length, 6);
  });

  it("refuses bad entries and reads a damaged file as an error, never as an empty list", () => {
    const h = home();
    for (const bad of [{}, { text: "" }, { text: "a".repeat(301) }, { text: "x", extra: 1 }, "x"]) assert.throws(() => addDeny(h, human, bad), /invalid entry/);
    addDeny(h, human, { text: "x" });
    writeFileSync(path.join(h, "control", "deny.json"), JSON.stringify({ v: 1, entries: [{ text: 5 }] }));
    assert.throws(() => readDeny(h), /damaged/);
  });

  it("an entry is refused by the engine in both modes", () => {
    const h = home();
    addDeny(h, human, { text: "terraform destroy" });
    addDeny(h, human, { tool: "WebFetch", text: "paste.example" });
    const { settings } = loadPolicySettings(h);
    for (const mode of ["normal", "godmode"] as const) {
      const shell = evaluate({ mode, tool: "Bash", input: { command: "cd infra && TERRAFORM destroy -auto-approve" }, cwd: "/w", home: "/u", data: h }, settings);
      assert.deepEqual([shell.decision, shell.level, shell.rule], ["deny", "L4", "personal:0"], mode);
      const fetch = evaluate({ mode, tool: "WebFetch", input: { url: "https://paste.example/x" }, cwd: "/w", home: "/u", data: h }, settings);
      assert.equal(fetch.decision, "deny", mode);
      const other = evaluate({ mode, tool: "Bash", input: { command: "curl https://paste.example/x" }, cwd: "/w", home: "/u", data: h }, settings);
      assert.notEqual(other.rule, "personal:1", "an entry with a tool matches only that tool");
    }
  });
});

describe("deny route (P2-112)", () => {
  function call(port: number, method: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
    const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
    if (body !== undefined) Object.assign(headers, { origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" });
    return new Promise((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, path: DENY_PATH, method, headers }, (res) => {
        let out = "";
        res.on("data", (c) => (out += c));
        res.on("end", () => { resolve({ status: res.statusCode ?? 0, body: out.startsWith("{") ? (JSON.parse(out) as Record<string, unknown>) : {} }); });
      });
      req.on("error", reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }

  it("lists, adds and removes from the board's screen", async () => {
    const h = home();
    const s = await startServer({ home: h, port: 0, token: "tok", routes: [denyRoute(h)] });
    try {
      assert.deepEqual((await call(s.port, "GET")).body, { entries: [] });
      assert.deepEqual((await call(s.port, "POST", { op: "add", entry: { text: "rm -rf build" } })).body, { entries: [{ text: "rm -rf build" }] });
      assert.equal((await call(s.port, "POST", { op: "nope" })).status, 400);
      assert.equal((await call(s.port, "POST", { op: "remove", index: 0, text: "other" })).status, 400);
      assert.deepEqual((await call(s.port, "POST", { op: "remove", index: 0, text: "rm -rf build" })).body, { entries: [] });
      assert.equal((await call(s.port, "PUT")).status, 405);
    } finally {
      await s.close();
    }
  });
});
