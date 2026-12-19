import assert from "node:assert/strict";
import { test } from "node:test";
import { notConnected, parseCatalog } from "../ui/src/lib/catalog.ts";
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

test("map: the faint labels exist in English", () => {
  assert.equal(translate("en", "map.ghostPlanned", { n: 5 }), "coming, with the install helper");
  assert.doesNotMatch(translate("ar", "map.ghostPlanned", { n: 5 }), /5|المرحلة/, "no phase number in the user view (P6-163)");
});
