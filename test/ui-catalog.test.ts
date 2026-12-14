import assert from "node:assert/strict";
import { test } from "node:test";
import { notConnected, parseCatalog } from "../ui/src/lib/catalog.ts";
import { layout } from "../ui/src/lib/map.ts";
import type { Row } from "../ui/src/lib/rows.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import { loadCatalog } from "../src/adapters/catalog.ts";

const row = (tool: string): Row => ({ key: `s:${tool}`, name: tool, kind: "idle", paused: false, tool });

test("catalog: the server catalog parses; bad shapes and non-https links are refused", () => {
  const real = loadCatalog();
  assert.deepEqual(parseCatalog(JSON.parse(JSON.stringify(real))), real);
  assert.equal(parseCatalog({}), undefined);
  assert.equal(parseCatalog([{ ...real[0], url: "javascript:alert(1)" }]), undefined);
  assert.equal(parseCatalog([{ ...real[0], status: "x" }]), undefined);
});

test("catalog: only tools with no connected rows are faint, matched by source", () => {
  const real = loadCatalog();
  assert.deepEqual(notConnected(real, []).map((e) => e.id), real.map((e) => e.id));
  const left = notConnected(real, [row("session")]).map((e) => e.id);
  assert.ok(!left.includes("claude-code") && left.includes("paperclip"));
  assert.ok(!notConnected(real, [row("agents:paperclip")]).some((e) => e.id === "paperclip"));
});

test("map: faint nodes are placed past the hubs, inside the box, and never create a hub or node", () => {
  const rows = [row("session"), row("agents:paperclip")];
  const base = layout(rows);
  const m = layout(rows, 30, ["gemini-cli", "opencode", "codex-cli"]);
  assert.equal(m.ghosts.length, 3);
  assert.deepEqual(m.hubs, base.hubs);
  assert.deepEqual(m.nodes, base.nodes);
  const spots = [...m.hubs, ...m.nodes, ...m.ghosts].map((p) => `${p.x},${p.y}`);
  assert.equal(new Set(spots).size, spots.length);
  for (const g of m.ghosts) assert.ok(g.x > m.box.x && g.x < m.box.x + m.box.w && g.y > m.box.y && g.y < m.box.y + m.box.h);
  assert.deepEqual(layout(rows, 30, ["opencode", "gemini-cli", "codex-cli"]), m, "order of the input does not matter");
  assert.deepEqual(layout([], 30, []).ghosts, []);
});

test("map: the faint labels exist in English", () => {
  assert.equal(translate("en", "map.ghostPlanned", { n: 5 }), "install wizard, after 0.1 · phase 5");
});
