// Task P6-022: the channel contract. Messages in are events; a message out is an action through the policy
// engine and the send gate, and reaches only its own channel's plugin.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { CHANNEL_MESSAGE, type ChannelMessage, channelSendEvent, listenChannels, sendToChannel } from "../src/core/channel.ts";
import { pairChat } from "../src/core/chats.ts";
import { EventBus } from "../src/core/events.ts";
import { PairingCodes } from "../src/core/phones.ts";

const human = { kind: "human" } as const;
const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 12, min));
const audit = (h: string) =>
  readdirSync(path.join(h, "audit")).sort().flatMap((f) => readFileSync(path.join(h, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; detail: Record<string, unknown> }));

function paired(): { home: string; bus: EventBus } {
  const home = mkdtempSync(path.join(tmpdir(), "zenarch-channel-"));
  const codes = new PairingCodes("chat");
  const { code } = codes.create(home, human, at(0));
  assert.ok(pairChat(home, codes, { channel: "telegram", chat: 42, text: code }, at(0)));
  return { home, bus: new EventBus() };
}

describe("channel out (P6-022)", () => {
  it("sends the human's message to its own channel only, after the policy and the audit", async () => {
    const { home, bus } = paired();
    const got: unknown[] = [];
    const other: unknown[] = [];
    bus.on(channelSendEvent("telegram"), (m) => void got.push(m));
    bus.on(channelSendEvent("signal"), (m) => void other.push(m));
    const out = await sendToChannel(home, bus, { channel: "telegram", chat: "42", text: "ZenArch needs you: 1 waiting" }, human, at(1));
    assert.equal(out.outcome, "done");
    assert.deepEqual(got, [{ chat: "42", text: "ZenArch needs you: 1 waiting" }]);
    assert.deepEqual(other, []);
    const allow = audit(home).find((e) => e.action === "action.allow")!;
    assert.equal(allow.detail["kind"], "channel.send");
    assert.equal(allow.detail["level"], "L2");
  });

  it("holds a secret back, refuses an unpaired chat, and stops an agent's send at the ask", async () => {
    const { home, bus } = paired();
    const got: { text: string }[] = [];
    bus.on(channelSendEvent("telegram"), (m) => void got.push(m));
    assert.equal((await sendToChannel(home, bus, { channel: "telegram", chat: "42", text: `key ${fakeKey}` }, human, at(1))).outcome, "done");
    assert.equal(got[0]!.text, "[held back: protected data]");
    assert.equal(audit(home).filter((e) => e.action === "send.held").length, 1);
    assert.equal((await sendToChannel(home, bus, { channel: "telegram", chat: "7", text: "hi" }, human, at(2))).outcome, "failed");
    assert.equal((await sendToChannel(home, bus, { channel: "telegram", chat: "42", text: "hi" }, { kind: "agent", id: "session:abc" }, at(3))).outcome, "asks");
    assert.equal((await sendToChannel(home, bus, { channel: "Bad name", chat: "42", text: "hi" }, human, at(4))).outcome, "refused");
    assert.equal(got.length, 1);
    assert.ok(!JSON.stringify(audit(home)).includes(fakeKey));
  });
});

describe("channel in (P6-022)", () => {
  it("hands on a paired chat's message as S2, pairs by the live code, drops the rest", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zenarch-channel-"));
    const bus = new EventBus();
    const codes = new PairingCodes("chat");
    const seen: ChannelMessage[] = [];
    let min = 0;
    listenChannels(home, bus, codes, (m) => void seen.push(m), undefined, () => at(min++));
    const msg = (chat: number, text: string) => bus.emit(CHANNEL_MESSAGE, { channel: "telegram", chat, from: chat, text, at: at(0).toISOString() });
    await msg(42, "hello");
    const { code } = codes.create(home, human, at(1));
    await msg(42, code);
    await msg(42, "allow ABCDEF");
    assert.deepEqual(seen.map((m) => [m.text, m.label.level, m.chat.channel]), [["allow ABCDEF", "S2", "telegram"]]);
    assert.deepEqual(audit(home).map((e) => e.action), ["channel.unpaired", "chat.pair"]);
    await assert.rejects(bus.emit(CHANNEL_MESSAGE, { channel: "telegram", chat: 1, from: 1, text: "x".repeat(2001), at: "" }));
  });
});
