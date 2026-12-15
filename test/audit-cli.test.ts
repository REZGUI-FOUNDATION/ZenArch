import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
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
});
