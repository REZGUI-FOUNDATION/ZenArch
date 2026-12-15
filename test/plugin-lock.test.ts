import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { main } from "../src/cli/main.ts";
import { lockedHash, readLock } from "../src/core/plugin-lock.ts";

const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));
function plugin(extra: Record<string, unknown> = {}): string {
  const dir = temp("zen-lockp-");
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "demo", license: "MIT", main: "index.js", zenarch: { name: "demo", version: "1.2.0", kind: "automation" }, ...extra }));
  writeFileSync(path.join(dir, "index.js"), "export default { activate() {} };");
  return dir;
}
async function run(argv: string[]) {
  const out: string[] = [];
  const code = await main(argv, { out: (s) => void out.push(s), err: (s) => void out.push(s) });
  return { code, out: out.join("\n") };
}

describe("plugin lock and zenarch plugins (P4-020)", () => {
  it("check is read only; accept writes nothing without --yes", async () => {
    const home = temp("zen-lockh-");
    const dir = plugin();
    const c = await run(["plugins", "check", dir, "--home", home]);
    assert.equal(c.code, 0);
    assert.match(c.out, /warn {2}tree: not accepted yet/);
    const a = await run(["plugins", "accept", dir, "--home", home]);
    assert.equal(a.code, 0);
    assert.match(a.out, /Nothing written/);
    assert.deepEqual(readLock(home).plugins, {});
  });

  it("accept --yes writes the lock line and the audit entry; a later change fails the check", async () => {
    const home = temp("zen-lockh-");
    const dir = plugin();
    const a = await run(["plugins", "accept", dir, "--yes", "--home", home]);
    assert.equal(a.code, 0, a.out);
    const entry = readLock(home).plugins["demo"]!;
    assert.equal(entry.version, "1.2.0");
    assert.equal(entry.license, "MIT");
    assert.equal(lockedHash(home, "demo"), entry.treeHash);
    const log = new AuditLog(home);
    assert.deepEqual(log.verify(), { ok: true, count: 1 });
    assert.equal((await run(["plugins", "check", dir, "--home", home])).code, 0);
    writeFileSync(path.join(dir, "index.js"), "changed");
    const c = await run(["plugins", "check", dir, "--home", home]);
    assert.equal(c.code, 1);
    assert.match(c.out, /FAIL {2}tree: changed since it was accepted/);
  });

  it("refuses to accept a plugin with a failing line", async () => {
    const home = temp("zen-lockh-");
    const a = await run(["plugins", "accept", plugin({ scripts: { postinstall: "x" } }), "--yes", "--home", home]);
    assert.equal(a.code, 1);
    assert.match(a.out, /Not accepted/);
    assert.deepEqual(readLock(home).plugins, {});
  });

  it("usage errors exit 2", async () => {
    for (const argv of [["plugins"], ["plugins", "check"], ["plugins", "remove", "x"], ["plugins", "check", "x", "--yes"]]) assert.equal((await run(argv)).code, 2, argv.join(" "));
  });
});
