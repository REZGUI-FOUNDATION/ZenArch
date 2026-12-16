// Task P6-018: a paired phone gets the live stream and may stop everything; it never resumes.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { readHalt } from "../src/core/halt.ts";
import { PairingCodes, pairPhone, phoneLive, revokePhone } from "../src/core/phones.ts";
import { createTask, openStep } from "../src/core/tasks.ts";
import { seedDemoHome } from "../src/demo/writer.ts";
import { pendingRequest } from "../src/sensors/decide.mjs";
import { PHONE_COOKIE, PHONE_WRITE_PATHS, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { phoneRoutes } from "../src/server/serve.ts";
import { currentSitrep } from "../src/server/source.ts";
import { createStream, MAX_PHONE_STREAMS } from "../src/server/sse.ts";

const ADDRESS = "192.168.1.20";
const human = { kind: "human" } as const;

async function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zen-phone-live-"));
  const codes = new PairingCodes();
  const { phone, token } = pairPhone(home, codes, { code: codes.create(home, human).code, name: "p" });
  const stream = createStream(home, { pollMs: 100, pingMs: 200, health: () => ({ secret: "the health of the PC" }) });
  const listener = await startPhoneListener({ home, address: ADDRESS, port: 0, bind: "127.0.0.1", routes: phoneRoutes(home, path.join(home, "no-ui"), stream.route) });
  const host = phoneHost(ADDRESS, listener.port);
  const headers = { host, cookie: `${PHONE_COOKIE}=${token}` };
  const call = (method: string, p: string, body?: unknown) => new Promise<{ status: number; body: string }>((resolve, reject) => {
    const extra = body === undefined ? {} : { "content-type": "application/json", origin: `http://${host}`, "sec-fetch-site": "same-origin" };
    const req = request({ host: "127.0.0.1", port: listener.port, path: p, method, headers: { ...headers, ...extra } }, (res) => {
      let text = "";
      res.on("data", (c: Buffer) => (text += c.toString()));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
  const close = async () => { stream.close(); await listener.close(); };
  return { home, phone, listener, stream, headers, call, close };
}

describe("a paired phone's live stream and stop (P6-018)", () => {
  it("sends the report without full paths and each new request, then ends once the phone is revoked", async () => {
    const { home, phone, listener, stream, headers, close } = await setup();
    seedDemoHome(home, new Date());
    openStep(home, human, createTask(home, human, { title: "Release" }).id, "Sign the form");
    const id = "11111111-1111-4111-8111-111111111111";
    try {
      const text = await new Promise<string>((resolve, reject) => {
        let buf = "";
        let step = 0;
        const req = request({ host: "127.0.0.1", port: listener.port, path: "/api/stream", headers }, (res) => {
          assert.equal(res.statusCode, 200);
          res.on("data", (c: Buffer) => {
            buf += c.toString();
            if (step === 0 && buf.includes("event: decisions")) {
              step = 1;
              stream.healthChanged();
              mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
              writeFileSync(path.join(home, "decisions", "pending", `${id}.json`), JSON.stringify(pendingRequest(JSON.stringify({ hook_event_name: "PermissionRequest", tool_name: "Bash", tool_input: { command: "ls" } }), id, new Date(), 20_000)));
            } else if (step === 1 && buf.includes(id)) {
              step = 2;
              revokePhone(home, human, phone.id);
            }
          });
          res.on("end", () => (step === 2 ? resolve(buf) : reject(new Error(`ended early at step ${step}`))));
        });
        req.on("error", reject);
        req.end();
        setTimeout(() => reject(new Error(`timeout at step ${step}`)), 10_000).unref();
      });
      assert.equal(phoneLive(home, phone.id), false);
      const report = /^event: sitrep\ndata: (.*)$/m.exec(text)?.[1] ?? "";
      assert.ok(!text.includes("the health of the PC") && !text.includes("event: health"), "health is for the PC only, at connect and later (P6-099)");
      const sessions = (JSON.parse(report) as { sessions: object[] }).sessions;
      assert.ok(sessions.length > 0 && sessions.every((s) => !("path" in s)), "no full folder path");
      assert.ok(report.includes("Sign the form"), "the human's open step, which a phone may answer (P6-016)");
      assert.ok(currentSitrep(home, new Date(), true).sessions.some((s) => "path" in s), "the PC gets it");
    } finally {
      await close();
    }
  });

  it("keeps at most MAX_PHONE_STREAMS streams of one phone: a new one ends the oldest and says so (P6-120)", async () => {
    const { listener, headers, close } = await setup();
    const open = () => new Promise<{ text: () => string; ended: Promise<void> }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: listener.port, path: "/api/stream", headers }, (res) => {
        let buf = "";
        const ended = new Promise<void>((done) => res.on("end", done));
        res.on("data", (c: Buffer) => { buf += c.toString(); if (buf.includes("event: decisions")) resolve({ text: () => buf, ended }); });
      });
      req.on("error", reject);
      req.end();
    });
    try {
      const streams = [];
      for (let i = 0; i <= MAX_PHONE_STREAMS; i += 1) streams.push(await open());
      await streams[0]!.ended;
      assert.match(streams[0]!.text(), /event: replaced\ndata: \{\}\n\n$/);
      assert.ok(streams.slice(1).every((s) => !s.text().includes("replaced")), "the newer ones stay");
    } finally {
      await close();
    }
  });

  it("stops everything as the human on that phone, says resuming is on the PC, and cannot resume", async () => {
    const { home, phone, call, close } = await setup();
    try {
      assert.ok(PHONE_WRITE_PATHS.includes("/api/halt") && !PHONE_WRITE_PATHS.includes("/api/resume"));
      assert.deepEqual(JSON.parse((await call("GET", "/api/halt")).body), { halted: false, resumeOnPc: true });
      assert.equal((await call("POST", "/api/halt", {})).status, 400, "confirm first");
      const r = await call("POST", "/api/halt", { confirm: true });
      assert.equal(r.status, 200);
      assert.equal((JSON.parse(r.body) as { halted: boolean }).halted, true);
      assert.equal(readHalt(home).by, `human:phone:${phone.id}`);
      assert.equal((await call("POST", "/api/resume", { confirm: true })).status, 405);
      assert.equal(readHalt(home).halted, true);
      const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
      assert.match(audit, new RegExp(`"actor":"human:phone:${phone.id}","action":"halt.on"`));
    } finally {
      await close();
    }
  });
});
