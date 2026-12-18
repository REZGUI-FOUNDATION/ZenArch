import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readAgentsRepos } from "../src/core/agents-repos.ts";

// ZenArch ships to everyone: no repo of one organisation may be a default in the code (P5-076).
const BAD = /agents-core|rezguilab/i;
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === "node_modules" ? [] : sources(join(dir, e.name))) : /\.(ts|tsx)$/.test(e.name) ? [join(dir, e.name)] : []));
}

test("ui/src and src name no organisation agents repo", () => {
  const files = [...sources("src"), ...sources("ui/src")];
  assert.ok(files.length > 100, "the walk found the sources");
  assert.deepEqual(files.filter((f) => BAD.test(readFileSync(f, "utf8"))), []);
});

test("a new home names no agents repo", () => {
  const home = mkdtempSync(join(tmpdir(), "zenarch-optin-"));
  try { assert.deepEqual(readAgentsRepos(home).repos, []); } finally { rmSync(home, { recursive: true, force: true }); }
});
