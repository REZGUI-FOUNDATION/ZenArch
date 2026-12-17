// P6-147: the exam. Forty questions a beginner asks, twenty in English and twenty in Arabic, each with the page
// and the heading of the handbook that answers it. The test calls zenarch_help as the model would and checks that
// the answer is in the top two passages (and counts how many are first). No model is involved.
import assert from "node:assert/strict";
import { test } from "node:test";
import { assistantTools } from "../src/server/assistant-toolset.ts";

/** [question, page, a part of the heading ("" for the page as a whole)] */
const EXAM: [string, string, string][] = [
  ["i want to link ollama to this", "connect", "How to connect"],
  ["whats godmode", "modes", "What is godmode"],
  ["where can i see the errors", "health", "Where to see errors"],
  ["it wants a key where do i paste it", "connect", "A key is needed"],
  ["the chat is not replying to me", "chat", "does not answer or reply"],
  ["can i use this from my phone", "phone", "How to use"],
  ["does this app spy on me", "privacy", "Does ZenArch send"],
  ["emergency stop button", "modes", "Stop everything"],
  ["make a new to do", "tasks", ""],
  ["an agent is asking permission where do i say yes", "decisions", ""],
  ["its broken can you fix it", "repair", ""],
  ["what counts as a session", "sessions", ""],
  ["how close am i to my usage limit", "quota", ""],
  ["how do i switch to arabic", "settings", ""],
  ["ollama says not found", "connect", "Ollama is not found"],
  ["what does ZEN-CHAT-02 mean", "problems", "ZEN-CHAT-02"],
  ["what can i type in the terminal", "commands", ""],
  ["keep a link for later", "kept-things", ""],
  ["which tools can you call", "assistant-tools", ""],
  ["find the tools already on my pc", "tools", ""],
  ["كيف أوصل أولاما", "connect", "How to connect"],
  ["ليش ما يرد علي", "chat", "does not answer or reply"],
  ["وين أشوف الأخطاء", "health", ""],
  ["ايش يعني godmode", "modes", "What is godmode"],
  ["أبغى أفتحه من جوالي", "phone", "How to use"],
  ["هل بياناتي تروح لمكان", "privacy", "Does ZenArch send"],
  ["كيف أوقف كل شيء", "modes", "Stop everything"],
  ["أبي أضيف مهمة جديدة", "tasks", ""],
  ["وين أوافق على طلب الوكيل", "decisions", ""],
  ["في شي معطل كيف أصلحه", "repair", "How to repair"],
  ["ايش هي الجلسة", "sessions", ""],
  ["كم استهلكت من الحصة", "quota", ""],
  ["وين الإعدادات", "settings", ""],
  ["اولاما غير موجود", "connect", "Ollama is not found"],
  ["وين أحط المفتاح", "connect", "A key is needed"],
  ["ايش اللي ينتظرني", "needs-you", ""],
  ["فشل الاتصال", "connect", "If the connection fails"],
  ["وين المحفوظات", "kept-things", ""],
  ["وين الصفحة الرئيسية", "command", ""],
  ["ايش الفرق بين الوكيل والجلسة", "agents", ""],
];

const help = assistantTools("none", "0", () => undefined).find((t) => t.spec.function.name === "zenarch_help")!;
/** The headers `[Title: heading] (page x)` of a result, in order. */
const headers = (out: string): { page: string; heading: string }[] => [...out.matchAll(/^\[(.*)\] \(page ([a-z-]+)\)$/gm)].map((m) => ({ page: m[2]!, heading: m[1]! }));

test("the exam: the right handbook passage is in the top two for each of 40 questions", async (t) => {
  assert.equal(EXAM.length, 40);
  assert.equal(EXAM.filter(([q]) => /[؀-ۿ]/.test(q)).length, 20, "twenty in Arabic");
  let first = 0;
  const missed: string[] = [];
  for (const [q, page, part] of EXAM) {
    const found = headers(await help.run({ topic: q })).slice(0, 2);
    const ok = (h: { page: string; heading: string } | undefined): boolean => h !== undefined && h.page === page && h.heading.includes(part);
    if (ok(found[0])) first++;
    if (!found.some(ok)) missed.push(`${q} -> expected ${page} ${part}, got ${found.map((h) => `${h.page}/${h.heading}`).join(" | ")}`);
  }
  t.diagnostic(`first place: ${first} of ${EXAM.length}; top two: ${EXAM.length - missed.length} of ${EXAM.length}`);
  assert.deepEqual(missed, []);
});

test("a question with no word in the handbook is answered with an error that lists the pages", async () => {
  await assert.rejects(Promise.resolve().then(() => help.run({ topic: "zzqx" })), /nothing in the handbook matches/);
  await assert.rejects(Promise.resolve().then(() => help.run({ topic: 5 })), /short text/);
});
