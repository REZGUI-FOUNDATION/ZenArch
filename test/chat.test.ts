import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { appendInbox, appendOutbox, isLive, listLiveChats, MAX_TEXT, readInboxFrom, readLink, readMessages, removeLink, writeLink } from "../src/core/chat.ts";

const tmp = () => mkdtempSync(path.join(tmpdir(), "zen-chat-"));
const link = (sessionId: string, pid = process.pid) => ({ sessionId, pid, cwd: "/w", startedAt: new Date().toISOString() });

test("a link is live while its process runs and not after removal", () => {
  const home = tmp();
  try {
    assert.equal(isLive(home, "s1"), false);
    writeLink(home, link("s1"));
    assert.equal(readLink(home, "s1")?.pid, process.pid);
    assert.equal(isLive(home, "s1"), true);
    writeLink(home, link("dead", 2 ** 22 + 12345));
    assert.deepEqual(listLiveChats(home), ["s1"]);
    removeLink(home, "s1");
    assert.equal(isLive(home, "s1"), false);
    assert.deepEqual(listLiveChats(home), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("bad session ids are refused", () => {
  const home = tmp();
  try {
    for (const id of ["", "..", "a/b", "a\\b", "x".repeat(129), "a b", "../x"]) {
      assert.throws(() => appendInbox(home, id, "hi"), /invalid session id/, id);
      assert.equal(isLive(home, id), false);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("text must be 1 to 4000 characters", () => {
  const home = tmp();
  try {
    assert.throws(() => appendInbox(home, "s", ""), /empty/);
    assert.throws(() => appendInbox(home, "s", "  "), /empty/);
    assert.throws(() => appendOutbox(home, "s", undefined, "x".repeat(MAX_TEXT + 1)), /over/);
    assert.equal(appendInbox(home, "s", "x".repeat(MAX_TEXT)).text.length, MAX_TEXT);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("messages merge in time order, tolerate a torn line, and honour the limit", () => {
  const home = tmp();
  try {
    const a = appendInbox(home, "s", "question");
    const b = appendOutbox(home, "s", a.id, "answer");
    assert.equal(b.replyTo, a.id);
    appendFileSync(path.join(home, "chat", "s", "outbox.jsonl"), '{"id":"torn');
    const all = readMessages(home, "s");
    assert.deepEqual(all.map((m) => [m.dir, m.text]), [["in", "question"], ["out", "answer"]]);
    assert.deepEqual(readMessages(home, "s", 1).map((m) => m.text), ["answer"]);
    assert.deepEqual(readMessages(home, "none"), []);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("readInboxFrom returns only complete lines after the offset", () => {
  const home = tmp();
  try {
    assert.deepEqual(readInboxFrom(home, "s", 0), { messages: [], nextOffset: 0 });
    const a = appendInbox(home, "s", "one");
    const first = readInboxFrom(home, "s", 0);
    assert.deepEqual(first.messages, [a]);
    appendFileSync(path.join(home, "chat", "s", "inbox.jsonl"), '{"id":"x"');
    assert.deepEqual(readInboxFrom(home, "s", first.nextOffset), { messages: [], nextOffset: first.nextOffset });
    writeFileSync(path.join(home, "chat", "s", "inbox.jsonl"), `${JSON.stringify(a)}\n`);
    const b = appendInbox(home, "s", "two");
    const next = readInboxFrom(home, "s", first.nextOffset);
    assert.deepEqual(next.messages, [b]);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("writeLink replaces link.json in one step and leaves no temporary file (#356)", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-chat-link-"));
  try {
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/a", startedAt: "2026-12-15T10:00:00Z" });
    writeLink(home, { sessionId: "s1", pid: process.pid, cwd: "/b", startedAt: "2026-12-15T10:00:00Z" });
    assert.deepEqual(readdirSync(path.join(home, "chat", "s1")).filter((f) => f.startsWith("link")), ["link.json"]);
    assert.equal(readLink(home, "s1")?.pid, process.pid);
    assert.equal(isLive(home, "s1"), true);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
