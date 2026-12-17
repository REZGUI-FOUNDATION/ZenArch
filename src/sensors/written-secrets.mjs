// Post-write secret check (task P4-043, design docs/design/P4-006-budgets-secret-check.md).
// After a PostToolUse of a file-writing tool, read the file the agent just wrote and run the secret
// scanner over it. The result names the file and the kinds of secret found, never the secret itself.
// ZenArch never edits or deletes the file: the human decides. Plain ES module, no dependencies.
// Docs used (read 15/12/2026): https://code.claude.com/docs/en/hooks : PostToolUse input has `tool_name`
// and `tool_input`; for `Write` and `Edit`, `tool_input.file_path` is the absolute path of the file.
// MultiEdit and NotebookEdit fields are not documented there [TO VERIFY], so they are not checked yet.
import { closeSync, openSync, readSync, statSync } from "node:fs";
import path from "node:path";
import { redact } from "./secrets.mjs";

export const WRITING_TOOLS = Object.freeze(["Write", "Edit"]);
export const MAX_SCAN_BYTES = 1024 * 1024;

/** The written file of a hook event, or undefined when the event is not a file write. Pure. */
export function writtenFile(data) {
  if (data?.hook_event_name !== "PostToolUse" || !WRITING_TOOLS.includes(data?.tool_name)) return undefined;
  const file = data?.tool_input?.file_path;
  return typeof file === "string" && path.isAbsolute(file) ? file : undefined;
}

/** The kinds of secret in the file (sorted), [] when clean, undefined when it is not checked (missing, big, binary). */
export function secretKinds(file) {
  let fd;
  try {
    const size = statSync(file).size;
    if (size > MAX_SCAN_BYTES) return undefined;
    const buf = Buffer.alloc(size);
    fd = openSync(file, "r");
    readSync(fd, buf, 0, size, 0);
    if (buf.subarray(0, 8192).includes(0)) return undefined;
    return Object.keys(redact(buf.toString("utf8")).found).sort();
  } catch {
    // silent: a file that cannot be read is not scanned; the hook fails open
    return undefined;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** The `secret.written` journal data for a hook event, or undefined when nothing was found. */
export function writtenSecret(data) {
  const file = writtenFile(data);
  if (file === undefined) return undefined;
  const kinds = secretKinds(file);
  if (kinds === undefined || kinds.length === 0) return undefined;
  return { session_id: typeof data.session_id === "string" ? data.session_id : undefined, cwd: typeof data.cwd === "string" ? data.cwd : undefined, tool_name: data.tool_name, file_path: file, kinds };
}
