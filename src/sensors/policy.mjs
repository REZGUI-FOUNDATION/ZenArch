// Policy hook (P2-110, contract docs/design/P2-030-policy-engine.md): a PreToolUse command hook. It runs the
// policy engine on every tool call, godmode included, and prints only `deny` or `ask`, never `allow`, so it
// never grants anything. It needs no running server: it reads the control state files and nothing else.
// It does NOT fail open: bad input or an error prints a deny with a clear reason (board answer 5); the hook
// entry also sets onFailure "block" for a crash or a timeout. One inbox line per decision it acts on, with no
// command text. Not installed by default (P2-116 is opt-in until the live check P2-117). No dependencies.
// Docs (read 15/12/2026): https://code.claude.com/docs/en/hooks , "PreToolUse" input and decision control
// (`permissionDecision` deny or ask, `permissionDecisionReason`), "Block the action when a hook fails".
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dataHome } from "./observe.mjs";
import { evaluate } from "./policy-engine.mjs";
import { appendInbox, inboxEntry } from "./policy-inbox.mjs";
import { agentOf, loadPolicySettings, modeOf } from "./policy-settings.mjs";
import { sessionTrusted } from "./trusted-folders.mjs";

const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const STDIN_MS = 2000;

const output = (decision, reason) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: decision, permissionDecisionReason: reason } });
const failed = (what) => output("deny", `ZenArch policy hook could not check this action (${what}), so it is stopped. Try again, or ask the human.`);

/**
 * What the hook does for one payload: `{ output, entry }`, both possibly undefined. Pure apart from reading
 * the settings files through `load`. `deny` is always printed; `ask` only where the engine's ask must win over
 * the agent tool's own mode and allow rules (L3, godmode, a floor or a rule the human set). While the policy is
 * `watching`, asks are only counted.
 */
export function decide(text, { data, home = homedir(), load = loadPolicySettings, now = new Date() } = {}) {
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    return { output: failed("its input is not JSON") };
  }
  if (payload === null || typeof payload !== "object" || payload.hook_event_name !== "PreToolUse" || typeof payload.tool_name !== "string") {
    return { output: failed("its input is not a PreToolUse call") };
  }
  const control = data ?? path.join(home, ".zenarch");
  const { policy, settings, trusted, damaged } = load(control);
  const mode = modeOf(payload.permission_mode, policy);
  const cwd = typeof payload.cwd === "string" ? payload.cwd : "/";
  const request = { source: "agent", ...agentOf(payload.session_id), project: path.basename(cwd), trusted: sessionTrusted(trusted, payload, { home, data: control }), mode, tool: payload.tool_name, input: payload.tool_input, cwd, home, data };
  const result = evaluate(request, settings);
  const context = { session: payload.session_id, tool: payload.tool_name, mode, source: "agent", hook: "PreToolUse" };
  if (result.decision === "deny") return { output: output("deny", `ZenArch: ${result.why}`), entry: inboxEntry(result, context, now) };
  if (damaged.includes("deny")) return { output: output("ask", "ZenArch: your personal deny list cannot be read, so every action asks.") };
  const strong = result.decision === "ask" && (result.level === "L3" || mode === "godmode" || result.rule.startsWith("autonomy:") || ["publish", "change-security-settings", "change-autonomy", "spend"].includes(result.kind));
  if (!strong) return {};
  if (policy.state === "watching") return { entry: inboxEntry(result, { ...context, counted: true }, now) };
  return { output: output("ask", `ZenArch: ${result.why}`), entry: inboxEntry(result, context, now) };
}

function main() {
  const chunks = [];
  let size = 0;
  let done = false;
  const finish = (result) => {
    if (done) return;
    done = true;
    if (result.entry !== undefined && result.data !== undefined) {
      try {
        appendInbox(result.data, result.entry);
      } catch {
        // silent: the decision still holds; only its audit line is lost
      }
    }
    if (result.output !== undefined) process.stdout.write(`${JSON.stringify(result.output)}\n`);
    process.exit(0);
  };
  setTimeout(() => finish({ output: failed("its input did not arrive in time") }), STDIN_MS).unref();
  process.stdin.on("data", (chunk) => {
    size += chunk.length;
    if (size <= MAX_INPUT_BYTES) chunks.push(chunk);
  });
  process.stdin.on("error", () => finish({ output: failed("its input could not be read") }));
  process.stdin.on("end", () => {
    if (size > MAX_INPUT_BYTES) return finish({ output: failed("its input is too large") });
    const data = dataHome();
    try {
      finish({ ...decide(Buffer.concat(chunks).toString("utf8"), { data }), data });
    } catch (err) {
      finish({ output: failed(err instanceof Error ? err.name : "an error") });
    }
  });
}

// Run only as a script, not when a test imports the helpers.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
