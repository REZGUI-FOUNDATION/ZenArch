// P1-077: the direct-contact signal. The fold keeps the latest contact per agent inside the window; the UI turns
// it into the `direct` map of the network map, and directLinks draws it for one minute.
import assert from "node:assert/strict";
import { test } from "node:test";
import { directContacts } from "../src/core/contact.ts";
import type { JournalRecord } from "../src/core/journal.ts";
import { demoStep } from "../src/demo/scenario.ts";
import { directFrom } from "../ui/src/lib/direct.ts";
import { isLive } from "../ui/src/lib/contact.ts";

const T0 = Date.parse("2026-12-15T10:00:00.000Z");
const at = (s: number) => new Date(T0 + s * 1000);
const rec = (target: string, s: number, source = "zenarch", via: string = "chat"): JournalRecord => ({ v: 1, id: `${target}-${s}`, ts: at(s).toISOString(), type: "contact.direct", source, data: { target, via } });

test("fold: the latest contact of each agent inside the window, sorted by target", () => {
  const got = directContacts([rec("s:b", 5), rec("s:a", 1), rec("s:a", 9), rec("s:a", 99)], at(0), at(60));
  assert.deepEqual(got, [{ target: "s:a", via: "chat", at: at(9).toISOString() }, { target: "s:b", via: "chat", at: at(5).toISOString() }]);
});

test("fold: other sources, other ways and bad targets are ignored", () => {
  assert.deepEqual(directContacts([rec("s:a", 1, "claude-code"), rec("s:a", 1, "zenarch", "mail"), rec("x:../a", 1), rec("s:", 1)], at(0), at(60)), []);
});

test("ui: directFrom gives row key to time; the link is live for one minute only", () => {
  const direct = directFrom({ contacts: [{ target: "s:a", via: "chat", at: at(0).toISOString() }, { target: "s:b", via: "chat", at: "bad" }] });
  assert.deepEqual([...direct], [["s:a", T0]]);
  assert.equal(isLive(direct.get("s:a"), T0 + 30_000), true);
  assert.equal(isLive(direct.get("s:a"), T0 + 61_000), false);
  assert.equal(directFrom({}).size, 0, "an older server sends no list");
});

test("demo: one scripted contact with demo-s1 every other turn of the cycle", () => {
  const steps = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => demoStep(from + i, at(0))).flat().filter((r) => r.type === "contact.direct");
  assert.deepEqual(steps(0, 20).map((r) => r.data), [{ target: "s:demo-s1", via: "chat" }]);
  assert.equal(steps(20, 40).length, 0);
});
