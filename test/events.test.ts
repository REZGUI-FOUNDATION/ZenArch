import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { z } from "zod";

import { defineEvent, EventBus } from "../src/core/events.ts";

const Ping = defineEvent("test.ping", z.object({ n: z.number() }));
const Action = defineEvent("action.run", z.object({ tool: z.string() }));

describe("defineEvent", () => {
  test("refuses names that are not area.action", () => {
    assert.throws(() => defineEvent("Ping", z.null()));
    assert.throws(() => defineEvent("ping", z.null()));
  });
});

describe("emit", () => {
  test("calls listeners in order with the checked payload", async () => {
    const bus = new EventBus();
    const seen: string[] = [];
    bus.on(Ping, (p) => void seen.push(`a${p.n}`));
    bus.on(Ping, (p) => void seen.push(`b${p.n}`));
    await bus.emit(Ping, { n: 1 });
    assert.deepEqual(seen, ["a1", "b1"]);
  });

  test("refuses a payload that does not match the schema", async () => {
    const bus = new EventBus();
    let called = false;
    bus.on(Ping, () => void (called = true));
    await assert.rejects(bus.emit(Ping, { n: "1" } as unknown as { n: number }));
    assert.equal(called, false);
  });

  test("a failing listener is reported and the next one still runs", async () => {
    const reported: string[] = [];
    const bus = new EventBus((_error, event) => reported.push(event));
    let second = false;
    bus.on(Ping, () => {
      throw new Error("boom");
    });
    bus.on(Ping, () => void (second = true));
    await bus.emit(Ping, { n: 1 });
    assert.deepEqual(reported, ["test.ping"]);
    assert.equal(second, true);
  });

  test("a disposer removes only its own listener, and twice is harmless", async () => {
    const bus = new EventBus();
    const seen: string[] = [];
    const off = bus.on(Ping, () => void seen.push("a"));
    bus.on(Ping, () => void seen.push("b"));
    off();
    off();
    await bus.emit(Ping, { n: 1 });
    assert.deepEqual(seen, ["b"]);
  });
});

describe("waterfall", () => {
  test("each modifier gets the previous value", async () => {
    const bus = new EventBus();
    bus.modify(Ping, (p) => ({ n: p.n + 1 }));
    bus.modify(Ping, async (p) => ({ n: p.n * 10 }));
    assert.deepEqual(await bus.waterfall(Ping, { n: 1 }), { n: 20 });
  });

  test("a modifier that returns a bad value is refused", async () => {
    const bus = new EventBus();
    bus.modify(Ping, () => ({ n: "x" }) as unknown as { n: number });
    await assert.rejects(bus.waterfall(Ping, { n: 1 }));
  });

  test("with no modifier the value comes back unchanged", async () => {
    assert.deepEqual(await new EventBus().waterfall(Ping, { n: 5 }), { n: 5 });
  });
});

describe("bail", () => {
  test("the first result stops the chain", async () => {
    const bus = new EventBus();
    let third = false;
    bus.guard(Action, () => undefined);
    bus.guard(Action, (a) => (a.tool === "rm" ? "deny" : undefined));
    bus.guard(Action, () => ((third = true), "allow"));
    assert.equal(await bus.bail(Action, { tool: "rm" }), "deny");
    assert.equal(third, false);
    assert.equal(await bus.bail(Action, { tool: "ls" }), "allow");
  });

  test("a throwing guard throws to the caller (fails closed)", async () => {
    const bus = new EventBus();
    bus.guard(Action, () => {
      throw new Error("policy broke");
    });
    await assert.rejects(bus.bail(Action, { tool: "ls" }), /policy broke/);
  });

  test("no guard gives undefined", async () => {
    assert.equal(await new EventBus().bail(Action, { tool: "ls" }), undefined);
  });
});

test("snapshot counts handlers and forgets empty keys", () => {
  const bus = new EventBus();
  const off = bus.on(Ping, () => {});
  bus.guard(Action, () => undefined);
  assert.deepEqual(bus.snapshot(), { "bail:action.run": 1, "emit:test.ping": 1 });
  off();
  assert.deepEqual(bus.snapshot(), { "bail:action.run": 1 });
});
