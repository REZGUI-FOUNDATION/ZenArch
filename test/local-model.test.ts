import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { normalizeEndpoint, publicSettings, readKey, readSettings, removeGateway, saveGateway, saveSettings, useGateway } from "../src/core/local-model.ts";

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
    assert.deepEqual(readSettings(home), { local: { enabled: false, endpoint: "", model: "", images: false }, gateways: [] });
    assert.deepEqual(publicSettings(home), { local: { enabled: false, endpoint: "", model: "", images: false, keySet: false }, gateways: [] });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("the key is saved apart, never in the public view, and can be removed", () => {
  const home = tmp();
  try {
    const key = ["fake", "local", "SECRET", "value"].join("-"); // built from parts so secret scanners see no literal
    const pub = saveSettings(home, { choice: "local", endpoint: "http://127.0.0.1:31415", model: "m1", enabled: true, key });
    assert.deepEqual(pub, { choice: "local", local: { enabled: true, endpoint: "http://127.0.0.1:31415/v1", model: "m1", images: false, keySet: true }, gateways: [{ id: "default", name: "127.0.0.1:31415", endpoint: "http://127.0.0.1:31415/v1", images: false, keySet: true }], active: "default" });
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
    assert.deepEqual(readSettings(home), { local: { enabled: false, endpoint: "", model: "m", images: false }, gateways: [] });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

// P1-099: several saved gateways, each with its own key file.
test("an old single-gateway file is read as the gateway \"default\" with its key", () => {
  const home = tmp();
  try {
    writeFileSync(path.join(home, "assistant.json"), JSON.stringify({ choice: "local", local: { enabled: true, endpoint: "http://127.0.0.1:11434", model: "m", images: true } }));
    writeFileSync(path.join(home, "local-model.key"), "k0");
    const s = readSettings(home);
    assert.deepEqual(s.gateways, [{ id: "default", name: "127.0.0.1:11434", endpoint: "http://127.0.0.1:11434/v1", images: true }]);
    assert.equal(s.active, "default");
    assert.deepEqual(s.local, { enabled: true, endpoint: "http://127.0.0.1:11434/v1", model: "m", images: true });
    assert.equal(readKey(home), "k0");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("gateways are added, picked and removed, each key kept apart", () => {
  const home = tmp();
  try {
    saveSettings(home, { endpoint: "http://127.0.0.1:1111", model: "a1", enabled: true, key: "k1" });
    const second = saveGateway(home, { name: " Second ", endpoint: "http://localhost:2222", images: true, key: "k2" });
    assert.match(second, /^g-[0-9a-f]{8}$/);
    assert.equal(readSettings(home).active, "default", "adding does not switch");
    useGateway(home, second, "b1");
    assert.deepEqual(readSettings(home).local, { enabled: true, endpoint: "http://localhost:2222/v1", model: "b1", images: true });
    assert.equal(readKey(home), "k2");
    assert.equal(readKey(home, "default"), "k1");
    assert.equal(publicSettings(home).local.keySet, true);
    assert.ok(!readFileSync(path.join(home, "assistant.json"), "utf8").includes("k2"));
    if (process.platform !== "win32") assert.equal(statSync(path.join(home, `local-model.${second}.key`)).mode & 0o777, 0o600);
    assert.equal(saveGateway(home, { id: second, name: "", endpoint: "http://[::1]:3333" }), second);
    assert.equal(readSettings(home).gateways[1]?.name, "[::1]:3333", "an empty name takes the host");
    useGateway(home, second, "b1");
    saveSettings(home, { endpoint: "", enabled: false });
    assert.equal(readKey(home, second), undefined, "an empty endpoint forgets the active gateway and its key");
    assert.equal(readSettings(home).active, "default");
    const third = saveGateway(home, { name: "Third", endpoint: "http://127.0.0.1:4444", key: "k3" });
    removeGateway(home, third);
    assert.equal(readKey(home, third), undefined, "its key file is gone");
    assert.equal(readSettings(home).active, "default", "the first left becomes active");
    assert.equal(readKey(home), "k1");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("gateway values are checked and hand-edited bad gateways are dropped", () => {
  const home = tmp();
  try {
    assert.throws(() => saveGateway(home, { name: "x", endpoint: "http://10.0.0.1/v1" }), /127\.0\.0\.1/);
    assert.throws(() => saveGateway(home, { name: "a\nb", endpoint: "http://127.0.0.1:1" }), /control/);
    assert.throws(() => saveGateway(home, { id: "nope", name: "x", endpoint: "http://127.0.0.1:1" }), /no saved gateway/);
    assert.throws(() => useGateway(home, "nope", "m"), /no saved gateway/);
    assert.throws(() => removeGateway(home, "../x"), /no saved gateway/);
    for (let i = 0; i < 10; i++) saveGateway(home, { name: `g${i}`, endpoint: `http://127.0.0.1:${1000 + i}` });
    assert.throws(() => saveGateway(home, { name: "g10", endpoint: "http://127.0.0.1:2000" }), /at most 10/);
    const ok = { id: "ok", name: "ok", endpoint: "http://127.0.0.1:9/v1" };
    writeFileSync(path.join(home, "assistant.json"), JSON.stringify({ local: { enabled: true, model: "m" }, active: "gone",
      gateways: [{ ...ok, id: "../x" }, { ...ok, endpoint: "http://evil.example/v1" }, ok, { ...ok, name: "dup" }] }));
    const s = readSettings(home);
    assert.deepEqual(s.gateways, [{ ...ok, images: false }]);
    assert.equal(s.active, "ok", "an unknown active id falls back to the first gateway");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
