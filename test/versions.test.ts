// Every file that names the version of a release says the same one, so no registry gets a mixed release.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (f: string): string => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("package.json, the lock file, server.json and the PyPI launcher name one version", () => {
  const pkg = JSON.parse(read("package.json")) as { version: string; mcpName: string };
  const lock = JSON.parse(read("package-lock.json")) as { version: string };
  const server = JSON.parse(read("server.json")) as { name: string; description: string; version: string; packages: { version: string }[] };
  assert.equal(lock.version, pkg.version);
  assert.equal(server.version, pkg.version);
  assert.deepEqual(server.packages.map((p) => p.version), [pkg.version]);
  assert.equal(/__version__ = "([^"]+)"/.exec(read("packaging/pypi/src/zenarch/__init__.py"))?.[1], pkg.version);
  assert.equal(server.name, pkg.mcpName);
  assert.ok(server.description.length <= 100, "the MCP registry refuses a longer one");
});
