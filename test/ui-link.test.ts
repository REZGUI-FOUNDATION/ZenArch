// The connection states (P6-092): the pure machine, the pace of the tries, the cause, and the driver that opens the
// stream again, with a fake server and fake timers.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { linkAr, linkEn } from "../ui/src/lib/i18n-link.ts";
import { causeOf, down, HUMAN_MS, nextLink, START, tryNumber, waitMs } from "../ui/src/lib/link.ts";
import type { Link, LinkEvent } from "../ui/src/lib/link.ts";
import { reconnect, SILENT_MS } from "../ui/src/lib/reconnect.ts";
import type { Answer, Hooks, Source } from "../ui/src/lib/reconnect.ts";

const run = (...events: LinkEvent[]): Link => events.reduce(nextLink, START);
const open: LinkEvent = { type: "open", cause: "unknown" };
const fail = (at: number): LinkEvent => ({ type: "failed", at, failure: "silent" });

test("live, lost with its tries counted, repairing, then the human", () => {
  assert.equal(run(open).phase, "live");
  const lost = run(open, { type: "lost", at: 1000 });
  assert.deepEqual([lost.phase, tryNumber(lost)], ["lost", 1]);
  const second = [fail(2000), fail(4000)].reduce(nextLink, lost);
  assert.deepEqual([second.phase, tryNumber(second)], ["lost", 3]);
  const third = nextLink(second, fail(8000));
  assert.equal(third.phase, "repairing");
  assert.equal(nextLink(third, fail(1000 + HUMAN_MS - 1)).phase, "repairing");
  const needs = nextLink(third, fail(1000 + HUMAN_MS));
  assert.deepEqual([needs.phase, needs.why], ["needs", "silent"]);
  assert.equal(nextLink(needs, open).phase, "repaired", "it comes back by itself from any of them");
});

test("waits of 1, 2 and 4 s, then 5 s, each up to a third longer", () => {
  const lost = run(open, { type: "lost", at: 0 });
  const steps = [lost, nextLink(lost, fail(1)), nextLink(nextLink(lost, fail(1)), fail(2))];
  assert.deepEqual(steps.map((s) => waitMs(s, 0)), [1000, 2000, 4000]);
  assert.deepEqual(steps.map((s) => waitMs(s, 1)), [1333, 2667, 5333]);
  assert.equal(waitMs(nextLink(steps[2]!, fail(3)), 0), 5000);
  assert.equal(waitMs(lost, 0, true), 10_000, "a server that says wait gets more time");
});

test("repaired shows the cause, then goes back to live; a first connection is not a repair", () => {
  const back = run(open, { type: "lost", at: 0 }, { type: "open", cause: "crashed" });
  assert.deepEqual([back.phase, back.cause], ["repaired", "crashed"]);
  assert.equal(nextLink(back, { type: "settled" }).phase, "live");
  assert.equal(nextLink(run(open), { type: "settled" }).phase, "live");
});

test("a refused sign-in is not a lost connection, and nothing brings it back but a new page", () => {
  const denied = run(open, { type: "lost", at: 0 }, { type: "denied" });
  assert.equal(denied.phase, "denied");
  assert.equal(down(denied), false);
  for (const e of [open, fail(1), { type: "again", at: 1 }, { type: "lost", at: 1 }] as LinkEvent[]) assert.equal(nextLink(denied, e).phase, "denied");
});

test("safe mode asks the human at once; a busy server is not a failed try", () => {
  const lost = run(open, { type: "lost", at: 0 });
  const safe = nextLink(lost, { type: "failed", at: 1000, failure: "safe" });
  assert.deepEqual([safe.phase, safe.why], ["needs", "safe"]);
  const busy = nextLink(lost, { type: "failed", at: 1000, failure: "busy" });
  assert.deepEqual([busy.phase, busy.tries], ["lost", 0]);
});

test("Retry starts a fresh count and is seen; it does nothing to a good connection", () => {
  const needs = run(open, { type: "lost", at: 0 }, fail(HUMAN_MS));
  const again = nextLink(needs, { type: "again", at: 90_000, byHuman: true });
  assert.deepEqual([again.phase, tryNumber(again), again.asked], ["lost", 1, true]);
  assert.equal(nextLink(nextLink(again, { type: "try" }), fail(90_500)).asked, undefined);
  assert.equal(nextLink(run(open), { type: "again", at: 1 }).phase, "live");
});

test("a stop on purpose is not a fault: it asks at once, counts nothing, and stays so until ZenArch runs again (P6-111)", () => {
  const stopped = run(open, { type: "stopped", at: 0 });
  assert.deepEqual([stopped.phase, stopped.why, down(stopped)], ["needs", "stopped", true]);
  const later = [fail(5000), fail(HUMAN_MS * 2)].reduce(nextLink, stopped);
  assert.deepEqual([later.why, later.tries], ["stopped", 0]);
  const again = nextLink(later, { type: "again", at: 1, byHuman: true });
  assert.deepEqual([again.why, again.asked], ["stopped", true]);
  assert.equal(nextLink(again, fail(2)).asked, false);
  assert.equal(nextLink(stopped, { type: "failed", at: 1, failure: "safe" }).why, "safe");
  const back = nextLink(later, { type: "open", cause: "unknown" });
  assert.deepEqual([back.phase, back.cause, back.why], ["repaired", "stopped", undefined]);
});

test("the cause counts only when that start came after the loss", () => {
  const at = "2026-12-16T10:00:10.000Z";
  const t = Date.parse(at);
  assert.equal(causeOf({ last: { at, cause: "crashed" } }, t - 5000), "crashed");
  assert.equal(causeOf({ last: { at, cause: "crashed" } }, t + 5000), "unknown", "an older start");
  assert.equal(causeOf({ last: { at, cause: "<b>" } }, t - 5000), "unknown");
  for (const v of [null, {}, { last: null }, "x"]) assert.equal(causeOf(v, 0), "unknown");
});

/** A fake server and page around the driver. */
function harness() {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  let answer: Answer = "ok";
  let asks = 0;
  const sources: (Source & { closed: boolean; hooks: Hooks })[] = [];
  let link: Link = START;
  const line = reconnect({
    ask: async () => (asks++, answer),
    cause: async () => "crashed",
    open: (hooks) => {
      const s = { onopen: null, onerror: null, closed: false, hooks, close() { this.closed = true; } };
      sources.push(s);
      return s;
    },
    onLink: (s) => void (link = s),
    random: () => 0,
  });
  const flush = async (): Promise<void> => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  return {
    line, sources, flush,
    link: () => link,
    asks: () => asks,
    server: (a: Answer) => void (answer = a),
    async pass(ms: number) { mock.timers.tick(ms); await flush(); },
    async up() { await flush(); const s = sources.at(-1)!; s.onopen?.({} as Event); s.hooks.beat(); await flush(); },
    drop() { sources.at(-1)!.onerror?.({} as Event); },
  };
}

test("the driver: a lost stream is tried after 1, 2 and 4 s and comes back with its cause", async () => {
  const h = harness();
  try {
    await h.up();
    assert.equal(h.link().phase, "live");
    h.server("silent");
    h.drop();
    assert.deepEqual([h.link().phase, h.sources[0]!.closed], ["lost", true], "the browser's own retry is not used");
    const before = h.asks();
    await h.pass(999);
    assert.equal(h.asks(), before);
    await h.pass(1);
    assert.deepEqual([h.asks(), tryNumber(h.link())], [before + 1, 2]);
    await h.pass(2000);
    await h.pass(4000);
    assert.deepEqual([h.asks(), h.link().phase], [before + 3, "repairing"]);
    h.server("ok");
    await h.pass(5000);
    await h.up();
    assert.deepEqual([h.link().phase, h.link().cause], ["repaired", "crashed"]);
    await h.pass(6000);
    assert.equal(h.link().phase, "live");
  } finally {
    h.line.stop();
    mock.timers.reset();
  }
});

test("the driver: a goodbye closes the stream, says stopped, and goes on trying", async () => {
  const h = harness();
  try {
    await h.up();
    h.server("silent");
    h.sources[0]!.hooks.bye();
    assert.deepEqual([h.link().why, h.sources[0]!.closed], ["stopped", true]);
    const before = h.asks();
    await h.pass(5000);
    assert.deepEqual([h.asks(), h.link().why], [before + 1, "stopped"]);
    h.server("ok");
    await h.pass(5000);
    await h.up();
    assert.deepEqual([h.link().phase, h.link().cause], ["repaired", "stopped"]);
  } finally {
    h.line.stop();
    mock.timers.reset();
  }
});

test("the driver: coming back tries at once, Retry stays visible for half a second, and stop ends everything", async () => {
  const h = harness();
  try {
    await h.up();
    h.server("silent");
    h.drop();
    const before = h.asks();
    h.line.again();
    await h.flush();
    assert.equal(h.asks(), before + 1, "waking the PC does not wait for the timer");
    h.line.again(true);
    await h.flush();
    assert.deepEqual([h.asks(), h.link().asked], [before + 2, true]);
    await h.pass(499);
    assert.equal(h.link().asked, true);
    await h.pass(1);
    assert.equal(h.link().asked, undefined);
    h.line.stop();
    await h.pass(60_000);
    assert.equal(h.asks(), before + 2);
  } finally {
    mock.timers.reset();
  }
});

test("the driver: a silent server is noticed after two missed beats; a refused sign-in ends the tries", async () => {
  const h = harness();
  try {
    await h.up();
    await h.pass(SILENT_MS);
    h.sources[0]!.hooks.alive();
    await h.pass(SILENT_MS);
    h.line.check();
    assert.equal(h.link().phase, "live");
    await h.pass(1);
    h.line.check();
    assert.equal(h.link().phase, "lost");
    h.server("denied");
    await h.pass(1000);
    assert.equal(h.link().phase, "denied");
    const asks = h.asks();
    await h.pass(60_000);
    h.line.again(true);
    assert.equal(h.asks(), asks);
  } finally {
    mock.timers.reset();
  }
});

test("a page that waits for another page of the phone is not lost, and goes back to live with no repair (P6-120)", () => {
  const parked = run(open, { type: "parked" });
  assert.deepEqual([parked.phase, down(parked), parked.tries], ["parked", false, 0]);
  assert.equal(nextLink(parked, { type: "lost", at: 1 }).tries, 0);
  assert.equal(nextLink(nextLink(parked, { type: "try" }), open).phase, "live", "not \"connected again\"");
  assert.equal(nextLink(parked, fail(5)).phase, "lost", "only a try that fails is a loss");
  assert.equal(nextLink(run({ type: "denied" }), { type: "parked" }).phase, "denied");
});

test("the driver: a replaced page stays closed until it is looked at or Retry is pressed (P6-120)", async () => {
  const h = harness();
  try {
    await h.up();
    const first = h.sources[0]!;
    first.hooks.replaced();
    assert.deepEqual([h.link().phase, first.closed, first.onerror], ["parked", true, null]);
    const asks = h.asks();
    h.line.again(); // the network came back, or the PC woke, while the page is hidden
    h.line.check();
    await h.pass(600_000);
    assert.deepEqual([h.asks(), h.sources.length, h.link().phase], [asks, 1, "parked"], "it never takes the stream by itself");
    h.line.wake();
    h.line.wake();
    await h.up();
    assert.deepEqual([h.asks(), h.sources.length, h.link().phase], [asks + 1, 2, "live"]);
    first.hooks.replaced();
    assert.equal(h.link().phase, "live", "a late word from the old stream changes nothing");

    h.sources[1]!.hooks.replaced();
    h.line.again(true);
    assert.deepEqual([h.link().phase, h.link().asked], ["parked", true], "Retry is seen");
    await h.pass(500);
    await h.up();
    assert.equal(h.link().phase, "live");

    h.sources[2]!.hooks.replaced();
    h.server("busy");
    h.line.wake();
    await h.flush();
    assert.deepEqual([h.link().phase, h.link().trying], ["parked", false], "told to wait: still calm");
    h.server("ok");
    await h.pass(10_000);
    await h.up();
    assert.equal(h.link().phase, "live", "and it takes its turn by itself after a look");

    h.sources[3]!.hooks.replaced();
    h.line.wake();
    await h.flush();
    h.sources[4]!.onerror!(new Event("error"));
    assert.deepEqual([h.link().phase, h.link().trying, h.sources[4]!.closed], ["parked", false, true], "the question took the last free request, the stream was refused");
    await h.pass(14_000);
    await h.up();
    assert.equal(h.link().phase, "live");

    h.sources[5]!.hooks.replaced();
    h.server("silent");
    h.line.wake();
    await h.flush();
    assert.equal(h.link().phase, "lost", "the server is really gone now");
    h.server("ok");
    h.line.wake();
    await h.up();
    assert.equal(h.link().phase, "repaired");
    h.line.stop();
    h.line.wake();
    assert.equal(h.sources.length, 7);
  } finally {
    h.line.stop();
    mock.timers.reset();
  }
});

test("words: Arabic has every key and keeps the placeholders", () => {
  for (const k of Object.keys(linkEn) as (keyof typeof linkEn)[]) {
    assert.ok(linkAr[k] !== "");
    assert.deepEqual(linkAr[k].match(/\{\w+\}/g)?.sort() ?? [], linkEn[k].match(/\{\w+\}/g)?.sort() ?? [], k);
  }
});
