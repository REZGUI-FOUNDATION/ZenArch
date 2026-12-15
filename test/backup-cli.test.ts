import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { main } from "../src/cli/main.ts";
import { Journal } from "../src/core/journal.ts";

async function run(argv: string[]) {
  const out: string[] = [];
  const code = await main(argv, { out: (s) => void out.push(s), err: (s) => void out.push(s) });
  return { code, out: out.join("\n") };
}

describe("zenarch backup and restore (P4-048)", () => {
  it("backs up, shows a dry run, then restores with --yes", async () => {
    const base = mkdtempSync(path.join(tmpdir(), "zen-bcli-"));
    const home = path.join(base, "home");
    new Journal(home).append("hook.session-start", { session_id: "s1" }, { source: "claude-code" });
    const b = await run(["backup", base, "--home", home]);
    assert.equal(b.code, 0, b.out);
    const folder = path.join(base, readdirSync(base).find((n) => n.startsWith("zenarch-backup-"))!);
    const dry = await run(["restore", folder, "--home", home]);
    assert.equal(dry.code, 0);
    assert.match(dry.out, /all checked.*Nothing written/);
    assert.equal(readdirSync(base).some((n) => n.includes("before-restore")), false);
    const r = await run(["restore", folder, "--yes", "--home", home]);
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /previous data is kept in/);
    assert.ok(existsSync(path.join(home, "events")));
  });

  it("errors: usage 2, missing home or bad backup 1", async () => {
    assert.equal((await run(["backup"])).code, 2);
    assert.equal((await run(["restore", "x", "--force"])).code, 2);
    assert.equal((await run(["backup", tmpdir(), "--home", path.join(tmpdir(), "zen-none-" + Date.now())])).code, 1);
    const r = await run(["restore", mkdtempSync(path.join(tmpdir(), "zen-notbackup-")), "--yes"]);
    assert.equal(r.code, 1);
    assert.match(r.out, /not a ZenArch backup/);
  });
});
