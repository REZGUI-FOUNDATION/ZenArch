import assert from "node:assert/strict";
import { test } from "node:test";
import { REPLY_LANGUAGE, skillDir, loadSkill } from "../src/core/assistant-skill.ts";
import { done, fakeGateway, KEY, sse, startChat, text } from "./assistant-fake.ts";

test("the chat sends the skill: core, language line, facts and only the topic of the question", async () => {
  const skill = loadSkill(skillDir())!;
  const g = await fakeGateway((_p, res) => { sse(res); text(res, "ok"); done(res); });
  const chat = await startChat(g.url);
  try {
    const lines = await chat.ask("What is godmode?");
    assert.equal(lines.at(-1)!["reply"] !== undefined, true);
    const sent = g.posts.find((p) => p.path === "/v1/chat/completions")!.json["messages"] as { role: string; content: string }[];
    assert.deepEqual(sent.map((m) => m.role), ["system", "user"]);
    const system = sent[0]!.content;
    assert.ok(system.startsWith(skill.core));
    assert.ok(system.includes(REPLY_LANGUAGE));
    assert.ok(system.includes("- Model: m") && system.includes("- Open tasks: 0"));
    assert.ok(system.includes(skill.topics.modes));
    assert.ok(!system.includes(skill.topics.phone) && !system.includes(skill.topics.privacy));
    assert.ok(!system.includes(chat.home), "no path");
    assert.ok(!system.includes(KEY), "no key");
    assert.ok(system.split(/\s+/).length < 1200);
  } finally {
    await chat.close();
    await g.close();
  }
});
