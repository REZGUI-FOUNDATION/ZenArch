import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { normalizeEndpoint, publicSettings, readKey, readSettings, saveSettings } from "../src/core/local-model.ts";

const tmp = () => mkdtempSync(path.join(tmpdir(), "zen-local-"));

test("endpoints are loopback only and end in /v1", () => {
  assert.equal(normalizeEndpoint("http://127.0.0.1:11434"), "http://127.0.0.1:11434/v1");
  assert.equal(normalizeEndpoint(" http://localhost:1234/v1/ "), "http://localhost:1234/v1");
  assert.equal(normalizeEndpoint("http://[::1]:20128/api/v1"), "http://[::1]:20128/api/v1");
  for (const bad of ["http://192.168.1.5:11434", "http://example.com/v1", "http://127.0.0.2/v1", "file:///etc/passwd", "ftp://127.0.0.1/",
    "http://user:pw@127.0.0.1/v1", "http://127.0.0.1/v1?x=1", "http://localhost.evil.com/v1", "not a url"]) {
    assert.throws(() => normalizeEndpoint(bad), Error, bad);
  }
});

test("defaults: off, no choice, no key", () => {
  const home = tmp();
  try {
    assert.deepEqual(readSettings(home), { local: { enabled: false, endpoint: "", model: "", images: false } });
    assert.deepEqual(publicSettings(home), { local: { enabled: false, endpoint: "", model: "", images: false, keySet: false } });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the key is saved apart, never in the public view, and can be removed", () => {
  const home = tmp();
  try {
    const key = ["fake", "local", "SECRET", "value"].join("-"); // built from parts so secret scanners see no literal
    const pub = saveSettings(home, { choice: "local", endpoint: "http://127.0.0.1:31415", model: "m1", enabled: true, key });
    assert.deepEqual(pub, { choice: "local", local: { enabled: true, endpoint: "http://127.0.0.1:31415/v1", model: "m1", images: false, keySet: true } });
    assert.ok(!JSON.stringify(pub).includes("SECRET"));
    assert.ok(!readFileSync(path.join(home, "assistant.json"), "utf8").includes("SECRET"));
    assert.equal(readKey(home), key);
    if (process.platform !== "win32") {
      assert.equal(statSync(path.join(home, "local-model.key")).mode & 0o777, 0o600);
      assert.equal(statSync(path.join(home, "assistant.json")).mode & 0o777, 0o600);
    }
    saveSettings(home, { model: "m2" });
    assert.equal(readKey(home), key, "a patch without key keeps it");
    saveSettings(home, { key: "" });
    assert.equal(readKey(home), undefined);
    assert.equal(publicSettings(home).local.keySet, false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("bad values are refused and nothing is written", () => {
  const home = tmp();
  try {
    assert.throws(() => saveSettings(home, { enabled: true }), /endpoint/);
    assert.throws(() => saveSettings(home, { endpoint: "http://10.0.0.1/v1" }), /127\.0\.0\.1/);
    assert.throws(() => saveSettings(home, { key: "a\nb" }), /control/);
    assert.throws(() => saveSettings(home, { model: "x".repeat(201) }), /200/);
    assert.equal(readKey(home), undefined);
    assert.deepEqual(readSettings(home).local.enabled, false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a hand-edited remote endpoint is dropped and the local model turned off", () => {
  const home = tmp();
  try {
    writeFileSync(path.join(home, "assistant.json"), JSON.stringify({ choice: "zzz", local: { enabled: true, endpoint: "http://evil.example/v1", model: "m" } }));
    assert.deepEqual(readSettings(home), { local: { enabled: false, endpoint: "", model: "m", images: false } });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
