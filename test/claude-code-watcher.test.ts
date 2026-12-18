import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, test } from "node:test";

import { CursorStore } from "../src/adapters/claude-code/cursor.ts";
import { type Entry, SessionWatcher } from "../src/adapters/claude-code/watcher.ts";

const root = mkdtempSync(path.join(tmpdir(), "zenarch-watcher-"));
after(() => rmSync(root, { recursive: true, force: true }));

let n = 0;
let home = "";
let projects = "";
let seen: Entry[] = [];
let errors: unknown[] = [];

beforeEach(() => {
  n += 1;
  home = path.join(root, `home${n}`);
  projects = path.join(root, `projects${n}`);
  mkdirSync(path.join(projects, "proj-a"), { recursive: true });
  seen = [];
  errors = [];
});

const transcript = (name: string, project = "proj-a") => path.join(projects, project, name);
const line = (type: string, at = "2026-12-13T10:00:00.000Z") => JSON.stringify({ type, timestamp: at, text: "secret" }) + "\n";

function make(extra: Partial<ConstructorParameters<typeof SessionWatcher>[0]> = {}): SessionWatcher {
  return new SessionWatcher({
    home,
    projectsDir: projects,
    forcePoll: true,
    pollMs: 3_600_000,
    onEntries: (e) => void seen.push(...e),
    onError: (e) => void errors.push(e),
    ...extra,
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean, ms = 5_000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return true;
    await sleep(25);
  }
  return check();
}

describe("session watcher", () => {
  test("exit test: history is not replayed, a new line is one entry with a pointer", () => {
    const file = transcript("s1.jsonl");
    writeFileSync(file, line("user") + line("assistant") + line("user"));
    const w = make();
    w.start();
    assert.equal(seen.length, 0);
    const size = statSync(file).size;
    const added = line("assistant", "2026-12-13T11:30:00Z");
    appendFileSync(file, added);
    w.scan();
    w.stop();
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0], {
      session: "s1",
      project: "proj-a",
      file,
      offset: size,
      bytes: Buffer.byteLength(added) - 1,
      kind: "assistant",
      at: "2026-12-13T11:30:00.000Z",
    });
    assert.deepEqual(errors, []);
  });

  test("restart does not replay; only new lines come", () => {
    const file = transcript("s1.jsonl");
    writeFileSync(file, line("user"));
    const a = make();
    a.start();
    a.stop();
    const b = make();
    b.start();
    assert.equal(seen.length, 0);
    appendFileSync(file, line("assistant"));
    b.scan();
    b.stop();
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.kind, "assistant");
  });

  test("lines written while stopped are emitted once", () => {
    const file = transcript("s1.jsonl");
    writeFileSync(file, line("user"));
    const a = make();
    a.start();
    a.stop();
    appendFileSync(file, line("assistant") + line("user"));
    const b = make();
    b.start();
    b.scan();
    b.stop();
    assert.equal(seen.length, 2);
    const c = make();
    c.start();
    c.scan();
    c.stop();
    assert.equal(seen.length, 2);
  });

  test("a session file created after start is read from the beginning", () => {
    const w = make();
    w.start();
    writeFileSync(transcript("new.jsonl", "proj-a"), line("user") + line("assistant"));
    w.scan();
    w.stop();
    assert.deepEqual(seen.map((e) => e.kind), ["user", "assistant"]);
    assert.equal(seen[0]?.offset, 0);
  });

  test("a file created while stopped is read from byte 0 on the next start", () => {
    const a = make();
    a.start();
    a.stop();
    const saved = new CursorStore(home).savedAt ?? Date.now();
    const file = transcript("later.jsonl");
    writeFileSync(file, line("user"));
    const future = new Date(saved + 60_000);
    utimesSync(file, future, future);
    const b = make();
    b.start();
    b.stop();
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.session, "later");
  });

  test("a file older than the last run, with no cursor, is baselined", () => {
    const a = make();
    a.start();
    a.stop();
    const file = transcript("old.jsonl");
    writeFileSync(file, line("user"));
    const past = new Date(Date.now() - 3_600_000);
    utimesSync(file, past, past);
    const b = make();
    b.start();
    b.stop();
    assert.equal(seen.length, 0);
  });

  test("orphaned copies, superseded copies, subagents and other files are ignored; bad lines are unparsed", () => {
    mkdirSync(path.join(projects, "proj-a", "s1", "subagents"), { recursive: true });
    const w = make();
    w.start();
    writeFileSync(transcript("s1.orphaned-123-abc.jsonl"), line("user"));
    writeFileSync(transcript("s1.jsonl.superseded-123"), line("user"));
    writeFileSync(transcript("notes.txt"), line("user"));
    writeFileSync(path.join(projects, "proj-a", "s1", "subagents", "x.jsonl"), line("user"));
    writeFileSync(path.join(projects, "top.jsonl"), line("user"));
    writeFileSync(transcript("s2.jsonl"), "not json\n[1,2]\n" + JSON.stringify({ type: "x".repeat(65), timestamp: "nope" }) + "\n");
    w.scan();
    w.stop();
    assert.equal(seen.length, 3);
    assert.ok(seen.every((e) => e.session === "s2"));
    assert.equal(seen[0]?.unparsed, true);
    assert.equal(seen[1]?.unparsed, true);
    assert.equal(seen[2]?.kind, undefined);
    assert.equal(seen[2]?.at, undefined);
    assert.equal(seen[2]?.unparsed, undefined);
  });

  test("the cursor of a deleted transcript leaves the store", () => {
    const file = transcript("gone.jsonl");
    writeFileSync(file, line("user"));
    const w = make();
    w.start();
    assert.ok(new CursorStore(home).files().includes(file));
    unlinkSync(file);
    w.scan();
    w.stop();
    assert.deepEqual(new CursorStore(home).files(), []);
  });

  test("a throwing onEntries goes to onError and the lines are not repeated", () => {
    const file = transcript("s1.jsonl");
    writeFileSync(file, line("user"));
    let calls = 0;
    const w = make({
      onEntries: () => {
        calls += 1;
        throw new Error("boom");
      },
    });
    w.start();
    appendFileSync(file, line("assistant"));
    w.scan();
    assert.equal(calls, 1);
    assert.equal(errors.length, 1);
    w.scan();
    w.stop();
    assert.equal(calls, 1);
  });

  test("a missing projects folder means polling, without a throw", () => {
    const w = make({ projectsDir: path.join(root, "does-not-exist"), forcePoll: false });
    w.start();
    assert.equal(w.mode, "poll");
    assert.equal(w.fallbackReason, "projects folder missing");
    w.scan();
    w.stop();
    w.stop();
  });

  test("forced polling reports its reason; start and stop are idempotent", () => {
    const w = make();
    w.start();
    w.start();
    assert.equal(w.mode, "poll");
    assert.equal(w.fallbackReason, "forced");
    w.stop();
    w.stop();
  });

  test("real file watching (or its polling fallback) delivers a new line", async () => {
    const file = transcript("live.jsonl");
    writeFileSync(file, line("user"));
    const w = make({ forcePoll: false, debounceMs: 20, pollMs: 100 });
    w.start();
    try {
      assert.ok(w.mode === "watch" || w.mode === "poll");
      await sleep(100);
      appendFileSync(file, line("assistant"));
      assert.ok(await until(() => seen.length >= 1), "no entry arrived within 5 s");
      assert.equal(seen.length, 1);
      assert.equal(seen[0]?.kind, "assistant");
    } finally {
      w.stop();
    }
  });

  test("a transcript of the same size is not read again (a busy PC keeps 1700+ of them)", () => {
    const file = transcript("same.jsonl");
    writeFileSync(file, line("user"));
    const w = make();
    w.start();
    try {
      // Same length, other bytes: the size did not move, so the scan skips the file.
      writeFileSync(file, line("xser"));
      w.scan();
      assert.equal(seen.length, 0);
      appendFileSync(file, line("assistant"));
      w.scan();
      assert.equal(seen.length, 1);
      assert.equal(seen[0]?.kind, "assistant");
    } finally {
      w.stop();
    }
  });

  test("with file watching, a change in one transcript reads that one", async () => {
    const a = transcript("a.jsonl");
    const b = transcript("b.jsonl", "proj-b");
    mkdirSync(path.dirname(b), { recursive: true });
    writeFileSync(a, line("user"));
    writeFileSync(b, line("user"));
    const w = make({ forcePoll: false, debounceMs: 20, pollMs: 3_600_000 });
    w.start();
    try {
      await sleep(100);
      appendFileSync(a, line("assistant"));
      assert.ok(await until(() => seen.length >= 1), "no entry arrived within 5 s");
      assert.deepEqual(seen.map((e) => [e.project, e.kind]), [["proj-a", "assistant"]]);
    } finally {
      w.stop();
    }
  });
});
