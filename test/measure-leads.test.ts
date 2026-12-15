import assert from "node:assert/strict";
import { test } from "node:test";
import { classify, parsePs, parseWinCsv } from "../scripts/measure-leads.mjs";

test("ps rows: the ZenArch server and the interactive sessions are told apart", () => {
  const rows = parsePs([
    "  101  51200  2.5 node /home/u/zenarch/src/cli/zenarch.ts serve",
    "  102 409600 12.0 claude",
    "  103 307200  3.0 /usr/local/bin/claude --resume",
    "  104   2048  0.0 node scripts/measure-leads.mjs --seconds 5",
    "  105  10240  0.0 vim claude-notes.md",
    "garbage line",
  ].join("\n"));
  assert.equal(rows.length, 5);
  const { zenarch, sessions } = classify(rows);
  assert.deepEqual(zenarch.map((r) => r.pid), [101]);
  assert.deepEqual(sessions.map((r) => r.pid), [102, 103], "a file named claude-notes is not a session");
  assert.equal(rows[0]!.rssMB, 50);
});

test("Windows rows from Get-Process CSV", () => {
  const rows = parseWinCsv(['"Id","WorkingSet64","CPU","Path"', '"7","104857600","3.5","C:\\Users\\u\\AppData\\claude.exe"', '"8","","","System"'].join("\r\n"));
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.rssMB, 100);
  assert.deepEqual(classify(rows).sessions.map((r) => r.pid), [7]);
});

test("a session name with regular expression signs is taken literally", () => {
  const rows = parsePs(["  201  1024  0.0 /opt/bin/c++ --x", "  202  1024  0.0 /opt/bin/cxx", "  203  1024  0.0 node app.js"].join("\n"));
  assert.deepEqual(classify(rows, "c++").sessions.map((r) => r.pid), [201]);
  assert.deepEqual(classify(rows, "(.*").sessions, [], "no throw, no match");
});
