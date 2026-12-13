import assert from "node:assert/strict";
import { test } from "node:test";
import type { ActivityItem as ServerItem } from "../src/server/activity-route.ts";
import { parseActivity, toLines } from "../ui/src/lib/activity.ts";
import type { ActivityItem } from "../ui/src/lib/activity.ts";

// The UI and the server agree on the item shape (both directions).
const toUi = (x: ServerItem): ActivityItem => x;
const toServer = (x: ActivityItem): ServerItem => x;
void toUi; void toServer;

test("activity: known kinds become lines with their words; unknown kinds are left out", () => {
  const lines = toLines([
    { ts: "2026-12-13T18:42:00Z", kind: "ask", project: "lab", tool: "Bash" },
    { ts: "2026-12-13T18:41:00Z", kind: "file-change", session: "abcd1234", file: "styles.css" },
    { ts: "2026-12-13T18:40:00Z", kind: "something-new" },
  ]);
  assert.deepEqual(lines.map((l) => [l.who, l.word, l.hot]), [["lab", "act.ask", true], ["abcd1234", "act.file", false]]);
  assert.equal(lines[1]?.vars["file"], "styles.css");
});

test("activity: parse refuses what is not a feed and drops broken items", () => {
  assert.equal(parseActivity(null), undefined);
  assert.equal(parseActivity({ items: "x" }), undefined);
  assert.deepEqual(parseActivity({ items: [{ ts: "t", kind: "stop" }, { kind: 1 }, null] }), [{ ts: "t", kind: "stop" }]);
});
