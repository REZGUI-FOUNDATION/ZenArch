import assert from "node:assert/strict";
import { test } from "node:test";
import { loadCatalog, validateCatalog } from "../src/adapters/catalog.ts";
import { MANIFEST as claude } from "../src/adapters/claude-code/plugin.ts";
import { MANIFEST as paperclip } from "../src/adapters/paperclip/plugin.ts";
import { catalogRoute } from "../src/server/catalog-route.ts";
import { startServer } from "../src/server/http.ts";

test("the shipped catalog is valid and its built adapters match the real manifests", () => {
  const list = loadCatalog();
  assert.ok(list.length <= 8);
  const built = list.filter((e) => e.status === "adapter").map((e) => e.id).sort();
  assert.deepEqual(built, [claude.name, paperclip.name].sort());
  assert.equal(list.find((e) => e.id === "claude-code")?.source, "session");
  assert.equal(list.find((e) => e.id === "paperclip")?.source, "agents:paperclip");
  for (const e of list.filter((x) => x.status === "planned")) assert.equal(e.source, e.id);
});

test("validateCatalog refuses bad data", () => {
  const ok = { id: "a", name: "A", role: "r", source: "a", status: "planned", phase: 5, url: "https://a.example" };
  assert.equal(validateCatalog([ok]).length, 1);
  assert.throws(() => validateCatalog({}), /not a list/);
  assert.throws(() => validateCatalog([{ ...ok, status: "x" }]), /status/);
  assert.throws(() => validateCatalog([{ ...ok, phase: 0 }]), /phase/);
  assert.throws(() => validateCatalog([{ ...ok, url: "http://a.example" }]), /https/);
  assert.throws(() => validateCatalog([{ ...ok, name: "" }]), /name/);
  assert.throws(() => validateCatalog([ok, ok]), /duplicate/);
});

test("/api/catalog needs the token and returns the catalog", async () => {
  const s = await startServer({ home: process.cwd(), port: 0, token: "tok", routes: [catalogRoute()] });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    assert.equal((await fetch(`${base}/api/catalog`)).status, 401);
    const ok = await fetch(`${base}/api/catalog`, { headers: { "x-zenarch-token": "tok" } });
    assert.equal(ok.status, 200);
    const got = (await ok.json()) as { id: string; level?: string }[];
    assert.deepEqual(got.map(({ level: _level, ...rest }) => rest), loadCatalog());
    assert.equal(got.find((e) => e.id === "claude-code")?.level, "compatible", "an adapter that ships carries its level (P6-154)");
    assert.equal(got.find((e) => e.id === "codex-cli")?.level, undefined, "a planned tool has none");
  } finally {
    await s.close();
  }
});
