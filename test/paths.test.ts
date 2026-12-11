import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import {
  DEFAULT_DIR_NAME,
  ensureHome,
  isWithin,
  PathOutsideRootError,
  resolveInside,
  zenarchHome,
} from "../src/core/paths.ts";

const isWindows = process.platform === "win32";
let sandbox = "";
let root = "";
let outside = "";

before(() => {
  sandbox = realpathSync.native(mkdtempSync(path.join(tmpdir(), "zenarch-paths-")));
  root = path.join(sandbox, "Home");
  outside = path.join(sandbox, "outside");
  mkdirSync(path.join(root, "events"), { recursive: true });
  mkdirSync(outside);
  writeFileSync(path.join(outside, "secret.txt"), "not yours");
});

after(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

// A directory link that needs no admin rights: a junction on Windows, a symlink elsewhere.
function linkDir(target: string, link: string): void {
  symlinkSync(target, link, isWindows ? "junction" : "dir");
}

describe("zenarchHome", () => {
  test("defaults to .zenarch in the user's home", () => {
    const home = path.resolve("/users/someone");
    assert.equal(zenarchHome({ env: {}, userHome: home }), path.join(home, DEFAULT_DIR_NAME));
  });

  test("ZENARCH_HOME moves the root", () => {
    const custom = path.resolve("/data/zen");
    assert.equal(zenarchHome({ env: { ZENARCH_HOME: custom }, userHome: "/x" }), custom);
  });

  test("an empty ZENARCH_HOME is ignored", () => {
    const home = path.resolve("/users/someone");
    assert.equal(zenarchHome({ env: { ZENARCH_HOME: "  " }, userHome: home }), path.join(home, DEFAULT_DIR_NAME));
  });

  test("a relative ZENARCH_HOME is refused", () => {
    assert.throws(() => zenarchHome({ env: { ZENARCH_HOME: "data/zen" } }), /absolute/);
  });

  test("on Windows, a path without its drive is refused", { skip: !isWindows }, () => {
    assert.throws(() => zenarchHome({ env: { ZENARCH_HOME: "\\data\\zen" } }), /drive/);
    assert.throws(() => zenarchHome({ env: { ZENARCH_HOME: "C:data" } }), /drive/);
    assert.equal(zenarchHome({ env: { ZENARCH_HOME: "\\\\server\\share\\zen" } }), "\\\\server\\share\\zen");
  });
});

describe("ensureHome", () => {
  test("creates the root and returns its real path", () => {
    const fresh = path.join(sandbox, "fresh", "nested");
    const real = ensureHome(fresh);
    assert.ok(statSync(real).isDirectory());
    if (!isWindows) assert.equal(statSync(real).mode & 0o777, 0o700);
  });
});

describe("resolveInside", () => {
  test("accepts paths inside the root, existing or not", () => {
    assert.equal(resolveInside(root, "events"), path.join(root, "events"));
    assert.equal(resolveInside(root, "events/2026-12-11.jsonl"), path.join(root, "events", "2026-12-11.jsonl"));
    assert.equal(resolveInside(root, "new/deep/file.json"), path.join(root, "new", "deep", "file.json"));
    assert.equal(resolveInside(root, "..not-a-parent"), path.join(root, "..not-a-parent"));
  });

  test("refuses '..' that climbs out", () => {
    assert.throws(() => resolveInside(root, "../outside/secret.txt"), PathOutsideRootError);
    assert.throws(() => resolveInside(root, "events/../../outside"), PathOutsideRootError);
    assert.throws(() => resolveInside(root, ".."), PathOutsideRootError);
  });

  test("refuses absolute, drive and UNC paths", () => {
    assert.throws(() => resolveInside(root, outside), PathOutsideRootError);
    assert.throws(() => resolveInside(root, "C:secret.txt"), PathOutsideRootError);
    assert.throws(() => resolveInside(root, "\\\\server\\share\\x"), PathOutsideRootError);
    assert.throws(() => resolveInside(root, "a\0b"), PathOutsideRootError);
  });

  test("refuses a directory link that points outside the root", () => {
    linkDir(outside, path.join(root, "escape"));
    assert.throws(() => resolveInside(root, "escape"), PathOutsideRootError);
    assert.throws(() => resolveInside(root, "escape/secret.txt"), PathOutsideRootError);
    assert.throws(() => resolveInside(root, "escape/not-yet.txt"), PathOutsideRootError);
  });

  test("refuses a dangling link whose missing target is outside the root", () => {
    linkDir(path.join(outside, "not-created"), path.join(root, "dangling"));
    assert.throws(() => resolveInside(root, "dangling"), PathOutsideRootError);
    assert.throws(() => resolveInside(root, "dangling/file.txt"), PathOutsideRootError);
  });

  test("accepts a directory link that stays inside the root", () => {
    linkDir(path.join(root, "events"), path.join(root, "events-link"));
    assert.equal(resolveInside(root, "events-link/a.jsonl"), path.join(root, "events-link", "a.jsonl"));
  });

  test("accepts a root that is itself a link", () => {
    const linkedRoot = path.join(sandbox, "linked-root");
    linkDir(root, linkedRoot);
    assert.equal(resolveInside(linkedRoot, "events"), path.join(linkedRoot, "events"));
    assert.throws(() => resolveInside(linkedRoot, "escape/secret.txt"), PathOutsideRootError);
  });

  test("refuses a file link that points outside the root", (t) => {
    try {
      symlinkSync(path.join(outside, "secret.txt"), path.join(root, "file-link"), "file");
    } catch (error) {
      // Windows needs admin rights or Developer Mode for file symlinks.
      if ((error as NodeJS.ErrnoException).code === "EPERM") return t.skip("file symlinks not allowed here");
      throw error;
    }
    assert.throws(() => resolveInside(root, "file-link"), PathOutsideRootError);
  });

  test("ignores letter case where the file system does", (t) => {
    const otherCase = path.join(sandbox, "HOME");
    if (!existsSync(otherCase)) return t.skip("case-sensitive file system");
    assert.equal(resolveInside(otherCase, "events"), path.join(otherCase, "events"));
    assert.throws(() => resolveInside(otherCase, "escape/secret.txt"), PathOutsideRootError);
    assert.throws(() => resolveInside(otherCase, "../outside"), PathOutsideRootError);
  });
});

describe("isWithin", () => {
  test("a sibling with the same prefix is not inside", () => {
    assert.equal(isWithin(path.join(sandbox, "Home"), path.join(sandbox, "Home2")), false);
  });

  test("letter case counts only on Windows", () => {
    assert.equal(isWithin(path.join(sandbox, "Home"), path.join(sandbox, "HOME", "x")), isWindows);
  });
});
