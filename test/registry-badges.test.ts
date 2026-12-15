import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { atLeast, BADGE_INFO, badgeCounts, badgeOf, newestByName } from "../src/core/registry-badges.ts";
import type { RegistryEntry, RegistryIndex } from "../src/core/registry-index.ts";

const entry = (over: Partial<RegistryEntry>): RegistryEntry => ({
  name: "zenarch-plugin-a", version: "1.0.0", kind: "adapter-orchestrator", sector: "intelligence", summary: "A plugin.",
  homepage: "https://example.org", tarball: "https://example.org/a.tgz", sha256: "a".repeat(64), license: "MIT",
  permissions: { fs: [], net: [], exec: [], actions: [] }, sensitivity: "S1", badge: "community", author: "someone", added: "2026-12-15",
  ...over,
});
const index = (entries: RegistryEntry[]): RegistryIndex => ({ updated: "2026-12-15", entries, refused: [] });

describe("registry badges (P8-044)", () => {
  it("names who sets each badge, in the order of the path", () => {
    assert.deepEqual(Object.entries(BADGE_INFO).sort((a, b) => a[1].rank - b[1].rank).map(([b]) => b), ["community", "checked", "recommended", "official"]);
    assert.match(BADGE_INFO.recommended.means, /never from install counts/i);
  });

  it("an official badge needs MIT; otherwise the entry shows community with a note", () => {
    assert.deepEqual(badgeOf(entry({ badge: "official" })), { badge: "official" });
    assert.deepEqual(badgeOf(entry({ badge: "official", license: "Apache-2.0" })), { badge: "community", note: "an official badge needs the MIT license" });
    assert.equal(atLeast(entry({ badge: "recommended" }), "checked"), true);
    assert.equal(atLeast(entry({ badge: "community" }), "checked"), false);
  });

  it("a badge belongs to one version: the newest version shows its own", () => {
    const got = newestByName(index([
      entry({ version: "1.2.0", badge: "checked" }),
      entry({ version: "1.10.0", badge: "community" }),
      entry({ name: "zenarch-plugin-b", version: "0.1.0", badge: "official" }),
    ]));
    assert.deepEqual(got.map((e) => [e.name, e.version, e.badge]), [["zenarch-plugin-a", "1.10.0", "community"], ["zenarch-plugin-b", "0.1.0", "official"]]);
    assert.deepEqual(badgeCounts(index(got)), { community: 1, checked: 0, recommended: 0, official: 1 });
  });
});
