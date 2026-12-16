// Task P6-028: paired chats in control/chats.json, pairing by a code shown on the PC, revoke, unpaired drops.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { chatFor, listChats, MAX_CHATS, pairChat, revokeChat, UnpairedLog } from "../src/core/chats.ts";
import { PairingCodes } from "../src/core/phones.ts";

const home = () => mkdtempSync(path.join(tmpdir(), "zenarch-chats-"));
const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 10, min));
const lines = (h: string) =>
  readdirSync(path.join(h, "audit")).sort().flatMap((f) => readFileSync(path.join(h, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string }));
const actions = (h: string) => lines(h).map((e) => e.action);
const human = { kind: "human" } as const;

describe("paired chats (P6-028)", () => {
  it("pairs the chat that sends the live code, keeps only a hash of its id, and revokes for the human", () => {
    const h = home();
    const codes = new PairingCodes("chat");
    const { code } = codes.create(h, human, at(0));
    assert.equal(pairChat(h, codes, { channel: "telegram", chat: 987654321012, text: "hello" }, at(1)), undefined);
    const chat = pairChat(h, codes, { channel: "telegram", chat: 987654321012, text: ` ${code} ` }, at(2))!;
    assert.equal(chat.channel, "telegram");
    assert.equal(chatFor(h, "telegram", "987654321012")?.id, chat.id);
    assert.equal(chatFor(h, "other", 987654321012), undefined);
    assert.equal(pairChat(h, codes, { channel: "telegram", chat: 5, text: code }, at(3)), undefined, "a code works once");
    assert.ok(!readFileSync(path.join(h, "control", "chats.json"), "utf8").includes("987654321012"));
    assert.throws(() => revokeChat(h, { kind: "agent", id: "x" }, chat.id, at(4)), /only the human/);
    assert.ok(revokeChat(h, human, chat.id, at(5)).revoked);
    assert.equal(chatFor(h, "telegram", 987654321012), undefined);
    assert.equal(listChats(h).length, 1);
    assert.deepEqual(actions(h), ["chat.pair", "chat.refused", "chat.revoke"]);
  });

  it("refuses a code shown by anyone but the human, and a chat over the limit", () => {
    const h = home();
    const codes = new PairingCodes("chat");
    assert.throws(() => codes.create(h, { kind: "automation" }, at(0)), /only the human/);
    for (let i = 0; i < MAX_CHATS; i++) {
      const { code } = codes.create(h, human, at(1 + i));
      assert.ok(pairChat(h, codes, { channel: "telegram", chat: i, text: code }, at(1 + i)));
    }
    const { code } = codes.create(h, human, at(20));
    assert.equal(pairChat(h, codes, { channel: "telegram", chat: 99, text: code }, at(20)), undefined);
    assert.equal(actions(h).at(-1), "chat.refused");
    assert.equal(actions(h)[0], "chat.refused");
  });

  it("audits a dropped message from an unpaired chat once per chat per hour", () => {
    const h = home();
    const log = new UnpairedLog();
    assert.equal(log.drop(h, "telegram", 7, at(0)), true);
    assert.equal(log.drop(h, "telegram", 7, at(30)), false);
    assert.equal(log.drop(h, "telegram", 8, at(31)), true);
    assert.equal(log.drop(h, "telegram", 7, at(61)), true);
    assert.deepEqual(lines(h).map((e) => e.action), ["channel.unpaired", "channel.unpaired", "channel.unpaired"]);
    assert.ok(!JSON.stringify(lines(h)).includes('"7"'));
  });
});
