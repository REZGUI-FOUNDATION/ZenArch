// Task P6-013: the /pair page and route on the phone listener, the phone cookie, and the phone's allowed writes.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { PairingCodes } from "../src/core/phones.ts";
import { decisionsRoute } from "../src/server/decisions-route.ts";
import { PAIR_TRIES_PER_MINUTE, pairRoute } from "../src/server/pair-route.ts";
import { PHONE_COOKIE, PHONE_RATE_PER_MINUTE, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";

const ADDRESS = "192.168.1.20";
const D = "11111111-1111-4111-8111-111111111111";

type Reply = { status: number; body: string; cookie?: string };
function call(port: number, p: string, headers: Record<string, string>, method = "GET", body?: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let text = "";
      res.on("data", (c: Buffer) => (text += c.toString()));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text, ...(res.headers["set-cookie"] === undefined ? {} : { cookie: res.headers["set-cookie"][0]! }) }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

async function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zen-pair-"));
  mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
  const now = Date.now();
  writeFileSync(path.join(home, "decisions", "pending", `${D}.json`), JSON.stringify({ v: 1, id: D, ts: new Date(now).toISOString(), expires: new Date(now + 600_000).toISOString(), tool_name: "Edit", tool_input: {}, cwd: "/p" }));
  const codes = new PairingCodes();
  const listener = await startPhoneListener({ home, address: ADDRESS, port: 0, bind: "127.0.0.1", pair: pairRoute(home, codes), routes: [decisionsRoute(home)] });
  const host = phoneHost(ADDRESS, listener.port);
  const json = { host, origin: `http://${host}`, "content-type": "application/json" };
  return { home, codes, listener, host, json };
}

describe("pairing a phone (P6-013)", () => {
  it("pairs with the live code, sets the cookie, and lets the phone answer a decision as itself", async () => {
    const { home, codes, listener, host, json } = await setup();
    try {
      assert.match((await call(listener.port, "/pair", { host })).body, /Pair this phone/);
      assert.equal((await call(listener.port, "/pair/pair.js", { host })).status, 200);
      const { code } = codes.create(home, { kind: "human" });
      assert.equal((await call(listener.port, "/pair", { host, "content-type": "application/json" }, "POST", JSON.stringify({ code, name: "x" }))).status, 403, "no Origin");
      assert.equal((await call(listener.port, "/pair", json, "POST", JSON.stringify({ code: "00000000", name: "x" }))).status, 400);
      const paired = await call(listener.port, "/pair", json, "POST", JSON.stringify({ code, name: "my phone" }));
      assert.equal(paired.status, 200);
      assert.match(paired.cookie!, /^zenarch_phone=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000$/);
      const cookie = paired.cookie!.split(";")[0]!;
      const phone = (JSON.parse(paired.body) as { phone: { id: string } }).phone.id;
      assert.equal((await call(listener.port, "/api/decisions", { host, cookie })).status, 200);
      assert.equal((await call(listener.port, "/api/decisions/answer", { ...json, cookie }, "POST", JSON.stringify({ id: D, behavior: "allow", always: true }))).status, 403, "no remembered approval from a phone");
      assert.equal((await call(listener.port, "/api/chat/launch", { ...json, cookie }, "POST", "{}")).status, 405);
      assert.equal((await call(listener.port, "/api/autonomy", { ...json, cookie }, "POST", "{}")).status, 405);
      assert.equal((await call(listener.port, "/api/decisions/answer", { ...json, cookie, origin: "http://127.0.0.1:3700" }, "POST", "{}")).status, 403);
      assert.equal((await call(listener.port, "/api/decisions/answer", { ...json, cookie }, "POST", JSON.stringify({ id: D, behavior: "deny", message: "not now" }))).status, 200);
      const lines = readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; detail: Record<string, unknown> }));
      assert.equal(lines.find((l) => l.action === "decision.answer")!.detail["source"], `phone:${phone}`);
      assert.ok(cookie.startsWith(`${PHONE_COOKIE}=`));
    } finally {
      await listener.close();
    }
  });

  it("limits pairing tries per address and requests per phone", async () => {
    const { home, listener, json } = await setup();
    try {
      let last = 0;
      for (let i = 0; i <= PAIR_TRIES_PER_MINUTE; i++) last = (await call(listener.port, "/pair", json, "POST", JSON.stringify({ code: "00000000", name: "x" }))).status;
      assert.equal(last, 429);
      const other = new PairingCodes();
      const second = await startPhoneListener({ home, address: ADDRESS, port: 0, bind: "127.0.0.1", pair: pairRoute(home, other), routes: [decisionsRoute(home)] });
      const h2 = phoneHost(ADDRESS, second.port);
      try {
        const cookie = (await call(second.port, "/pair", { ...json, host: h2, origin: `http://${h2}` }, "POST", JSON.stringify({ code: other.create(home, { kind: "human" }).code, name: "p" }))).cookie!.split(";")[0]!;
        const statuses: number[] = [];
        for (let i = 0; i <= PHONE_RATE_PER_MINUTE; i++) statuses.push((await call(second.port, "/api/decisions", { host: h2, cookie })).status);
        assert.equal(statuses.at(-2), 200);
        assert.equal(statuses.at(-1), 429);
        assert.equal((await call(second.port, "/assets/app.js", { host: h2, cookie })).status, 404, "the page's own files do not count (P6-018)");
      } finally {
        await second.close();
      }
    } finally {
      await listener.close();
    }
  });
});
