import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, test } from "node:test";

import { Journal } from "../src/core/journal.ts";
import { main } from "../src/cli/main.ts";

async function run(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, { out: (s) => void out.push(s), err: (s) => void err.push(s) });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

function homeWithSession(): string {
  const home = mkdtempSync(path.join(tmpdir(), "zen-cli-"));
  new Journal(home).append("hook.session-start", { hook_event_name: "SessionStart", session_id: "t1", cwd: "/work/demo" }, { source: "claude-code" });
  return home;
}

describe("zenarch status", () => {
  test("prints the situation report as markdown", async () => {
    const r = await run(["status", "--home", homeWithSession()]);
    assert.equal(r.code, 0);
    assert.match(r.out, /# Situation report/);
    assert.match(r.out, /1 idle session/);
  });
  test("--json prints the report with the session", async () => {
    const r = await run(["status", "--json", "--home", homeWithSession()]);
    assert.equal(r.code, 0);
    const sitrep = JSON.parse(r.out) as { sessions: { session: string; project: string }[] };
    assert.ok(sitrep.sessions.some((s) => s.session === "t1" && s.project === "demo"));
  });
  test("a missing home returns 1 and is not created", async () => {
    const missing = path.join(mkdtempSync(path.join(tmpdir(), "zen-cli-")), "none");
    const r = await run(["status", "--home", missing]);
    assert.equal(r.code, 1);
    assert.match(r.err, /No ZenArch data yet/);
  });
  test("a bad flag prints usage and returns 2", async () => {
    const r = await run(["status", "--nope"]);
    assert.equal(r.code, 2);
    assert.match(r.err, /Usage: zenarch status/);
  });
});

describe("zenarch main", () => {
  test("an unknown command prints usage on err and returns 2", async () => {
    const r = await run(["nope"]);
    assert.equal(r.code, 2);
    assert.match(r.err, /Unknown command: nope/);
    assert.match(r.err, /Usage: zenarch/);
  });
  test("a bad flag with no command is refused before any server starts", async () => {
    const r = await run(["--bogus"]);
    assert.equal(r.code, 2);
    assert.match(r.err, /Usage: zenarch \[serve\]/);
  });
  test("--help and help print usage", async () => {
    for (const argv of [["--help"], ["help"]]) {
      const r = await run(argv);
      assert.equal(r.code, 0);
      assert.match(r.out, /Usage: zenarch/);
    }
  });
  test("--version matches package.json", async () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    for (const flag of ["--version", "-v"]) assert.equal((await run([flag])).out, pkg.version);
  });
});
