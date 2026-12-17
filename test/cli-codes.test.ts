// P6-143: an error printed by a command ends with its code and what to type next; exit codes stay.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { main } from "../src/cli/main.ts";
import { runUpdate } from "../src/cli/update.ts";
import { Journal } from "../src/core/journal.ts";
import { isCode } from "../src/core/problems.ts";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const temp = () => {
  const d = mkdtempSync(path.join(tmpdir(), "zenarch-codes-"));
  dirs.push(d);
  return d;
};
async function run(argv: string[]) {
  const lines: string[] = [];
  const code = await main(argv, { out: (s) => void lines.push(s), err: (s) => void lines.push(s) });
  return { code, lines };
}
const lastCode = (lines: string[]): string => /^(ZEN-[A-Z]+-\d\d): /.exec(lines.at(-1) ?? "")?.[1] ?? "";

describe("the codes in the terminal (P6-143)", () => {
  it("backup: no data, then a folder inside the data home, each ends with ZEN-BACKUP-01 and what to type", async () => {
    const base = temp();
    const none = await run(["backup", base, "--home", path.join(base, "nothing")]);
    assert.equal(none.code, 1);
    assert.equal(lastCode(none.lines), "ZEN-BACKUP-01");
    assert.match(none.lines.at(-1)!, /Type: zenarch doctor$/);
    const home = path.join(base, "home");
    new Journal(home).append("hook.session-start", { session_id: "s1" }, { source: "claude-code" });
    const inside = await run(["backup", path.join(home, "inside"), "--home", home]);
    assert.equal(inside.code, 1);
    assert.match(inside.lines.at(-2)!, /^Backup failed: /, "the old line is still there");
    assert.equal(lastCode(inside.lines), "ZEN-BACKUP-01");
  });

  it("restore: a folder that is not a backup is ZEN-BACKUP-03; usage errors keep their code 2 and have no code", async () => {
    const base = temp();
    const empty = path.join(base, "empty");
    mkdirSync(empty);
    const r = await run(["restore", empty, "--yes", "--home", path.join(base, "h")]);
    assert.equal(r.code, 1);
    assert.equal(lastCode(r.lines), "ZEN-BACKUP-03");
    const usage = await run(["restore"]);
    assert.equal(usage.code, 2);
    assert.equal(lastCode(usage.lines), "");
  });

  it("restore that passed its check and then failed is ZEN-BACKUP-02", async () => {
    const base = temp();
    const home = path.join(base, "home");
    new Journal(home).append("hook.session-start", { session_id: "s1" }, { source: "claude-code" });
    assert.equal((await run(["backup", base, "--home", home])).code, 0);
    writeFileSync(path.join(home, "server.json"), "{}"); // the restore refuses while a server seems to run
    const folder = path.join(base, (await import("node:fs")).readdirSync(base).find((n) => n.startsWith("zenarch-backup-"))!);
    const r = await run(["restore", folder, "--yes", "--home", home]);
    assert.equal(r.code, 1);
    assert.equal(lastCode(r.lines), "ZEN-BACKUP-02");
  });

  it("update: a failed check is ZEN-UPD-01, a failed install is ZEN-UPD-02", async () => {
    const was = process.env["ZENARCH_HOME"];
    process.env["ZENARCH_HOME"] = temp();
    try {
      const lines: string[] = [];
      const io = { out: (s: string) => void lines.push(s), err: (s: string) => void lines.push(s) };
      const code = await runUpdate([], io, { fetch: async () => { throw new Error("offline"); } });
      assert.equal(code, 1);
      assert.equal(lastCode(lines), "ZEN-UPD-01");
      lines.length = 0;
      const ok = async () => new Response(JSON.stringify({ version: "999.0.0" }), { status: 200 });
      const code2 = await runUpdate(["--yes"], io, { fetch: ok as typeof fetch, install: async () => 3 });
      assert.equal(code2, 1);
      assert.equal(lastCode(lines), "ZEN-UPD-02");
    } finally {
      if (was === undefined) delete process.env["ZENARCH_HOME"];
      else process.env["ZENARCH_HOME"] = was;
    }
  });

  it("every code a command prints is in the table", () => {
    for (const c of ["ZEN-BACKUP-01", "ZEN-BACKUP-02", "ZEN-BACKUP-03", "ZEN-UPD-01", "ZEN-UPD-02", "ZEN-SERVE-02", "ZEN-SERVE-03", "ZEN-SERVE-05", "ZEN-SERVE-06", "ZEN-SERVE-07", "ZEN-REPAIR-05", "ZEN-CONN-01", "ZEN-SENS-03"]) assert.ok(isCode(c), c);
  });
});
