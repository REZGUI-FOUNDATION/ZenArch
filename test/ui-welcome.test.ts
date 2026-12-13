import assert from "node:assert/strict";
import { test } from "node:test";
import { SHORTCUTS, isFirstRun, isHelpKey, isTypingTarget } from "../ui/src/lib/welcome.ts";

test("welcome: first run only while there is no session and no company", () => {
  assert.equal(isFirstRun({ sessions: [], agents: [] }), true);
  assert.equal(isFirstRun({ sessions: [{}] as never, agents: [] }), false);
  assert.equal(isFirstRun({ sessions: [], agents: [{}] as never }), false);
});

test("shortcuts: typing targets are skipped", () => {
  assert.equal(isTypingTarget({ tagName: "INPUT" }), true);
  assert.equal(isTypingTarget({ tagName: "textarea" }), true);
  assert.equal(isTypingTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(isTypingTarget({ tagName: "BUTTON" }), false);
  assert.equal(isTypingTarget(null), false);
});

test("shortcuts: ? opens help, Ctrl+? does not; the list is not empty", () => {
  assert.equal(isHelpKey({ key: "?", ctrlKey: false, metaKey: false, altKey: false }), true);
  assert.equal(isHelpKey({ key: "?", ctrlKey: true, metaKey: false, altKey: false }), false);
  assert.equal(isHelpKey({ key: "k", ctrlKey: false, metaKey: false, altKey: false }), false);
  assert.ok(SHORTCUTS.length > 0);
});
