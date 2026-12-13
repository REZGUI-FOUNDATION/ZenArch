import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { staticFile } from "../src/server/static.ts";

function setup(): { root: string; outside: string } {
  const base = mkdtempSync(path.join(tmpdir(), "zen-static-"));
  const root = path.join(base, "ui");
  mkdirSync(path.join(root, "assets"), { recursive: true });
  writeFileSync(path.join(root, "index.html"), "<p>ui</p>");
  writeFileSync(path.join(root, "assets", "app.js"), "1");
  writeFileSync(path.join(root, ".env"), "SECRET=1");
  const outside = path.join(base, "secret.txt");
  writeFileSync(outside, "secret");
  return { root, outside };
}

test("serves files inside the root, index.html for /", () => {
  const { root } = setup();
  assert.equal(staticFile(root, "/"), path.join(root, "index.html"));
  assert.equal(staticFile(root, "/assets/app.js"), path.join(root, "assets", "app.js"));
});

test("refuses traversal, encoded tricks, hidden files, folders and missing files", () => {
  const { root } = setup();
  const bad = ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/%2e%2e/%2e%2e/secret.txt", "/..%5csecret.txt", "/%2e%2e%5csecret.txt",
    "/.env", "/assets", "/missing.js", "/%00", "/%E0%A4%A", "/C:/Windows/win.ini", "//etc/passwd"];
  for (const p of bad) assert.equal(staticFile(root, p), undefined, p);
});

test("refuses a link that points out of the root", (t) => {
  const { root, outside } = setup();
  try {
    symlinkSync(outside, path.join(root, "link.txt"));
  } catch {
    t.skip("symlinks need extra rights on this system");
    return;
  }
  assert.equal(staticFile(root, "/link.txt"), undefined);
});
