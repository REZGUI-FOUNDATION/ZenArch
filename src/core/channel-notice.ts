// The notice a paired chat gets, and the short decision references (task P6-029,
// design docs/design/P6-020-chat-channel.md, "What a message may carry"). Pure: no I/O.
// A reference is 6 capital letters, derived from the decision id, unique among the decisions
// that wait. Each title passes the send gate for the channel; above its ceiling it is held back.
import { createHash } from "node:crypto";
import { gateText } from "./send-gate.ts";
import type { Destination, Label } from "./sensitivity.ts";

export const REF_LENGTH = 6;
export const MAX_TITLE = 80;
const REF = /^[A-Z]{6}$/;

function letters(seed: string): string {
  const bytes = createHash("sha256").update(seed).digest();
  let out = "";
  for (let i = 0; i < REF_LENGTH; i++) out += String.fromCharCode(65 + (bytes[i]! % 26));
  return out;
}

/** The reference of each waiting decision id, in the order given. The same id keeps its reference
 *  while no earlier id takes it; on a clash the next seed is tried, so every reference is unique. */
export function decisionRefs(ids: readonly string[]): Map<string, string> {
  const refs = new Map<string, string>();
  const taken = new Set<string>();
  for (const id of ids) {
    if (refs.has(id)) continue;
    let ref = letters(id);
    for (let n = 1; taken.has(ref); n++) ref = letters(`${id}#${n}`);
    taken.add(ref);
    refs.set(id, ref);
  }
  return refs;
}

/** The decision id a typed reference points at, case and spaces ignored; undefined when none waits. */
export function decisionForRef(refs: ReadonlyMap<string, string>, typed: string): string | undefined {
  const ref = typed.trim().toUpperCase();
  if (!REF.test(ref)) return undefined;
  for (const [id, r] of refs) if (r === ref) return id;
  return undefined;
}

export interface NoticeItem { ref: string; title: string }
export interface Notice { text: string; held: Label[] }

/** One line for the title: control characters become spaces, cut at MAX_TITLE characters. */
export function oneLine(title: string): string {
  const flat = title.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  const chars = [...flat];
  return chars.length > MAX_TITLE ? `${chars.slice(0, MAX_TITLE - 1).join("")}…` : flat;
}

/** The notice for `count` waiting decisions, with a line for each new one. A title above the
 *  channel's ceiling is replaced by the held-back text; the caller audits each held label. */
export function noticeText(count: number, items: readonly NoticeItem[], destination: Destination): Notice {
  const held: Label[] = [];
  const lines = [`ZenArch needs you: ${count} waiting`];
  for (const item of items) {
    const gated = gateText(oneLine(item.title), "status", destination);
    if (gated.held) held.push(gated.held.label);
    lines.push(`${item.ref}: ${gated.text}`);
  }
  if (items.length > 0) lines.push("Reply: allow REF, or deny REF reason");
  return { text: lines.join("\n"), held };
}
