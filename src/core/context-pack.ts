// The context pack (P7-061, P7-064): what moves from one level or tool to the next, built only from
// ZenArch's own records, in this order: the brief, the hand-over brief, the receipts (newest first) and the
// last report of each level. Nothing else: no journal lines, no transcript, no file contents. Each section is
// labelled by rule and passed through the send gate for the pack's destination: a held section is replaced
// by the placeholder, and the caller audits each hold (`send.held`) with the level and reason, never the
// content. At most 64 KiB and 50 receipts: past it, the oldest receipts go first and a line says how many.
// Built on demand, never stored. Pure.
import type { Receipt } from "./receipts.ts";
import { labelText } from "./sensitivity-rules.ts";
import { gate, heldText, highest } from "./sensitivity.ts";
import type { Destination, Label } from "./sensitivity.ts";

export const MAX_PACK = 64 * 1024;
export const MAX_PACK_RECEIPTS = 50;

export interface PackParts {
  brief: string;
  handOver?: string;
  receipts?: readonly Receipt[];
  reports?: readonly { level: number; task: string; text: string }[];
}
export interface HeldPart { section: string; label: Label; reason: string }
export interface Pack { text: string; label: Label; held: HeldPart[]; left: number }

const bytes = (s: string): number => Buffer.byteLength(s, "utf8");

/** One receipt as plain lines: the claim and the proof apart, the effect and the undo line. */
export function receiptText(r: Receipt): string {
  const lines = [`### Receipt ${r.id} (${r.action}, ${r.at})`];
  if (r.claim !== undefined) lines.push(`Claim (the lead's words, not proof): ${r.claim.summary}`);
  const files = r.proof.files.map((f) => `${f.path}${f.exists ? "" : " (gone)"}`);
  const commands = r.proof.commands.map((c) => `${c.command} (${c.ok ? "ok" : "failed"})`);
  lines.push(`Proof, files: ${files.length === 0 ? "none" : files.join(", ")}`);
  lines.push(`Proof, commands: ${commands.length === 0 ? "none" : commands.join(", ")}`);
  if (r.proof.diff !== undefined) lines.push(`Proof, commits: ${r.proof.diff.from}..${r.proof.diff.to}`);
  lines.push(`Effect: ${r.effect}`, `Undo: ${r.undo}`);
  return lines.join("\n");
}

interface Section { name: string; text: string; label: Label; held?: HeldPart }

/** The pack for `destination`. Same parts, same text. */
export function buildPack(parts: PackParts, destination: Destination): Pack {
  const section = (name: string, body: string): Section => {
    const label = labelText(body, "chat");
    const result = gate(label, destination);
    return result.action === "send" ? { name, text: body, label } : { name, text: heldText(label), label, held: { section: name, label, reason: result.reason } };
  };
  const head = [section("brief", parts.brief)];
  if (parts.handOver !== undefined) head.push(section("hand-over", parts.handOver));
  const tail = (parts.reports ?? []).map((r) => ({ ...section(`report ${r.task}`, r.text), title: `Report of level ${r.level} (${r.task})` }));
  const all = [...(parts.receipts ?? [])].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  let kept = all.slice(0, MAX_PACK_RECEIPTS).map((r) => section(`receipt ${r.id}`, receiptText(r)));
  const join = (): string => {
    const body = [`## Brief\n${head[0]!.text}`, ...head.slice(1).map((h) => `## Hand-over\n${h.text}`)];
    if (kept.length > 0) body.push(`## Receipts, newest first\n${kept.map((k) => k.text).join("\n\n")}`);
    body.push(...tail.map((t) => `## ${t.title}\n${t.text}`));
    const left = all.length - kept.length;
    if (left > 0) body.push(`(${left} older receipt${left === 1 ? "" : "s"} left out)`);
    return body.join("\n\n") + "\n";
  };
  let text = join();
  while (bytes(text) > MAX_PACK && kept.length > 0) {
    kept = kept.slice(0, -1);
    text = join();
  }
  if (bytes(text) > MAX_PACK) text = Buffer.from(text, "utf8").subarray(0, MAX_PACK - 40).toString("utf8").replace(/\uFFFD+$/, "") + "\n(cut at the size limit)\n";
  const used = [...head, ...kept, ...tail];
  return { text, label: highest(used.map((x) => x.label)), held: used.flatMap((x) => (x.held === undefined ? [] : [x.held])), left: all.length - kept.length };
}
