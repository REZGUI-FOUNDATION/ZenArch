// The live exam of the assistant (P6-147): a person runs it against a running ZenArch whose assistant is connected
// to a real model. It sends the beginner questions through the chat route and PRINTS each question with the
// answer, for the person to judge. It scores nothing and sends no key: the key stays in the ZenArch home.
// Usage: node scripts/assistant-exam-live.mjs --home <ZENARCH_HOME> --port <port> [--only <n>]
// It reads the start token from <home>/auth-token (the file ZenArch wrote for this PC) and sends it as the cookie
// the page uses. Run `zenarch` first and connect a model.
import { readFileSync } from "node:fs";
import path from "node:path";

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : process.argv[i + 1];
};
const home = arg("home") ?? process.env.ZENARCH_HOME;
const port = Number(arg("port"));
if (home === undefined || !Number.isInteger(port) || port < 1) {
  console.error("Usage: node scripts/assistant-exam-live.mjs --home <ZENARCH_HOME> --port <port> [--only <n>]");
  process.exit(2);
}
const QUESTIONS = [
  "how do i connect my ollama", "what is godmode", "where can i see the errors", "it wants a key where do i paste it",
  "why is the chat not replying", "can i use this from my phone", "does this app send my data anywhere", "how do i stop everything",
  "how do i add a task", "an agent is asking permission where do i say yes", "something is broken can you fix it", "what is a session",
  "how much of my limit have i used", "how do i change the language", "what does ZEN-CHAT-02 mean", "which commands can i type",
  "ليش ما يرد علي", "وين أشوف الأخطاء", "ايش يعني godmode", "كيف أربط أولاما", "هل بياناتي آمنة", "كيف أوقف كل شيء",
  "كيف أضيف مهمة", "في شي معطل كيف أصلحه", "وين أحط المفتاح", "ايش اللي ينتظرني",
];
const token = readFileSync(path.join(home, "auth-token"), "utf8").trim();
const base = `http://127.0.0.1:${port}`;
const only = arg("only");

for (const [i, q] of QUESTIONS.entries()) {
  if (only !== undefined && Number(only) !== i + 1) continue;
  console.log(`\n=== ${i + 1}. ${q}`);
  const res = await fetch(`${base}/api/chat/local`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: base, cookie: `zenarch_token_${port}=${token}` },
    body: JSON.stringify({ text: q }),
  });
  const body = await res.text();
  const lines = body.split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { // silent: a line that is not JSON is skipped
    return {}; } });
  const reply = lines.find((l) => l.reply !== undefined)?.reply?.text;
  const err = lines.find((l) => l.error !== undefined);
  console.log(reply ?? (err === undefined ? `(no reply, HTTP ${res.status})` : `(error ${err.code ?? ""})`));
}
console.log("\nJudge each answer by hand: is it right, short, in the person's language, and did it avoid guessing?");
