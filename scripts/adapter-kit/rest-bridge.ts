// Kit case: the REST bridge. Runs the real plugin against a local status server that serves the hand-built events.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseBridgeEvent } from "../../src/core/bridge-event.ts";
import { createRestBridgePlugin } from "../../src/adapters/rest-bridge/plugin.ts";
import { EventBus } from "../../src/core/events.ts";
import { Registry } from "../../src/core/registry.ts";
import { check, fixture, leaks, must, PROBE } from "./common.ts";
import type { AdapterCase } from "./common.ts";

interface Events { events: { v: 1; state: string; message?: string }[]; cut: string }

/** One target for each list of replies, served in order (the last one repeats); returns the journal lines the plugin wrote. */
async function polled(plan: string[][]): Promise<Record<string, unknown>[]> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-kit-rest-"));
  const seen = plan.map(() => 0);
  const server: Server = createServer((req, res) => {
    const i = Number((req.url ?? "/0").slice(1));
    res.end(plan[i]?.[Math.min(seen[i] ?? 0, plan[i]!.length - 1)] ?? "");
    if (i in seen) seen[i]! += 1;
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const registry = new Registry(new EventBus());
  try {
    const port = (server.address() as { port: number }).port;
    registry.register(createRestBridgePlugin({ home, targets: plan.map((_, i) => ({ name: `t${i}`, url: `http://127.0.0.1:${port}/${i}` })), pollMs: 1000 }));
    await registry.enable("rest-bridge");
    for (let i = 0; i < 300 && seen.some((n, k) => n < plan[k]!.length); i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 150));
    await registry.disable("rest-bridge");
    const dir = path.join(home, "events");
    return readdirSync(dir).flatMap((f) => readFileSync(path.join(dir, f), "utf8").split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as Record<string, unknown>));
  } finally {
    server.close();
    rmSync(home, { recursive: true, force: true });
  }
}

const data = (r: Record<string, unknown>): Record<string, unknown> => r["data"] as Record<string, unknown>;

export const restBridge: AdapterCase = {
  id: "rest-bridge",
  async run() {
    const f = await fixture<Events>("fixtures/adapter-kit/rest-bridge-events.json");
    const one = JSON.stringify(f.events[0]);
    return [
      await check("sessions", async () => {
        const lines = await polled([[one]]);
        must(lines.some((l) => l["type"] === "bridge.event" && l["source"] === "rest:t0"), "the target was not read");
        return "the target is read and its tool appears as rest:t0";
      }),
      await check("events", () => { for (const e of f.events) must(parseBridgeEvent(JSON.stringify(e)).ok, `event ${e.state} refused`); return `${f.events.length} events of format v1 read`; }),
      await check("cut", async () => {
        const p = parseBridgeEvent(f.cut);
        must(!p.ok, "a cut reply was accepted");
        const lines = await polled([[f.cut]]);
        must(lines.every((l) => l["type"] !== "bridge.event") && lines.some((l) => l["type"] === "bridge.unreachable"), "a cut reply was journaled as an event");
        return "a cut reply is refused and counts as an outage, never as an event";
      }),
      await check("repeat", async () => {
        const lines = await polled([[one, one]]);
        must(lines.filter((l) => l["type"] === "bridge.event").length === 1, "a repeated event was journaled twice");
        return "the same event read twice is journaled once";
      }),
      await check("states", async () => {
        const lines = await polled(f.events.map((e) => [JSON.stringify(e)]));
        const got = f.events.map((_, i) => lines.find((l) => l["type"] === "bridge.event" && l["source"] === `rest:t${i}`)).map((l) => (l === undefined ? "missing" : data(l)["state"]));
        must(JSON.stringify(got) === JSON.stringify(f.events.map((e) => e.state)), `the states read are ${JSON.stringify(got)}`);
        return "working, idle, stuck and needs-you come out as sent";
      }),
      await check("secret", async () => {
        const lines = await polled([[JSON.stringify({ v: 1, state: "working", message: `key ${PROBE}` })]]);
        must(lines.some((l) => l["type"] === "bridge.event"), "no event was journaled");
        must(!leaks(lines), "a token in the message reaches the journal");
        return "a token in the message is redacted before the journal";
      }),
      await check("decision", async () => {
        const lines = await polled([[JSON.stringify({ v: 1, state: "needs-you", message: "approve the deploy" })]]);
        must(lines.some((l) => l["type"] === "bridge.event" && data(l)["state"] === "needs-you"), "needs-you was not kept");
        return "needs-you stays needs-you in the journal";
      }),
    ];
  },
};
