// Lock hook (P3-005, P3-046): a Claude Code command hook. On PreToolUse of a file edit (matcher
// Edit|Write|NotebookEdit) it takes or renews the lock of that file for this session, or denies the edit
// when another session holds it. On SessionEnd it releases this session's locks. It FAILS OPEN: any error,
// bad input or a file outside the session's folder means no output and exit 0, so the normal permission flow
// goes on. No network. No dependencies. `zenarch setup` installs it (P3-048, board answer Q7).
// Docs (read 15/12/2026): https://code.claude.com/docs/en/hooks , "PreToolUse decision control"
// (hookSpecificOutput.permissionDecision "deny" with permissionDecisionReason, shown to Claude) and SessionEnd.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listLocks, releaseLock, takeLock } from "./locks.mjs";
import { dataHome } from "./observe.mjs";

const MAX_INPUT_BYTES = 1024 * 1024;
const TIMEOUT_MS = 1000;
const EDIT_TOOLS = new Set(["Edit", "Write", "NotebookEdit"]);

function within(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  // `..` or `../x` leaves the folder; a file such as `..env` inside it does not (as #785).
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

/** The local time of an ISO instant as HH:MM. */
function hhmm(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** What to print for one hook input ("" for nothing). Throws on file errors; main() turns that into no output. */
export function handle(text, home, now = new Date()) {
  let input;
  try {
    input = JSON.parse(text);
  } catch {
    return "";
  }
  if (input === null || typeof input !== "object") return "";
  const session = typeof input.session_id === "string" && input.session_id !== "" ? input.session_id.slice(0, 200) : undefined;
  if (session === undefined) return "";
  if (input.hook_event_name === "SessionEnd") {
    for (const lock of listLocks(home, now)) if (lock.holder === session) releaseLock(home, lock.path, session);
    return "";
  }
  if (input.hook_event_name !== "PreToolUse" || !EDIT_TOOLS.has(input.tool_name)) return "";
  const ti = input.tool_input ?? {};
  const file = typeof ti.file_path === "string" ? ti.file_path : typeof ti.notebook_path === "string" ? ti.notebook_path : undefined;
  if (file === undefined || typeof input.cwd !== "string" || !path.isAbsolute(file) || !within(input.cwd, file)) return "";
  const got = takeLock(home, file, session, now);
  if (got.ok) return "";
  const until = got.lock === undefined ? "soon" : `until ${hhmm(got.lock.until)}`;
  const reason = `ZenArch: ${path.basename(file)} is locked by another agent session ${until}. Work on something else and try again later, or ask the human.`;
  return JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason } });
}

function main() {
  setTimeout(() => process.exit(0), TIMEOUT_MS).unref();
  const chunks = [];
  let size = 0;
  process.stdin.on("data", (chunk) => {
    size += chunk.length;
    if (size <= MAX_INPUT_BYTES) chunks.push(chunk);
  });
  process.stdin.on("end", () => {
    try {
      const home = dataHome();
      const out = home === undefined || size > MAX_INPUT_BYTES ? "" : handle(Buffer.concat(chunks).toString("utf8"), home);
      if (out !== "") process.stdout.write(`${out}\n`);
    } catch {
      // silent: fail open: no output
    }
    process.exit(0);
  });
  process.stdin.on("error", () => process.exit(0));
}

// Run only as a script, not when a test imports the helpers.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
