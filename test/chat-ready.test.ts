import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendInbox, appendOutbox, readMessages, writeLink } from "../src/core/chat.ts";
import { ANSWER_PREFIX, BUSY_MS, CHECK_EVERY_MS, CHECK_WAIT_MS, chatState, chatStates, probeTick, readProbe, readySession, sendProbe, sessionState } from "../src/core/chat-ready.ts";

const ID = "sess-1";
function home() {
  const h = mkdtempSync(path.join(os.tmpdir(), "zen-ready-"));
  writeLink(h, { sessionId: ID, pid: process.pid, cwd: "/w", startedAt: "2026-12-18T10:00:00.000Z" });
  return h;
}

test("a link alone is not ready: the check is sent, hidden, and waits (C)", () => {
  const h = home();
  try {
    assert.equal(sessionState(h, ID, 0), "starting");
    assert.deepEqual(probeTick(h, 1000), [ID]);
    assert.equal(sessionState(h, ID, 2000), "checking");
    assert.equal(readMessages(h, ID).length, 0);
    assert.equal(readMessages(h, ID, 200, true).length, 1);
    assert.equal(readySession(h, 2000), undefined);
    assert.equal(sessionState(h, ID, 1000 + CHECK_WAIT_MS + 1), "no-answer");
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("the answer in the outbox makes it ready and stays hidden; no more checks (C)", () => {
  const h = home();
  try {
    const token = sendProbe(h, ID, 1000) as string;
    appendOutbox(h, ID, undefined, `${ANSWER_PREFIX}${token}`);
    assert.equal(sessionState(h, ID, 5000), "ready");
    assert.equal(readySession(h, 5000), ID);
    assert.equal(readMessages(h, ID).length, 0);
    assert.deepEqual(probeTick(h, 5000 + CHECK_EVERY_MS * 5), []);
    assert.deepEqual(chatStates(h, 5000), { [ID]: "ready" });
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("while nothing answers, a new check goes every 30 s, at most ten; a forced check starts a new window (G)", () => {
  const h = home();
  try {
    let t = 0;
    for (let i = 0; i < 12; i++) {
      probeTick(h, t);
      t += CHECK_EVERY_MS + 1;
    }
    assert.equal(readProbe(h, ID)?.sent.length, 10);
    assert.ok(sendProbe(h, ID, t, true) !== undefined);
    assert.equal(readProbe(h, ID)?.sent.length, 1);
    assert.equal(sessionState(h, ID, t + 1), "checking");
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("a new link (a new run of the session) needs its own answer", () => {
  const h = home();
  try {
    const token = sendProbe(h, ID, 1000) as string;
    appendOutbox(h, ID, undefined, `${ANSWER_PREFIX}${token}`);
    writeLink(h, { sessionId: ID, pid: process.pid, cwd: "/w", startedAt: "2026-12-18T11:00:00.000Z" });
    assert.equal(sessionState(h, ID, 9000), "starting");
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("ready, then a message of the board waits for BUSY_MS: busy, which still can answer (G)", () => {
  const h = home();
  try {
    const token = sendProbe(h, ID, 1000) as string;
    appendOutbox(h, ID, undefined, `${ANSWER_PREFIX}${token}`);
    const m = appendInbox(h, ID, "hello");
    const at = Date.parse(m.at);
    assert.equal(sessionState(h, ID, at + 1000), "ready");
    assert.equal(sessionState(h, ID, at + BUSY_MS), "busy");
    appendOutbox(h, ID, undefined, "hi");
    assert.equal(sessionState(h, ID, at + BUSY_MS * 2), "ready");
  } finally {
    rmSync(h, { recursive: true, force: true });
  }
});

test("chatState is pure: off with no link", () => {
  assert.equal(chatState({ live: false, answered: [], now: 0 }), "off");
});
