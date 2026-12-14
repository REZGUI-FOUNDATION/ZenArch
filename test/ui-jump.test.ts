import assert from "node:assert/strict";
import { test } from "node:test";
import { filter, targets } from "../ui/src/lib/jump.ts";
import type { Row } from "../ui/src/lib/rows.ts";

const rows: Row[] = [
  { key: "s:abcd1234-x", name: "ZenArch", where: "opus", id: "abcd1234", kind: "working", paused: false, tool: "session" },
  { key: "a:p:c:cto", name: "CTO agent", where: "Paperclip", kind: "stuck", paused: false, tool: "agents:p" },
];
const list = targets([{ id: "command", label: "Command" }, { id: "quota", label: "Cost & quota" }], rows);

test("jump: tabs first, then sessions and agents, each with where it leads", () => {
  assert.deepEqual(list.map((x) => [x.label, x.href]), [["Command", "#command"], ["Cost & quota", "#quota"], ["ZenArch", "#sessions"], ["CTO agent", "#agents"]]);
  assert.equal(list[2]?.detail, "opus · abcd1234");
});

test("jump: every word must match, in any case, in the label or the detail", () => {
  assert.deepEqual(filter(list, "").length, 4);
  assert.deepEqual(filter(list, "paper cto").map((x) => x.label), ["CTO agent"]);
  assert.deepEqual(filter(list, "ABCD").map((x) => x.label), ["ZenArch"]);
  assert.deepEqual(filter(list, "nothing"), []);
  assert.equal(filter(list, "", 2).length, 2);
});
