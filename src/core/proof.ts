// Proof from signals (P3-008, P3-058): what the assigned session really did between hand-off and report,
// read from the hook records of the journal (rule 13). The lead's report never adds to it. File edits are
// successful Edit, Write and NotebookEdit events; commands are Bash events, ok (PostToolUse) or failed
// (PostToolUseFailure): the hooks give no exit code, so ZenArch shows none.
import path from "node:path";
import type { JournalRecord } from "./journal.ts";
import type { Proof } from "./receipts.ts";

const FILE_TOOLS = new Set(["Edit", "Write", "NotebookEdit"]);
const MAX_ITEMS = 500;
const MAX_TEXT = 2000;

export interface ProofWindow {
  /** The session that held the task. */
  session: string;
  /** Hand-off and report times (ISO); events outside are ignored. */
  from: string;
  to: string;
  /** The project folder: a file inside it is shown relative to it. */
  project?: string;
}

function obj(v: unknown): Record<string, unknown> | undefined {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

/** A file path as shown: relative to the project folder when inside it, else as recorded. Pure. */
export function shownPath(file: string, project?: string): string {
  if (project !== undefined && path.isAbsolute(file)) {
    const rel = path.relative(project, file);
    if (rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel)) return rel.split(path.sep).join("/");
  }
  return file;
}

/** The proof of one session in a time window. `exists` tells whether a file is still there. */
export function proofFrom(records: Iterable<JournalRecord>, w: ProofWindow, exists: (file: string) => boolean): Proof {
  const from = Date.parse(w.from);
  const to = Date.parse(w.to);
  const files = new Map<string, string>();
  const commands: Proof["commands"] = [];
  for (const r of records) {
    if (r.source !== "claude-code" || (r.type !== "hook.post-tool-use" && r.type !== "hook.post-tool-use-failure")) continue;
    const at = Date.parse(r.ts);
    const d = obj(r.data);
    if (d === undefined || d["session_id"] !== w.session || !(at >= from && at <= to)) continue;
    const input = obj(d["tool_input"]);
    const tool = d["tool_name"];
    const ok = r.type === "hook.post-tool-use";
    if (ok && typeof tool === "string" && FILE_TOOLS.has(tool)) {
      const file = input?.["file_path"] ?? input?.["notebook_path"];
      if (typeof file === "string" && file !== "" && files.size < MAX_ITEMS) files.set(file, shownPath(file, w.project).slice(0, MAX_TEXT));
    } else if (tool === "Bash" && typeof input?.["command"] === "string" && commands.length < MAX_ITEMS) {
      commands.push({ command: input["command"].slice(0, MAX_TEXT), ok });
    }
  }
  return { files: [...files].map(([full, shown]) => ({ path: shown, exists: exists(full) })), commands };
}
