import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { checkPlugin, installScripts, unpinned } from "../src/core/plugin-check.ts";

const zenarch = { name: "demo", version: "1.0.0", kind: "automation", permissions: { fs: ["write:cache"] } };
function plugin(pkg: Record<string, unknown>, files: Record<string, string> = {}): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-check-"));
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "demo", license: "MIT", main: "index.js", zenarch, ...pkg }));
  for (const [rel, text] of Object.entries({ "index.js": "export default { activate() {} };", ...files })) {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    writeFileSync(path.join(dir, rel), text);
  }
  return dir;
}
const line = (r: ReturnType<typeof checkPlugin>, item: string) => r.lines.find((l) => l.item === item)!;

describe("plugin check report (P4-018)", () => {
  it("passes a clean plugin, with the tree line a warning until it is accepted", () => {
    const dir = plugin({ dependencies: { zod: "4.6.7" } });
    const r = checkPlugin(dir);
    assert.equal(r.ok, true);
    assert.equal(r.name, "demo");
    assert.equal(line(r, "tree").result, "warn");
    assert.equal(line(r, "permissions").detail, "fs write:cache");
    assert.equal(checkPlugin(dir, r.treeHash).lines.find((l) => l.item === "tree")!.result, "pass");
  });

  it("fails when a file changed after the lock", () => {
    const dir = plugin({});
    const locked = checkPlugin(dir).treeHash!;
    writeFileSync(path.join(dir, "index.js"), "changed");
    const r = checkPlugin(dir, locked);
    assert.equal(r.ok, false);
    assert.match(line(r, "tree").detail, /changed since it was accepted/);
  });

  it("refuses ranges, tags, git and URL versions", () => {
    assert.deepEqual(unpinned({ dependencies: { a: "1.2.3", b: "^1.2.3", c: "~1", d: "*", e: "latest" }, optionalDependencies: { f: "git+https://example.invalid/x.git", g: "1.0.0-beta.1" } }), ["b@^1.2.3", "c@~1", "d@*", "e@latest", "f@git+https://example.invalid/x.git"]);
    assert.equal(checkPlugin(plugin({ dependencies: { zod: "^4.0.0" } })).ok, false);
  });

  it("refuses install scripts", () => {
    assert.deepEqual(installScripts({ scripts: { test: "x", postinstall: "y", prepare: "z" } }), ["postinstall", "prepare"]);
    assert.equal(line(checkPlugin(plugin({ scripts: { postinstall: "node x" } })), "install scripts").result, "fail");
  });

  it("finds a secret in a text file without printing it, and skips binary files", () => {
    const key = ["sk", "ant", "x".repeat(30)].join("-");
    const r = checkPlugin(plugin({}, { "lib/config.js": `const k = "${key}";`, "logo.bin": `\0${key}` }));
    assert.equal(r.ok, false);
    assert.equal(line(r, "secrets").detail, "found in lib/config.js (anthropic-key)");
    assert.ok(!JSON.stringify(r).includes(key));
  });

  it("fails a bad manifest and a missing license", () => {
    const r = checkPlugin(plugin({ zenarch: { name: "demo" }, license: undefined }));
    assert.equal(line(r, "manifest").result, "fail");
    assert.deepEqual(line(r, "license"), { item: "license", result: "fail", detail: "missing" });
    assert.equal(r.ok, false);
  });

  it("passes a usual license and only warns on another one (board Q2)", () => {
    assert.equal(line(checkPlugin(plugin({ license: "Apache-2.0" })), "license").result, "pass");
    const gpl = checkPlugin(plugin({ license: "GPL-3.0-only" }));
    assert.equal(line(gpl, "license").result, "warn");
    assert.match(line(gpl, "license").detail, /GPL-3\.0-only is outside the usual list/);
    assert.equal(gpl.ok, true, "a warning does not block accept");
  });
});
