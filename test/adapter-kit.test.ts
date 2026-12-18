// P6-154: the adapter kit, the certification field of the manifest, and the check that runs in npm test.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { request } from "node:http";
import { describe, it } from "node:test";
import { allowedLevel, problems, runKit } from "../scripts/adapter-kit.mjs";
import type { CheckResult, KitResult } from "../scripts/adapter-kit.mjs";
import { adapterLevels } from "../src/adapters/manifests.ts";
import { ManifestError, parseManifest } from "../src/core/manifest.ts";
import { adaptersRoute } from "../src/server/adapters-route.ts";
import { startServer } from "../src/server/http.ts";

const base = { name: "demo", version: "1.0.0", kind: "adapter-harness" };
const ok = (check: string): CheckResult => ({ check, status: "pass", note: "" });
const result = (level: unknown, checks: CheckResult[], live?: unknown): KitResult => ({ id: "demo", manifest: { ...base, certification: { level, ...(live === undefined ? {} : { live }) } }, checks, allowed: allowedLevel(checks) });

describe("the certification field of a manifest (P6-154)", () => {
  it("accepts the four levels and no field at all", () => {
    for (const level of ["experimental", "compatible", "deprecated"]) assert.equal(parseManifest({ ...base, certification: { level } }).certification?.level, level);
    assert.equal(parseManifest(base).certification, undefined);
  });

  it("refuses an unknown level, a verified with no live check, a bad date and no evidence", () => {
    assert.throws(() => parseManifest({ ...base, certification: { level: "gold" } }), ManifestError);
    assert.throws(() => parseManifest({ ...base, certification: { level: "verified" } }), /live check/);
    assert.throws(() => parseManifest({ ...base, certification: { level: "verified", live: { date: "2026-02-30", evidence: "docs/x.md" } } }), /real day/);
    assert.throws(() => parseManifest({ ...base, certification: { level: "verified", live: { date: "18/12/2026", evidence: "docs/x.md" } } }), /YYYY-MM-DD/);
    assert.throws(() => parseManifest({ ...base, certification: { level: "verified", live: { date: "2026-12-18", evidence: "" } } }), /evidence/);
    assert.equal(parseManifest({ ...base, certification: { level: "verified", live: { date: "2026-12-18", evidence: "docs/x.md" } } }).certification?.live?.date, "2026-12-18");
  });
});

describe("what the kit allows and what the check refuses (P6-154)", () => {
  it("allows compatible only when every check passed; a fail or a missing fixture keeps it experimental", () => {
    assert.equal(allowedLevel(["a", "b"].map(ok)), "compatible");
    assert.equal(allowedLevel([ok("a"), { check: "b", status: "fail", note: "" }]), "experimental");
    assert.equal(allowedLevel([ok("a"), { check: "b", status: "no-fixture", note: "" }]), "experimental");
    assert.equal(allowedLevel([]), "experimental");
  });

  it("refuses a manifest with no level, a level above the kit, and an experimental that the kit lifts", () => {
    const all = ["x", "y"].map(ok);
    const part = [ok("x"), { check: "y", status: "no-fixture" as const, note: "" }];
    assert.deepEqual(problems([result("compatible", all)]), []);
    assert.deepEqual(problems([result("experimental", part)]), []);
    assert.match(problems([{ ...result("x", all), manifest: base }])[0]!, /no certification level/);
    assert.match(problems([result("compatible", part)])[0]!, /kit shows y \(no-fixture\)/);
    assert.match(problems([result("experimental", all)])[0]!, /compatible, not experimental/);
    assert.deepEqual(problems([result("deprecated", part)]), []);
  });

  it("verified needs the same dated live check in docs/verified.json", () => {
    const live = { date: "2026-12-18", evidence: "docs/x.md" };
    const all = ["x"].map(ok);
    assert.match(problems([result("verified", all, live)])[0]!, /live entry adapter-demo/);
    const feature = { id: "adapter-demo", state: "live", ...live };
    assert.deepEqual(problems([result("verified", all, live)], new Map([["demo", feature]])), []);
    assert.match(problems([result("verified", all, { ...live, date: "2026-12-17" })], new Map([["demo", feature]]))[0]!, /not the one in docs\/verified.json/);
    assert.match(problems([result("verified", [{ check: "x", status: "fail", note: "" }], live)], new Map([["demo", feature]]))[0]!, /kit shows x \(fail\)/);
  });
});

describe("the shipped adapters (P6-154)", () => {
  it("every manifest states a level and the kit agrees: node scripts/adapter-kit.mjs --check exits 0", () => {
    const run = spawnSync(process.execPath, ["scripts/adapter-kit.mjs", "--check"], { encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr);
  });

  it("an adapter with no fixture for a check is reported so and stays experimental", async () => {
    const telegram = (await runKit()).find((r) => r.id === "telegram")!;
    assert.ok(telegram.checks.every((c) => c.status === "no-fixture"));
    assert.equal(telegram.allowed, "experimental");
    assert.equal(adapterLevels().find((a) => a.id === "telegram")?.level, "experimental");
  });

  it("GET /api/adapters lists each level, read only", async () => {
    const s = await startServer({ home: "unused", port: 0, token: "tok", routes: [adaptersRoute()] });
    const get = (method: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/adapters", method, headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok" } }, (res) => { let out = ""; res.on("data", (c) => (out += c)); res.on("end", () => resolve({ status: res.statusCode ?? 0, body: out })); });
      req.on("error", reject);
      req.end();
    });
    try {
      const got = await get("GET");
      assert.equal(got.status, 200);
      const list = (JSON.parse(got.body) as { adapters: { id: string; level: string }[] }).adapters;
      assert.equal(list.length, adapterLevels().length);
      assert.ok(list.every((a) => ["experimental", "compatible", "verified", "deprecated"].includes(a.level)));
      assert.equal((await get("POST")).status, 405);
    } finally {
      await s.close();
    }
  });
});
