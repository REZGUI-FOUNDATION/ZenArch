// A fake `claude` for tests (never the real one): prints stream-json lines like `claude -p --output-format stream-json
// --verbose --include-partial-messages`. FAKE_CLAUDE: ok (default), signin, limit, slow (silent for ever), tool, crash,
// drip (a subagent line every FAKE_CLAUDE_EVERY ms for FAKE_CLAUDE_FOR ms, then the reply), late (silent for FAKE_CLAUDE_FOR ms,
// then the reply), partial (some text, then silent for ever). The prompt is the last argument; the reply is "PONG <prompt>". FAKE_CLAUDE_LOG names a file where the arguments and the env keys are written.
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
const mode = process.env.FAKE_CLAUDE ?? "ok";
const prompt = args.at(-1) ?? "";
const resumeAt = args.indexOf("--resume");
const session = resumeAt >= 0 ? args[resumeAt + 1] : "11111111-2222-4333-8444-555555555555";
if (process.env.FAKE_CLAUDE_LOG) {
  const env = Object.keys(process.env).filter((k) => /^(CLAUDECODE|CLAUDE_CODE_|ANTHROPIC_|ZENARCH_)/.test(k)).sort();
  appendFileSync(process.env.FAKE_CLAUDE_LOG, `${JSON.stringify({ args, env, cwd: process.cwd() })}\n`);
}
const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
out({ type: "system", subtype: "init", session_id: session, model: "fake-model" });
if (mode === "signin") {
  out({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login", session_id: session });
  process.exit(1);
}
if (mode === "limit") {
  out({ type: "result", subtype: "success", is_error: true, result: "You've hit your session limit · resets 3:45pm", session_id: session });
  process.exit(1);
}
if (mode === "crash") {
  process.stderr.write("something broke\n");
  process.exit(3);
}
const reply = `PONG ${prompt.trim()}`;
const answer = () => {
  for (const piece of [reply.slice(0, 3), reply.slice(3)]) out({ type: "stream_event", event: { delta: { type: "text_delta", text: piece } }, parent_tool_use_id: null, session_id: session });
  out({ type: "assistant", message: { content: [{ type: "text", text: reply }] }, parent_tool_use_id: null, session_id: session });
  out({ type: "result", subtype: "success", is_error: false, result: reply, session_id: session });
};
const span = Number(process.env.FAKE_CLAUDE_FOR ?? "500");
if (mode === "slow") setInterval(() => undefined, 1000);
else if (mode === "partial") {
  out({ type: "stream_event", event: { delta: { type: "text_delta", text: "Half of" } }, parent_tool_use_id: null, session_id: session });
  setInterval(() => undefined, 1000);
} else if (mode === "late") setTimeout(answer, span);
else if (mode === "drip") {
  const every = setInterval(() => out({ type: "assistant", message: { content: [{ type: "text", text: "sub agent words" }] }, parent_tool_use_id: "toolu_1", session_id: session }), Number(process.env.FAKE_CLAUDE_EVERY ?? "50"));
  setTimeout(() => { clearInterval(every); answer(); }, span);
} else {
  if (mode === "tool") {
    out({ type: "stream_event", event: { delta: { type: "text_delta", text: "Looking." } }, parent_tool_use_id: null, session_id: session });
    out({ type: "assistant", message: { content: [{ type: "tool_use", name: "Read", input: {} }] }, parent_tool_use_id: null, session_id: session });
    out({ type: "assistant", message: { content: [{ type: "text", text: "sub agent words" }] }, parent_tool_use_id: "toolu_1", session_id: session });
  }
  answer();
}
