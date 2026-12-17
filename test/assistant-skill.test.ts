import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { factsText, loadSkill, pickTopics, REPLY_LANGUAGE, skillDir, systemPrompt, TOPIC_IDS } from "../src/core/assistant-skill.ts";
import type { Facts } from "../src/core/assistant-skill.ts";
import { assistantFacts } from "../src/server/assistant-facts.ts";

const words = (s: string): number => s.split(/\s+/).filter((w) => w !== "").length;
const facts: Facts = { version: "0.2.2", gateway: "My gateway", model: "auto", sessionsWorking: 2, waiting: 1, stuck: 0, openTasks: 3 };

test("pickTopics: English, Arabic and French words choose a topic", () => {
  const cases: [string, string[]][] = [
    ["What is godmode?", ["modes"]],
    ["شو هي الصلاحيات؟", ["modes"]],
    ["كيف أربط الهاتف", ["connect", "phone"]],
    ["كيف أُصلح عطلاً؟ الإصلاح", ["repair"]],
    ["comment réparer ZenArch, il est en panne", ["repair"]],
    ["je veux connecter ollama", ["connect"]],
    ["mon téléphone portable", ["phone"]],
    ["how do I add a task to the kanban", ["tasks"]],
    ["is my data private, do you send my key anywhere", ["privacy"]],
    ["ابحث عن الأدوات المثبتة", ["tools"]],
    ["a session is stuck", ["sessions"]],
    ["hello", []],
    ["", []],
  ];
  for (const [text, want] of cases) assert.deepEqual(pickTopics(text).slice().sort(), want.slice().sort(), text);
  assert.ok(pickTopics("godmode phone privacy repair connect tasks sessions decisions").length <= 2);
  assert.deepEqual(pickTopics("PHONE"), ["phone"]);
});

test("the shipped skill: every file loads, each topic is at most 180 words", () => {
  const skill = loadSkill(skillDir());
  assert.ok(skill, "SKILL.md loads");
  for (const id of TOPIC_IDS) {
    assert.ok(skill.topics[id]!.length > 0, `${id} is not empty`);
    assert.ok(words(skill.topics[id]!) <= 180, `${id}: ${words(skill.topics[id]!)} words`);
  }
  assert.ok(!skill.core.startsWith("---"), "the front matter is cut");
});

test("systemPrompt: core, language line, facts, then the topics; under 1200 words for every pair", () => {
  const skill = loadSkill(skillDir())!;
  const p = systemPrompt({ text: "what is godmode on my phone", facts, skill });
  assert.ok(p.startsWith(skill.core));
  assert.ok(p.includes(REPLY_LANGUAGE));
  assert.ok(p.indexOf(REPLY_LANGUAGE) < p.indexOf("Facts about") && p.indexOf("Facts about") < p.indexOf(skill.topics.modes));
  assert.ok(p.includes(skill.topics.modes) && p.includes(skill.topics.phone));
  let longest = 0;
  for (const a of TOPIC_IDS) for (const b of TOPIC_IDS) {
    const text = `${a} ${b}`;
    const one = systemPrompt({ text: `${KEY_WORD[a]} ${KEY_WORD[b]}`, facts, skill });
    longest = Math.max(longest, words(one));
    assert.ok(words(one) < 1200, `${text}: ${words(one)} words`);
  }
  assert.ok(longest > 300);
});

// One word that picks each topic alone.
const KEY_WORD: Record<(typeof TOPIC_IDS)[number], string> = { connect: "ollama", sessions: "stuck", decisions: "approve", tasks: "kanban", modes: "godmode", repair: "repair", phone: "phone", privacy: "privacy", tools: "paperclip" };

test("systemPrompt: a question with no topic gets the core only; no skill gives the language line", () => {
  const skill = loadSkill(skillDir())!;
  const bare = systemPrompt({ text: "hello", facts: undefined, skill });
  assert.equal(bare, `${skill.core}\n\n${REPLY_LANGUAGE}`);
  assert.equal(systemPrompt({ text: "godmode", facts, skill: undefined }), REPLY_LANGUAGE);
});

test("loadSkill: a missing core is undefined, a missing topic is empty, nothing throws", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "zen-skill-"));
  try {
    assert.equal(loadSkill(path.join(dir, "nope")), undefined);
    assert.equal(loadSkill(dir), undefined);
    writeFileSync(path.join(dir, "SKILL.md"), "---\nname: x\n---\n# Core\r\nbody\r\n");
    mkdirSync(path.join(dir, "topics"));
    writeFileSync(path.join(dir, "topics", "phone.md"), "Phone text");
    const s = loadSkill(dir)!;
    assert.equal(s.core, "# Core\nbody");
    assert.equal(s.topics.phone, "Phone text");
    assert.equal(s.topics.privacy, "");
    assert.equal(systemPrompt({ text: "phone", skill: s }), `# Core\nbody\n\n${REPLY_LANGUAGE}\n\nPhone text`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("facts: counts and names only, no control characters, no path", () => {
  const t = factsText({ ...facts, gateway: "a\nb", model: "m\u0000x", sessionsWorking: -3, stuck: Number.NaN });
  assert.ok(t.includes("- Gateway: a b") && t.includes("- Model: m x"));
  assert.ok(t.includes("Sessions working: 0; waiting for the human: 1; stuck: 0"));
  assert.ok(t.includes("- ZenArch version: 0.2.2") && t.includes("- Open tasks: 3"));
  assert.ok(!factsText({ ...facts, gateway: undefined }).includes("Gateway"));
});

test("assistantFacts: an empty home gives zero counts and the active gateway name", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-facts-"));
  try {
    const f = assistantFacts(home, "auto")!;
    assert.deepEqual({ ...f, version: "v" }, { version: "v", model: "auto", sessionsWorking: 0, waiting: 0, stuck: 0, openTasks: 0 });
    assert.match(f.version, /^\d+\.\d+\.\d+/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
