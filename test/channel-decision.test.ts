// Milestone M6-B, task P6-026: a decision answered from a fake channel; a reply from an unpaired chat refused and
// audited. A fake channel plugin (the contract of core/channel.ts, no network) emits what a chat says; the core
// pairs, drops or answers it; the answer file is the one the real decision hook trusts (signed with the key).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { CHANNEL_MESSAGE, channelSendEvent, listenChannels } from "../src/core/channel.ts";
import { handleChannelMessage } from "../src/core/channel-forward.ts";
import { decisionRefs } from "../src/core/channel-notice.ts";
import { EventBus } from "../src/core/events.ts";
import { PairingCodes } from "../src/core/phones.ts";
import { Registry } from "../src/core/registry.ts";
import { readKey } from "../src/sensors/answer-mac.mjs";
import { verifiedOutput } from "../src/sensors/decide.mjs";

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const L3 = "44444444-4444-4444-8444-444444444444";
const audit = (h: string) => readdirSync(path.join(h, "audit")).sort().flatMap((f) => readFileSync(path.join(h, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; target?: string; detail: Record<string, unknown> }));
const wait = () => new Promise((r) => setTimeout(r, 30));

describe("a decision answered from a fake channel (M6-B, P6-026)", () => {
  it("answers as the paired chat's human, signed for the hook; refuses L3; drops an unpaired chat", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-channel-decision-"));
    dirs.push(home);
    const now = new Date();
    mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
    const put = (id: string, tool: string, file: string) =>
      writeFileSync(path.join(home, "decisions", "pending", `${id}.json`), JSON.stringify({ v: 1, id, ts: now.toISOString(), expires: new Date(now.getTime() + 600_000).toISOString(), tool_name: tool, tool_input: { file_path: file }, cwd: "/proj", session_id: "s1" }));
    put(A, "Edit", "/proj/a.ts");
    put(B, "Edit", "/proj/b.ts");
    put(L3, "Write", "/proj/.claude/settings.json");
    const refs = decisionRefs([A, B, L3]);

    const bus = new EventBus();
    const sent: { chat: string; text: string }[] = [];
    const registry = new Registry(bus);
    let say: (chat: number, text: string) => Promise<void> = async () => undefined;
    registry.register({
      manifest: { name: "fake-channel", version: "0.0.1", kind: "adapter-bot", permissions: { fs: [], net: [], exec: [], actions: [] } },
      activate(ctx) {
        ctx.on(channelSendEvent("fake"), (m) => void sent.push(m));
        say = (chat, text) => ctx.emit(CHANNEL_MESSAGE, { channel: "fake", chat, from: chat, text, at: now.toISOString() });
      },
    });
    await registry.enable("fake-channel");
    const codes = new PairingCodes();
    const unlisten = listenChannels(home, bus, codes, (m) => handleChannelMessage(home, bus, m, now), undefined, () => now);
    try {
      // Pairing by the code the human saw on the PC.
      await say(42, codes.create(home, { kind: "human" }, now).code);
      assert.ok(existsSync(path.join(home, "control", "chats.json")), "the chat is paired");
      const chatHash = createHash("sha256").update("fake\n42").digest("hex");
      assert.ok(readFileSync(path.join(home, "control", "chats.json"), "utf8").includes(chatHash));

      // allow: the answer file carries a valid mac, so the hook would obey it.
      await say(42, `allow ${refs.get(A)}`);
      const answerA = readFileSync(path.join(home, "decisions", "answers", `${A}.json`), "utf8");
      const ok = verifiedOutput(answerA, A, readKey(home)) as { output?: { hookSpecificOutput: { decision: { behavior: string } } } };
      assert.equal(ok.output?.hookSpecificOutput.decision.behavior, "allow");
      // deny with a reason.
      await say(42, `deny ${refs.get(B)} not now`);
      assert.equal((JSON.parse(readFileSync(path.join(home, "decisions", "answers", `${B}.json`), "utf8")) as { message: string }).message, "not now");
      // L3 is never answered from a chat.
      await say(42, `allow ${refs.get(L3)}`);
      assert.equal(existsSync(path.join(home, "decisions", "answers", `${L3}.json`)), false);
      assert.match(sent.at(-1)!.text, /cockpit/);
      // A late reply and an unknown reference get a plain word.
      await say(42, `allow ${refs.get(A)}`);
      assert.match(sent.at(-1)!.text, /nothing waits/);

      // An unpaired chat: no answer, no reply, one audit line.
      const before = sent.length;
      await say(99, `allow ${refs.get(L3)}`);
      await say(99, `allow ${refs.get(L3)}`);
      await wait();
      assert.equal(sent.length, before, "nothing is sent to an unpaired chat");
      assert.equal(existsSync(path.join(home, "decisions", "answers", `${L3}.json`)), false);
      const lines = audit(home);
      assert.equal(lines.filter((l) => l.action === "channel.unpaired").length, 1, "one audit line per chat per hour");

      const answers = lines.filter((l) => l.action === "decision.answer");
      assert.deepEqual(answers.map((l) => [l.target, l.detail["channel"], String(l.detail["source"]).startsWith("chat:")]), [[A, "fake", true], [B, "fake", true]]);
      assert.equal(lines.some((l) => l.action === "decision.refused"), true, "the L3 refusal is audited");
    } finally {
      unlisten();
      await registry.disable("fake-channel");
    }
  });
});
