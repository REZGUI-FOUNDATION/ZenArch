// Milestone M4-B, second half (task P4-022): rollback brings back the previous accepted version.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { main } from "../src/cli/main.ts";
import { EventBus } from "../src/core/events.ts";
import { loadPluginDir } from "../src/core/loader.ts";
import { acceptPlugin, readLock, rollbackPlugin } from "../src/core/plugin-lock.ts";

function write(dir: string, version: string) {
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "rb", license: "MIT", main: "index.mjs", zenarch: { name: "rb", version, kind: "automation" } }));
  writeFileSync(path.join(dir, "index.mjs"), `export default { version: "${version}", activate() {} };`);
}
async function run(argv: string[]) {
  const out: string[] = [];
  const code = await main(argv, { out: (s) => void out.push(s), err: (s) => void out.push(s) });
  return { code, out: out.join("\n") };
}

describe("plugin rollback (P4-022, milestone M4-B)", () => {
  it("rolls back to the kept copy of the previous version, audited, the user's folder untouched", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-rb-h-"));
    const dir = mkdtempSync(path.join(tmpdir(), "zen-rb-p-"));
    write(dir, "1.0.0");
    const first = acceptPlugin(home, dir).entry;
    write(dir, "2.0.0");
    acceptPlugin(home, dir);
    assert.equal(readLock(home).plugins["rb"]!.previous?.version, "1.0.0");
    const dry = await run(["plugins", "rollback", "rb", "--home", home]);
    assert.match(dry.out, /from 2\.0\.0 to 1\.0\.0\. Nothing written/);
    assert.equal(readLock(home).plugins["rb"]!.version, "2.0.0");
    const r = await run(["plugins", "rollback", "rb", "--yes", "--home", home]);
    assert.equal(r.code, 0, r.out);
    const now = readLock(home).plugins["rb"]!;
    assert.equal(now.version, "1.0.0");
    assert.equal(now.treeHash, first.treeHash);
    const plugin = await loadPluginDir(now.folder, { lockHome: home, isolate: { bus: new EventBus(), events: [] } });
    assert.equal((plugin.manifest as { version: string }).version, "1.0.0");
    assert.match(readFileSync(path.join(dir, "index.mjs"), "utf8"), /2\.0\.0/, "the user's folder is untouched");
    assert.deepEqual(new AuditLog(home).verify(), { ok: true, count: 3 });
    assert.equal((await run(["plugins", "rollback", "rb", "--yes", "--home", home])).code, 1, "one level only");
  });

  it("refuses when the kept copy was changed, and keeps only one previous copy", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-rb-h-"));
    const dir = mkdtempSync(path.join(tmpdir(), "zen-rb-p-"));
    write(dir, "1.0.0");
    const v1 = acceptPlugin(home, dir).entry;
    write(dir, "2.0.0");
    acceptPlugin(home, dir);
    write(dir, "3.0.0");
    acceptPlugin(home, dir);
    assert.equal(existsSync(v1.copy!), false, "the copy two versions back is removed");
    const prev = readLock(home).plugins["rb"]!.previous!;
    writeFileSync(path.join(prev.copy!, "index.mjs"), "tampered");
    assert.throws(() => rollbackPlugin(home, "rb"), /missing or changed/);
    assert.equal(readLock(home).plugins["rb"]!.version, "3.0.0");
  });
});
