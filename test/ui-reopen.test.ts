import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { keepOpen, REOPEN_MS } from "../ui/src/lib/reopen.ts";
import type { Source } from "../ui/src/lib/reopen.ts";

test("a stream the browser gave up on is opened again; one it still retries is left alone; stop ends it", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const made: (Source & { readyState: number; closed: boolean })[] = [];
    let errors = 0;
    const { stop, wake } = keepOpen(() => {
      const s = { readyState: 0, onerror: null, closed: false, close() { this.closed = true; } };
      made.push(s);
      return s;
    }, () => errors++);
    made[0]!.onerror!({} as Event); // dropped: the browser reconnects by itself
    mock.timers.tick(REOPEN_MS);
    assert.deepEqual([made.length, errors], [1, 1]);
    made[0]!.readyState = 2; // refused: the browser gave up
    made[0]!.onerror!({} as Event);
    mock.timers.tick(REOPEN_MS - 1);
    assert.equal(made.length, 1);
    mock.timers.tick(1);
    assert.deepEqual([made.length, errors], [2, 2]);
    made[1]!.readyState = 2;
    made[1]!.onerror!({} as Event);
    stop();

    mock.timers.tick(REOPEN_MS);
    assert.deepEqual([made.length, made[1]!.closed], [2, true]);
    wake();
    assert.equal(made.length, 2, "stopped for good");
  } finally {
    mock.timers.reset();
  }
});

test("a parked stream stays closed until the page is looked at again (P6-109)", () => {
  const made: (Source & { closed: boolean })[] = [];
  let errors = 0;
  const live = keepOpen(() => { const s = { readyState: 1, onerror: null, closed: false, close() { this.closed = true; } }; made.push(s); return s; }, () => errors++);
  live.wake();
  assert.equal(made.length, 1, "not parked: nothing to wake");
  live.park();
  assert.deepEqual([made[0]!.closed, errors], [true, 1]);
  live.wake();
  live.wake();
  assert.equal(made.length, 2);
  live.stop();
});
