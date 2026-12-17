// Receipts of a task (P3-062, design P3-008): the lead's claim and ZenArch's proof, kept apart, then the
// effect and the undo line. The undo line is text to copy; ZenArch never runs it.
export interface ReceiptView {
  id: string;
  action: string;
  claim?: { summary: string; report?: string };
  proof: { files: { path: string; exists: boolean }[]; commands: { command: string; ok: boolean }[]; diff?: { from: string; to: string } };
  effect: string;
  undo: string;
  at: string;
}

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

function isReceipt(v: unknown): v is ReceiptView {
  const r = obj(v);
  const p = obj(r?.["proof"]);
  if (r === undefined || p === undefined) return false;
  const claim = r["claim"] === undefined || typeof obj(r["claim"])?.["summary"] === "string";
  const files = Array.isArray(p["files"]) && p["files"].every((f) => typeof obj(f)?.["path"] === "string" && typeof obj(f)?.["exists"] === "boolean");
  const commands = Array.isArray(p["commands"]) && p["commands"].every((c) => typeof obj(c)?.["command"] === "string" && typeof obj(c)?.["ok"] === "boolean");
  return claim && files && commands && ["id", "action", "effect", "undo", "at"].every((k) => typeof r[k] === "string");
}

/** The receipts the server sent, without the broken ones, newest first. Pure. */
export function parseReceipts(v: unknown): ReceiptView[] {
  const list = obj(v)?.["receipts"];
  return Array.isArray(list) ? list.filter(isReceipt).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)) : [];
}

/** True when the proof holds nothing (no file, no command, no commit range). Pure. */
export const emptyProof = (p: ReceiptView["proof"]): boolean => p.files.length === 0 && p.commands.length === 0 && p.diff === undefined;

export async function fetchReceipts(task: string, doFetch: typeof fetch = fetch): Promise<ReceiptView[] | undefined> {
  try {
    const res = await doFetch(`/api/tasks/receipts?task=${encodeURIComponent(task)}`, { cache: "no-store", credentials: "same-origin" });
    return res.ok ? parseReceipts(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}
