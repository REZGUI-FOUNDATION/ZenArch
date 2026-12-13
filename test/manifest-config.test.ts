import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { mergeLayers, pluginSettings, readUserLayer } from "../src/core/config.ts";
import { ManifestError, parseManifest } from "../src/core/manifest.ts";

describe("parseManifest", () => {
  test("fills defaults for a minimal manifest", () => {
    const m = parseManifest({ name: "zenarch-tab-sessions", version: "0.1.0", kind: "ui" });
    assert.deepEqual(m.provides, []);
    assert.deepEqual(m.requires, []);
    assert.deepEqual(m.permissions, { fs: [], net: [], exec: [], actions: [] });
    assert.equal(m.sensitivity, "S1");
  });

  test("accepts a scoped name, a pre-release version and a sha256", () => {
    const m = parseManifest({
      name: "@zenarch/adapter-x",
      version: "1.0.0-rc.1",
      kind: "adapter-harness",
      provides: ["sessions"],
      permissions: { fs: ["~/.claude/projects"] },
      sensitivity: "S2",
      sha256: "a".repeat(64),
    });
    assert.equal(m.name, "@zenarch/adapter-x");
    assert.deepEqual(m.permissions.fs, ["~/.claude/projects"]);
  });

  test("lists every problem", () => {
    assert.throws(
      () => parseManifest({ name: "Bad Name", version: "1", kind: "nope" }),
      (error: unknown) =>
        error instanceof ManifestError && /name/.test(error.message) && /version/.test(error.message) && /kind/.test(error.message),
    );
  });

  test("refuses unknown fields, also inside permissions", () => {
    assert.throws(() => parseManifest({ name: "p", version: "1.0.0", kind: "ui", extra: 1 }), ManifestError);
    assert.throws(() => parseManifest({ name: "p", version: "1.0.0", kind: "ui", permissions: { root: [] } }), ManifestError);
  });

  test("the policy engine and the deny list are never plugins", () => {
    for (const service of ["policy", "deny-list", "audit", "registry"]) {
      assert.throws(() => parseManifest({ name: "p", version: "1.0.0", kind: "policy", provides: [service] }), /owned by the core/);
    }
  });

  test("refuses a service listed twice and a missing manifest", () => {
    assert.throws(() => parseManifest({ name: "p", version: "1.0.0", kind: "ui", provides: ["a", "a"] }), /twice/);
    assert.throws(() => parseManifest(undefined), ManifestError);
  });
});

describe("mergeLayers", () => {
  test("later layers win, objects merge, arrays are replaced", () => {
    const merged = mergeLayers({
      runtime: { plugins: { a: { enabled: false } } },
      base: { ui: { lang: "en", tabs: ["x", "y"] }, plugins: { a: { options: { k: 1 } } } },
      user: { ui: { lang: "ar", tabs: ["z"] } },
    });
    assert.deepEqual(merged, {
      ui: { lang: "ar", tabs: ["z"] },
      plugins: { a: { options: { k: 1 }, enabled: false } },
    });
  });

  test("does not change its inputs", () => {
    const base = { plugins: { a: { options: { k: 1 } } } };
    mergeLayers({ base, user: { plugins: { a: { options: { k: 2 } } } } });
    assert.deepEqual(base, { plugins: { a: { options: { k: 1 } } } });
  });

  test("a bad layer is named in the error", () => {
    assert.throws(() => mergeLayers({ project: { plugins: { a: { enabled: "yes" } } } }), /invalid project config/);
  });

  test("a __proto__ key cannot reach Object.prototype", () => {
    mergeLayers({ user: JSON.parse('{"__proto__": {"polluted": true}}') });
    assert.equal((Object.prototype as Record<string, unknown>)["polluted"], undefined);
  });
});

test("pluginSettings: a plugin with no row is on with no options", () => {
  const config = mergeLayers({ base: { plugins: { off: { enabled: false } } } });
  assert.deepEqual(pluginSettings(config, "other"), { enabled: true, options: {} });
  assert.equal(pluginSettings(config, "off").enabled, false);
});

describe("readUserLayer", () => {
  const dirs: string[] = [];
  after(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });
  const tempHome = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "zenarch-config-"));
    dirs.push(dir);
    return dir;
  };

  test("a missing file gives undefined", () => {
    assert.equal(readUserLayer(tempHome()), undefined);
  });

  test("reads <home>/config/config.json", () => {
    const home = tempHome();
    mkdirSync(path.join(home, "config"));
    writeFileSync(path.join(home, "config", "config.json"), '{"plugins":{"a":{"enabled":false}}}');
    assert.deepEqual(readUserLayer(home), { plugins: { a: { enabled: false } } });
  });

  test("invalid JSON throws an error that names the file", () => {
    const home = tempHome();
    mkdirSync(path.join(home, "config"));
    writeFileSync(path.join(home, "config", "config.json"), "{oops");
    assert.throws(() => readUserLayer(home), /config\.json is not valid JSON/);
  });
});
