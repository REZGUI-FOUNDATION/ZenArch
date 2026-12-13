import assert from "node:assert/strict";
import { test } from "node:test";
import { issueUrl, parseAbout } from "../ui/src/lib/issue.ts";

test("the issue link carries only version, OS and Node, by template field id", () => {
  const u = new URL(issueUrl({ version: "0.1.0", os: "win32 10.0.22000", node: "24.1.0" }));
  assert.equal(`${u.origin}${u.pathname}`, "https://github.com/REZGUI-FOUNDATION/ZenArch/issues/new");
  assert.deepEqual([...u.searchParams.keys()].sort(), ["env", "template", "title", "version"]);
  assert.equal(u.searchParams.get("template"), "bug_report.yml");
  assert.equal(u.searchParams.get("version"), "0.1.0");
  assert.equal(u.searchParams.get("env"), "ZenArch 0.1.0\nOS: win32 10.0.22000\nNode.js: 24.1.0");
});

test("parseAbout accepts the three fields only", () => {
  assert.deepEqual(parseAbout({ version: "1", os: "x", node: "2", extra: 1 }), { version: "1", os: "x", node: "2" });
  assert.equal(parseAbout({ version: "1" }), undefined);
  assert.equal(parseAbout(null), undefined);
});
