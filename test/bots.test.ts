// Task P6-062: bot profiles in control/bots.json, human only and audited; bots join the agent register.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addBot, changeBot, channelSignals, listBots, removeBot } from "../src/core/bots.ts";
import type { JournalRecord } from "../src/core/journal.ts";
import { buildRegister } from "../src/core/register.ts";
import { registerView } from "../src/server/agents-route.ts";

const human = { kind: "human" } as const;
const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 12, min));
const bot = { profile: 1, id: "release-notes", name: "Release notes bot", channel: "channel:telegram", owner: "human", capabilities: ["send-message"], autonomy: "ask", ceiling: "L2" };
const home = () => mkdtempSync(path.join(tmpdir(), "zenarch-bots-"));
const actions = (h: string) =>
  readdirSync(path.join(h, "audit")).sort().flatMap((f) => readFileSync(path.join(h, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => (JSON.parse(l) as { action: string }).action));

describe("bot profiles (P6-062)", () => {
  it("adds, changes and removes a bot for the human, each audited", () => {
    const h = home();
    assert.deepEqual(addBot(h, human, bot, at(0)), bot);
    assert.equal(changeBot(h, human, { ...bot, name: "Notes", ceiling: "L1" }, at(1)).ceiling, "L1");
    assert.deepEqual(listBots(h).map((b) => [b.id, b.name]), [["release-notes", "Notes"]]);
    removeBot(h, human, "release-notes", at(2));
    assert.deepEqual(listBots(h), []);
    assert.deepEqual(actions(h), ["bot.add", "bot.change", "bot.remove"]);
  });

  it("refuses another source, a bad profile, a twin id and an unknown bot, each audited", () => {
    const h = home();
    assert.throws(() => addBot(h, { kind: "agent", id: "x" }, bot, at(0)), /only the human/);
    assert.throws(() => addBot(h, human, { ...bot, ceiling: "L3" }, at(1)), /ceiling/);
    addBot(h, human, bot, at(2));
    assert.throws(() => addBot(h, human, bot, at(3)), /exists/);
    assert.throws(() => changeBot(h, human, { ...bot, id: "other" }, at(4)), /unknown bot/);
    assert.throws(() => removeBot(h, { kind: "automation", id: "cron" }, "release-notes", at(5)), /only the human/);
    assert.deepEqual(actions(h), ["bot.refused", "bot.refused", "bot.add", "bot.refused", "bot.refused", "bot.refused"]);
    writeFileSync(path.join(h, "control", "bots.json"), JSON.stringify({ v: 1, bots: [{ ...bot, extra: 1 }] }));
    assert.throws(() => listBots(h), /damaged/);
    assert.deepEqual(registerView(h).agents.filter((a) => a.kind === "bot"), [], "a damaged file shows no bots");
  });

  it("puts each bot in the register as bot:<id>, with its channel's last signal", () => {
    const records: JournalRecord[] = [
      { v: 1, id: "a", ts: at(1).toISOString(), type: "channel.message", data: { channel: "telegram" } },
      { v: 1, id: "b", ts: at(3).toISOString(), type: "channel.message", data: { channel: "telegram" } },
      { v: 1, id: "c", ts: at(2).toISOString(), type: "webhook.received", source: "hook:x", data: {} },
    ];
    const signals = channelSignals(records);
    assert.equal(signals.get("channel:telegram"), at(3).toISOString());
    const rows = buildRegister([], [], [bot as never, { ...bot, id: "quiet", channel: "none" } as never], signals);
    assert.deepEqual(rows, [
      { id: "bot:release-notes", kind: "bot", tool: "channel:telegram", name: "Release notes bot", lastSignal: at(3).toISOString(), ended: false },
      { id: "bot:quiet", kind: "bot", tool: "none", name: "Release notes bot", ended: false },
    ]);
    const h = home();
    addBot(h, human, bot, at(0));
    assert.deepEqual(registerView(h, at(10)).agents.map((a) => [a.id, a.mayLead]), [["bot:release-notes", false]]);
  });
});
