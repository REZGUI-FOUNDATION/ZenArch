import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { main, version, type Io } from "../src/cli/main.ts";
import { runUpdate } from "../src/cli/update.ts";
import { compareVersions, fetchLatest, ON_NPM, readUpdateConfig, writeUpdateConfig } from "../src/core/update.ts";

function setup() {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-update-"));
  process.env["ZENARCH_HOME"] = home;
  const out: string[] = [];
  const err: string[] = [];
  const io: Io = { out: (s) => out.push(s), err: (s) => err.push(s) };
  return { home, out, err, io };
}
const reply = (v: string): typeof fetch => (async () => new Response(JSON.stringify({ version: v, name: "zenarch" }))) as typeof fetch;

test("compareVersions", () => {
  assert.ok(compareVersions("0.1.1", "0.1.0") > 0);
  assert.ok(compareVersions("0.9.0", "0.10.0") < 0);
  assert.equal(compareVersions("1.2.3", "v1.2.3"), 0);
  assert.equal(compareVersions("1.2.3-beta.1", "1.2.3"), 0);
  assert.throws(() => compareVersions("x", "1.0.0"));
});

test("config defaults, round trip, invalid file", () => {
  const { home } = setup();
  assert.deepEqual(readUpdateConfig(home), { mode: "off" });
  writeUpdateConfig(home, { mode: "notify", lastCheck: "2026-12-13T10:00:00.000Z", latest: "0.2.0" });
  assert.deepEqual(readUpdateConfig(home), { mode: "notify", lastCheck: "2026-12-13T10:00:00.000Z", latest: "0.2.0" });
  writeFileSync(path.join(home, "update.json"), "{nope");
  assert.deepEqual(readUpdateConfig(home), { mode: "off" });
  writeFileSync(path.join(home, "update.json"), JSON.stringify({ mode: "bogus", latest: 5 }));
  assert.deepEqual(readUpdateConfig(home), { mode: "off" });
});

test("fetchLatest returns only the version and rejects bad answers", async () => {
  assert.equal(await fetchLatest(reply("1.2.3")), "1.2.3");
  await assert.rejects(fetchLatest((async () => new Response("{}", { status: 500 })) as typeof fetch));
  await assert.rejects(fetchLatest((async () => new Response("{}")) as typeof fetch));
});

test("up to date", async () => {
  const { io, out, home } = setup();
  assert.equal(await runUpdate([], io, { fetch: reply(version()) }), 0);
  assert.equal(out[0], `ZenArch ${version()} is up to date`);
  assert.equal(readUpdateConfig(home).latest, version());
});

test("newer version available, --yes logs rollback and installs", async () => {
  const { io, out, home } = setup();
  assert.equal(await runUpdate([], io, { fetch: reply("99.0.0") }), 0);
  assert.match(out[0]!, /ZenArch 99\.0\.0 is available \(you have .+\)\. Upgrade: npm install -g zenarch@latest\nor run: zenarch update --yes/);
  let ran = 0;
  assert.equal(await runUpdate(["--yes"], io, { fetch: reply("99.0.0"), install: async () => (ran++, 0) }), 0);
  assert.equal(ran, 1);
  assert.ok(readFileSync(path.join(home, "update.log"), "utf8").includes(`rollback: npm install -g zenarch@${version()}`));
});

test("network error exits 1", async () => {
  const { io, err } = setup();
  const code = await runUpdate([], io, { fetch: (async () => { throw new Error("offline"); }) as typeof fetch });
  assert.equal(code, 1);
  assert.match(err[0]!, /Could not check for updates: offline/);
});

test("--auto modes and --status", async () => {
  const { io, out, home } = setup();
  assert.equal(await main(["update", "--auto", "on"], io), 0);
  assert.equal(readUpdateConfig(home).mode, "auto");
  assert.match(out[0]!, /at most once a day/);
  assert.equal(await main(["update", "--auto", "notify"], io), 0);
  assert.equal(readUpdateConfig(home).mode, "notify");
  assert.equal(await main(["update", "--auto", "off"], io), 0);
  assert.equal(readUpdateConfig(home).mode, "off");
  assert.equal(await main(["update", "--status"], io), 0);
  assert.match(out.at(-1)!, /Mode: off\nLast check: never\nLatest seen: unknown/);
});

test("bad flags exit 2", async () => {
  const { io, err } = setup();
  assert.equal(await main(["update", "--bogus"], io), 2);
  assert.equal(await main(["update", "--auto", "maybe"], io), 2);
  assert.equal(await main(["update", "--auto"], io), 2);
  assert.match(err[0]!, /Usage: zenarch update/);
});

test("until zenarch is on npm, no registry answer is trusted and no installer asks npm for the name", async () => {
  if (ON_NPM) return;
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    return new Response(JSON.stringify({ version: "99.0.0" }));
  }) as typeof fetch;
  try {
    await assert.rejects(fetchLatest(), /not on the npm registry yet/);
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = real;
  }
  for (const f of ["install.sh", "install.ps1", "index.html"]) {
    const text = readFileSync(new URL(`../site/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(text, /npm (view|install -g) zenarch\b/, f);
  }
});
