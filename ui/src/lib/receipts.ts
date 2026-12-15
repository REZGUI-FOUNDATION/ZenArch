// The receipt panel of a task (P3-062): the claim, then the proof, then the effect and the undo.
// Types mirror src/core/receipts.ts; the claim is the lead's untrusted text and is only ever shown escaped.

export interface ReceiptView {
  id: string;
  task?: string;
  claim?: { summary: string; report?: string };
  proof: { files: { path: string; exists: boolean }[]; commands: { command: string; ok: boolean }[]; diff?: { from: string; to: string } };
  effect: string;
  undo: string;
  at: string;
}

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const str = (v: unknown): v is string => typeof v === "string";

/** The receipts the server sent, without the broken ones. Pure. */
export function parseReceipts(v: unknown): ReceiptView[] {
  const list = obj(v)?.["receipts"];
  if (!Array.isArray(list)) return [];
  return list.filter((r): r is ReceiptView => {
    const o = obj(r);
    const p = obj(o?.["proof"]);
    return o !== undefined && p !== undefined && str(o["id"]) && str(o["effect"]) && str(o["undo"]) && str(o["at"]) && Array.isArray(p["files"]) && Array.isArray(p["commands"]);
  });
}

export interface ProofLine {
  kind: "file" | "command" | "diff";
  text: string;
  /** "ok" for a file that exists or a command that succeeded; "gone" or "failed" otherwise. */
  mark: "ok" | "gone" | "failed";
}

/** The proof as lines, in a fixed order: the commit range, the files, then the commands. Pure. */
export function proofLines(p: ReceiptView["proof"]): ProofLine[] {
  const out: ProofLine[] = [];
  if (p.diff !== undefined) out.push({ kind: "diff", text: `${p.diff.from.slice(0, 12)}..${p.diff.to.slice(0, 12)}`, mark: "ok" });
  for (const f of p.files) out.push({ kind: "file", text: f.path, mark: f.exists ? "ok" : "gone" });
  for (const c of p.commands) out.push({ kind: "command", text: c.command, mark: c.ok ? "ok" : "failed" });
  return out;
}

/** True when the undo is a line to copy, false for "none". Pure. */
export const hasUndo = (undo: string): boolean => undo.trim() !== "" && undo.trim() !== "none";

export async function fetchReceipts(task: string): Promise<ReceiptView[] | undefined> {
  try {
    const r = await fetch(`/api/tasks/receipts?task=${encodeURIComponent(task)}`, { headers: { accept: "application/json" } });
    return r.ok ? parseReceipts(await r.json()) : undefined;
  } catch {
    return undefined;
  }
}
