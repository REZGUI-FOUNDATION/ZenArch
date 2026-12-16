// Task P6-014: the PC routes of phone access, and the control of the phone listener.
import assert from "node:assert/strict";
import { request } from "node:http";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { PairingCodes, pairPhone } from "../src/core/phones.ts";
import { startServer } from "../src/server/http.ts";
import { PhoneControl, phoneRoute } from "../src/server/phone-route.ts";
import { serve } from "../src/server/serve.ts";

type Res = { status: number; body: Record<string, unknown> };
function call(port: number, method: string, p: string, body?: unknown): Promise<Res> {
  const headers: Record<string, string> = { host: `127.0.0.1:${port}`, "x-zenarch-token": "tok" };
  if (body !== undefined) Object.assign(headers, { "content-type": "application/json", origin: `http://127.0.0.1:${port}`, "sec-fetch-site": "same-origin" });
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: p, method, headers }, (res) => {
      let out = "";
      res.on("data", (c) => (out += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out.startsWith("{") ? (JSON.parse(out) as Record<string, unknown>) : {} }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

describe("phone access routes on the PC (P6-014)", () => {
  it("shows the settings and phones without tokens, shows a code, revokes, and refuses a public address", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-phone-route-"));
    const codes = new PairingCodes();
    const control = new PhoneControl(home, codes, () => [], () => undefined);
    const s = await startServer({ home, port: 0, token: "tok", routes: [phoneRoute(home, codes, control)] });
    try {
      const view = await call(s.port, "GET", "/api/phone");
      assert.equal(view.status, 200);
      assert.deepEqual([(view.body["settings"] as { on: boolean }).on, view.body["listening"], view.body["phones"]], [false, false, []]);
      const shown = await call(s.port, "POST", "/api/phone/code", {});
      assert.match(String(shown.body["code"]), /^\d{8}$/);
      const { phone, token } = pairPhone(home, codes, { code: shown.body["code"], name: "my phone" });
      const listed = JSON.stringify((await call(s.port, "GET", "/api/phone")).body);
      assert.ok(listed.includes("my phone") && !listed.includes(token) && !listed.includes("tokenHash"));
      assert.equal((await call(s.port, "POST", "/api/phone/revoke", { id: phone.id })).status, 200);
      const refused = await call(s.port, "POST", "/api/phone", { on: true, address: "8.8.8.8" });
      assert.equal(refused.status, 400);
      assert.match(String(refused.body["error"]), /private-network/);
      assert.equal(refused.body["code"], "phone-not-private", "the screen has its own words for the code");
      assert.equal((await call(s.port, "POST", "/api/phone", { cert: path.join(home, "none.pem"), key: path.join(home, "none.pem") })).body["code"], "tls-missing");
      assert.equal(control.listener, undefined);
      assert.equal((await call(s.port, "PUT", "/api/phone")).status, 405);
    } finally {
      await s.close();
    }
    const audit = readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { action: string }).action));
    assert.deepEqual(audit, ["phone.pair", "phone.revoke", "phone.refused", "phone.refused"]);
  });

  it("is served by serve() on 127.0.0.1, with no phone listener while access is off", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-phone-serve-"));
    const serving = await serve({ home, port: 0, token: "tok", paperclip: false, projectsDir: path.join(home, "none") });
    try {
      assert.equal((await call(serving.server.port, "GET", "/api/phone")).status, 200);
      assert.equal(serving.phone, undefined);
    } finally {
      await serving.stop();
    }
  });
});
