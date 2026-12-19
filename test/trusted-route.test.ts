// Task P4-062: only the human's screen changes the trusted folders, through /api/autonomy/trusted.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { AutonomyRefused, readTrustedProjects, saveAutonomy, saveTrustedProjects } from "../src/core/autonomy-store.ts";
import { saveFolder } from "../src/core/launch.ts";
import { WRITE_PATHS } from "../src/server/guard.ts";
import { startServer } from "../src/server/http.ts";
import { PHONE_WRITE_PATHS } from "../src/server/phone-listener.ts";
import { TRUSTED_PATH, trustedRoute } from "../src/server/trusted-route.ts";

const root = mkdtempSync(path.join(tmpdir(), "zenarch-trusted-route-"));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const setup = async () => {
  const user = path.join(root, `user${++n}`);
  const home = path.join(user, ".zenarch");
  const site = path.join(root, `work${n}`, "site");
  for (const d of [home, site]) mkdirSync(d, { recursive: true });
  const s = await startServer({ home, port: 0, token: "tok", routes: [trustedRoute(home, user)] });
  const url = `http://127.0.0.1:${s.port}${TRUSTED_PATH}`;
  const call = async (body?: unknown, headers: Record<string, string> = { origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin" }) => {
    const res = await fetch(url, { headers: { "x-zenarch-token": "tok", "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }) });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as { trusted?: { entry: string; works: boolean }[]; known?: string[]; error?: string } };
  };
  return { user, home, site, s, call };
};
const audit = (home: string) => readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");

describe("trusted folders route (P4-062)", () => {
  it("lists, adds and removes with a confirm, audited before and after, and keeps the rules", async () => {
    const { home, site, s, call } = await setup();
    try {
      const rules = [{ kind: "run-shell" as const, decision: "ask" as const }];
      saveAutonomy(home, { kind: "human" }, rules);
      saveFolder(home, site);
      assert.deepEqual((await call()).body, { trusted: [], known: [site], hook: null });
      assert.equal((await call({ op: "add", folder: site })).status, 400, "no confirm");
      assert.equal((await call({ op: "add", folder: site, confirm: true }, {})).status, 403, "no Origin");
      assert.deepEqual(readTrustedProjects(home), []);
      const added = await call({ op: "add", folder: `${site}${path.sep}`, confirm: true });
      assert.deepEqual([added.status, added.body], [200, { trusted: [{ entry: site, works: true }], known: [], hook: null }]);
      assert.match((await call({ op: "add", folder: site, confirm: true })).body.error ?? "", /already/);
      assert.equal((await call({ op: "remove", folder: "other", confirm: true })).status, 400);
      assert.deepEqual((await call({ op: "remove", folder: site, confirm: true })).body.trusted, []);
      const changes = audit(home).trim().split("\n").map((l) => JSON.parse(l) as { actor: string; action: string; detail: unknown }).filter((e) => e.action === "autonomy.trusted");
      assert.deepEqual(changes.map((e) => [e.actor, e.detail]), [["human:board", { before: [], after: [site] }], ["human:board", { before: [site], after: [] }]]);
      assert.deepEqual((JSON.parse(readFileSync(path.join(home, "control", "autonomy.json"), "utf8")) as { rules: unknown }).rules, rules);
    } finally {
      await s.close();
    }
  });

  it("refuses a drive, the home folder, the tools' own folders, a name, a relative path and a missing folder", async () => {
    const { user, home, site, s, call } = await setup();
    try {
      for (const folder of [path.parse(site).root, user, root, home, path.join(user, ".claude"), "site", "./site", "~", "", path.join(site, "gone"), 5]) {
        const r = await call({ op: "add", folder, confirm: true });
        assert.equal(r.status, 400, String(folder));
        assert.ok(r.body.error);
      }
      assert.deepEqual(readTrustedProjects(home), []);
    } finally {
      await s.close();
    }
  });

  it("shows an entry the hooks do not use, and a damaged file as an error", async () => {
    const { home, s, call } = await setup();
    try {
      saveTrustedProjects(home, { kind: "human" }, ["site"]);
      assert.deepEqual((await call()).body.trusted, [{ entry: "site", works: false }]);
      writeFileSync(path.join(home, "control", "autonomy.json"), JSON.stringify({ v: 2 }));
      assert.equal((await call()).status, 500);
    } finally {
      await s.close();
    }
  });

  it("is a write path of the PC only", () => {
    assert.ok(WRITE_PATHS.includes(TRUSTED_PATH));
    assert.ok(!PHONE_WRITE_PATHS.includes(TRUSTED_PATH));
    for (const f of readdirSync("src/server").filter((x) => x.startsWith("phone-"))) assert.doesNotMatch(readFileSync(path.join("src/server", f), "utf8"), /trustedRoute/, f);
  });

  it("the store refuses a non-human source and an unsafe folder, whoever calls it", () => {
    const user = path.join(root, "store");
    const home = path.join(user, ".zenarch");
    mkdirSync(home, { recursive: true });
    assert.throws(() => saveTrustedProjects(home, { kind: "agent", id: "a" }, ["/w/site"]), AutonomyRefused);
    for (const f of ["/", "C:\\", "D:", "~", "..", "w/site", user]) assert.throws(() => saveTrustedProjects(home, { kind: "human" }, [f], new Date(), user), Error, f);
    assert.deepEqual(readTrustedProjects(home), []);
  });
});

describe("the decision hook's real state (audit item 2.8)", () => {
  it("says installed, not installed, or not known, from Claude Code's settings file", async () => {
    const user = path.join(root, "hook-user");
    const home = path.join(user, ".zenarch");
    mkdirSync(home, { recursive: true });
    const file = path.join(root, "hook-settings.json");
    const get = async (settings?: string) => {
      const s = await startServer({ home, port: 0, token: "tok", routes: [trustedRoute(home, user, settings)] });
      try {
        const res = await fetch(`http://127.0.0.1:${s.port}${TRUSTED_PATH}`, { headers: { "x-zenarch-token": "tok" } });
        return ((await res.json()) as { hook?: unknown }).hook;
      } finally { await s.close(); }
    };
    writeFileSync(file, JSON.stringify({ hooks: { PermissionRequest: [{ matcher: "*", hooks: [{ type: "command", command: 'node "C:/z/src/sensors/decide.mjs"' }] }] } }));
    assert.equal(await get(file), true);
    writeFileSync(file, JSON.stringify({ hooks: {} }));
    assert.equal(await get(file), false);
    writeFileSync(file, "{ not json");
    assert.equal(await get(file), null, "an unreadable file claims nothing");
    assert.equal(await get(undefined), null);
  });
});
