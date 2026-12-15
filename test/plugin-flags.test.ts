import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";

import { parseManifest } from "../src/core/manifest.ts";
import { fsGrants, IsolationError, isolationFlags } from "../src/core/plugin-flags.ts";

const root = path.resolve("/zen");
const paths = { pluginDir: path.join(root, "plugins", "demo"), dataDir: path.join(root, "plugins-data", "demo"), shim: path.join(root, "shim.mjs"), userHome: path.resolve("/home/u") };
const manifest = (fs: string[] = [], exec: string[] = []) => parseManifest({ name: "demo", version: "1.0.0", kind: "automation", permissions: { fs, exec } });

describe("isolation flags (P4-010)", () => {
  it("grants reading the plugin, the shim and the data folder, and writing only the data folder", () => {
    assert.deepEqual(isolationFlags(manifest(), paths), [
      "--permission",
      `--allow-fs-read=${paths.pluginDir}`,
      `--allow-fs-read=${paths.shim}`,
      `--allow-fs-read=${paths.dataDir}`,
      `--allow-fs-write=${paths.dataDir}`,
    ]);
  });

  it("adds declared reads (with ~/) and writes inside the data folder", () => {
    const flags = isolationFlags(manifest(["read:~/.claude/projects", "write:cache", "free text is shown, not granted"]), paths);
    assert.ok(flags.includes(`--allow-fs-read=${path.join(paths.userHome, ".claude", "projects")}`));
    assert.ok(flags.includes(`--allow-fs-write=${path.join(paths.dataDir, "cache")}`));
    assert.equal(flags.filter((f) => f.startsWith("--allow-fs-write=")).length, 2);
  });

  it("refuses writes that leave the data folder and relative reads", () => {
    for (const bad of ["write:../other", "write:/etc", "write:", "write:C:\\x", "read:relative/path"]) {
      assert.throws(() => fsGrants(manifest([bad]), paths), IsolationError, bad);
    }
  });

  it("allows child processes only when exec is declared, and never addons, WASI or workers", () => {
    assert.ok(!isolationFlags(manifest(), paths).includes("--allow-child-process"));
    const flags = isolationFlags(manifest([], ["git"]), paths);
    assert.ok(flags.includes("--allow-child-process"));
    assert.ok(!flags.some((f) => /addons|wasi|worker/.test(f)));
  });
});
