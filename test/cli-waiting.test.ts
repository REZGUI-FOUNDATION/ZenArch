// The moving line in the terminal (P6-146): where it may draw, what a frame looks like, and that the cursor always comes back.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { glyphs } from "../src/cli/banner.ts";
import { CLEAR, HIDE, LATE_MS, LINE_MS, SHOW, SHOW_MS, canRedraw, frame, waiter, wordsAt } from "../src/cli/waiting.ts";

const g = glyphs("linux", {});
const bare = (s: string): string => s.replace(/\x1b\[[\d;?]*[a-zA-Z]/g, "").replace(/\r/g, "");
const tty = { isTTY: true, depth: 24 as const, env: {} };

test("it draws only on a real terminal with colour", () => {
  assert.equal(canRedraw(tty), true);
  assert.equal(canRedraw({ ...tty, isTTY: false }), false, "piped");
  assert.equal(canRedraw({ ...tty, depth: 1 }), false, "no colour");
  assert.equal(canRedraw({ ...tty, env: { NO_COLOR: "1" } }), false);
  assert.equal(canRedraw({ ...tty, env: { CI: "true" } }), false);
  assert.equal(canRedraw({ ...tty, env: { TERM: "dumb" } }), false);
  assert.equal(canRedraw({ ...tty, noWait: true }), false, "--no-wait");
  assert.equal(canRedraw({ ...tty, env: { CI: "0", NO_COLOR: "" } }), true);
});

test("a frame is one line: the arc with the light at one cell, three dots, the words", () => {
  for (let step = 0; step < 14; step++) {
    const f = frame(step, "Starting ZenArch", 24, g);
    assert.equal(f.includes("\n"), false);
    assert.equal(bare(f), "  ▄▀▀▀▄  ● ● ●  Starting ZenArch");
  }
  assert.notEqual(frame(0, "x", 24, g), frame(1, "x", 24, g), "the light moves");
  assert.equal(frame(0, "x", 24, g, false), frame(1, "x", 24, g, false), "stopped: it does not move");
  assert.equal(frame(2, "x", 1, g), bare(frame(2, "x", 1, g)), "no colour codes at depth 1");
});

test("the words: the label, then what it waits for after 10 s, then no answer after a minute", () => {
  assert.equal(wordsAt(0, "A", "B"), "A");
  assert.equal(wordsAt(LINE_MS, "A", "B"), "B");
  assert.equal(wordsAt(LINE_MS, "A", undefined), "A");
  assert.match(wordsAt(LATE_MS, "A", "B"), /no answer/);
});

function rig(over: Partial<typeof tty> = {}) {
  const out: string[] = [];
  const proc = Object.assign(new EventEmitter(), { exit: (c?: number) => void out.push(`exit:${c}`) });
  let t = 0;
  const w = waiter({ ...tty, ...over, sink: { write: (s: string) => void out.push(s) }, glyphs: g, now: () => t, proc: proc as never });
  return { out, proc, w, tick: (ms: number) => { t += ms; } };
}

test("a quick step draws nothing; a slow one hides the cursor, draws, and restores it", async () => {
  const quick = rig();
  quick.w.start("Quick")();
  await new Promise((r) => setTimeout(r, SHOW_MS + 50));
  assert.deepEqual(quick.out, [], "ended before 300 ms: nothing was written");

  const slow = rig();
  const end = slow.w.start("Slow", undefined, { still: true });
  assert.ok(slow.out[0]?.startsWith(HIDE + CLEAR));
  end();
  assert.equal(slow.out.at(-1), CLEAR + SHOW);
  assert.equal(slow.proc.listenerCount("SIGINT"), 0, "its hooks are removed");
  assert.equal(slow.proc.listenerCount("exit"), 0);
});

test("the cursor comes back on error, on exit and on Ctrl+C", async () => {
  const bad = rig();
  await assert.rejects(bad.w.during("Boom", () => { throw new Error("no"); }, undefined, { still: true }), /no/);
  assert.equal(bad.out.at(-1), CLEAR + SHOW);

  const exit = rig();
  exit.w.start("Work", undefined, { still: true });
  exit.proc.emit("exit");
  assert.equal(exit.out.at(-1), CLEAR + SHOW);

  const ctrlC = rig();
  ctrlC.w.start("Work", undefined, { still: true });
  ctrlC.proc.emit("SIGINT");
  assert.deepEqual(ctrlC.out.slice(-2), [CLEAR + SHOW, "exit:130"]);
});

test("with no terminal it writes nothing and still runs the job", async () => {
  for (const over of [{ isTTY: false }, { env: { NO_COLOR: "1" } }, { noWait: true }]) {
    const r = rig(over as never);
    assert.equal(r.w.redraws, false);
    assert.equal(await r.w.during("Job", () => 7, "more", { still: true }), 7);
    assert.deepEqual(r.out, []);
  }
});
