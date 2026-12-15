import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { drainPolicyInbox } from "../src/core/policy-audit.ts";
import { readPolicy } from "../src/core/policy-store.ts";
import { ensureWatchStart, watchSummary } from "../src/core/policy-watch.ts";
import { startServer } from "../src/server/http.ts";
import { policyRoute } from "../src/server/policy-route.ts";
import { appendInbox, inboxEntry } from "../src/sensors/policy-inbox.mjs";
import { parsePolicyView } from "../ui/src/lib/policy.ts";

const dirs: string[] = [];
const tempHome = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-watch-"));
  dirs.push(dir);
  return dir;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const T0 = new Date("2026-12-15T10:00:00Z");
const day = (n: number) => new Date(T0.getTime() + n * 86_400_000);

describe("three days of watching (P2-115)", () => {
  it("starts watching once, and never turns itself on", () => {
    const home = tempHome();
    assert.equal(ensureWatchStart(home, T0), true);
    assert.equal(ensureWatchStart(home, day(1)), false);
    assert.deepEqual(readPolicy(home), { v: 1, state: "watching", since: T0.toISOString(), godmode: true });
    assert.deepEqual(watchSummary(home, day(1)), { state: "watching", since: T0.toISOString(), daysLeft: 2, ready: false, rules: [] });
    const later = watchSummary(home, day(30));
    assert.deepEqual([later.state, later.daysLeft, later.ready], ["watching", 0, true]);
  });

  it("counts what would have asked and what was refused, per rule", () => {
    const home = tempHome();
    ensureWatchStart(home, T0);
    const ctx = { session: "s1", tool: "Bash", hook: "PreToolUse" };
    for (const rule of ["mode:normal", "mode:normal", "autonomy:2"]) appendInbox(home, inboxEntry({ decision: "ask", level: "L3", kind: "git-push", rule }, { ...ctx, counted: true }));
    appendInbox(home, inboxEntry({ decision: "deny", level: "L4", kind: "run-shell", rule: "D5" }, ctx));
    drainPolicyInbox(home, day(1));
    assert.deepEqual(watchSummary(home, day(1)).rules, [
      { rule: "mode:normal", counted: 2, denied: 0 },
      { rule: "autonomy:2", counted: 1, denied: 0 },
      { rule: "D5", counted: 0, denied: 1 },
    ]);
  });

  it("the human turns it on from the screen, with a confirm", async () => {
    const home = tempHome();
    ensureWatchStart(home, T0);
    const s = await startServer({ home, port: 0, token: "tok", routes: [policyRoute(home, () => day(3))] });
    const call = (method: string, body?: unknown) =>
      new Promise<{ status: number; body: unknown }>((resolve, reject) => {
        const h = { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" };
        const req = request({ host: "127.0.0.1", port: s.port, method, path: "/api/policy", headers: h }, (res) => {
          let text = "";
          res.on("data", (d) => (text += d));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(text) }));
        });
        req.on("error", reject);
        req.end(body === undefined ? undefined : JSON.stringify(body));
      });
    try {
      const got = await call("GET");
      assert.equal(parsePolicyView(got.body)?.watch.ready, true);
      assert.equal((await call("POST", { op: "turn-on" })).status, 400, "no confirm");
      assert.equal((await call("POST", { op: "nope", confirm: true })).status, 400);
      const on = await call("POST", { op: "turn-on", confirm: true });
      assert.equal(parsePolicyView(on.body)?.watch.state, "on");
      assert.equal(readPolicy(home).state, "on");
    } finally {
      await s.close();
    }
  });
});
