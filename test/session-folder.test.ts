import assert from "node:assert/strict";
import { test } from "node:test";

import { folderName, isStartFolder, nextStartFolder } from "../src/core/session-folder.ts";

test("the transcript folder confirms the start folder; anything else is only a first guess", () => {
  assert.equal(isStartFolder("D:\\REZGUI_FOUNDATION", "C:\\Users\\u\\.claude\\projects\\D--REZGUI-FOUNDATION\\x.jsonl"), true);
  assert.equal(isStartFolder("/home/u/site", "/home/u/.claude/projects/-home-u-site/x.jsonl"), true);
  assert.equal(isStartFolder("/home/u/site/docs", "/home/u/.claude/projects/-home-u-site/x.jsonl"), false);
  assert.equal(isStartFolder("/home/u/site", undefined), false);
  assert.equal(folderName("C:\\a\\b\\"), "b");
  assert.equal(folderName(42), undefined);
  const first = nextStartFolder(undefined, "/w/a", undefined);
  assert.deepEqual(first, { cwd: "/w/a", sure: false });
  assert.equal(nextStartFolder(first, "/w/b", undefined), first, "a cd keeps the first folder");
  const sure = nextStartFolder(first, "/w/s", "/p/-w-s/x.jsonl");
  assert.deepEqual(sure, { cwd: "/w/s", sure: true });
  assert.equal(nextStartFolder(sure, "/w/t", "/p/-w-t/x.jsonl"), sure, "once confirmed it never moves");
  assert.equal(nextStartFolder(undefined, "", undefined), undefined);
});
