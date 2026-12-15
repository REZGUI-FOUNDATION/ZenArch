import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";

import { AuditLog } from "../src/core/audit.ts";
import { main } from "../src/cli/main.ts";

async function run(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { out: (s) => void out.push(s), err: (s) => void err.push(s) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

const tempHome = () => mkdtempSync(path.join(tmpdir(), "zen-audit-cli-"));

describe("zenarch audit verify (P4-024)", () => {
  test("a fresh home has 0 entries and exits 0", async () => {
    const r = await run(["audit", "verify", "--home", tempHome()]);
    assert.deepEqual([r.code, r.out], [0, "ok: 0 entries"]);
  });

  test("prints the count and the head of a sound chain", async () => {
    const home = tempHome();
    const log = new AuditLog(home);
    for (let i = 0; i < 3; i++) log.append({ actor: "test", action: "demo.step" });
    const head = log.head()!;
    const r = await run(["audit", "verify", "--home", home]);
    assert.deepEqual([r.code, r.out], [0, `ok: 3 entries, head 3:${head.hash.slice(0, 12)}`]);
    const j = await run(["audit", "verify", "--json", "--home", home]);
    assert.deepEqual(JSON.parse(j.out), { ok: true, count: 3, head });
  });

  test("usage errors exit 2", async () => {
    for (const argv of [["audit"], ["audit", "repair"], ["audit", "verify", "--nope"], ["audit", "verify", "--home"]]) {
      const r = await run(argv);
      assert.equal(r.code, 2, argv.join(" "));
      assert.match(r.err, /Usage: zenarch audit verify/);
    }
  });

  test("--head catches lines cut from the end", async () => {
    const home = tempHome();
    const log = new AuditLog(home);
    for (let i = 0; i < 4; i++) log.append({ actor: "test", action: "demo.step" });
    const kept = log.head()!;
    const arg = `${kept.seq}:${kept.hash.slice(0, 12)}`;
    assert.equal((await run(["audit", "verify", "--home", home, "--head", arg])).code, 0);
    const file = path.join(home, "audit", readdirSync(path.join(home, "audit"))[0]!);
    writeFileSync(file, readFileSync(file, "utf8").split("\n").slice(0, 2).join("\n") + "\n");
    assert.equal((await run(["audit", "verify", "--home", home])).code, 0, "a shorter chain is still a chain");
    const r = await run(["audit", "verify", "--home", home, "--head", arg]);
    assert.deepEqual([r.code, r.out], [1, "broken: cut or changed at or before seq 4 (2 entries checked)"]);
    assert.equal((await run(["audit", "verify", "--home", home, "--head", "4:abc"])).code, 2, "a short prefix is a usage error");
  });
});
