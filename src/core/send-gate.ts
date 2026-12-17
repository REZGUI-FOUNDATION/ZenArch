// The send gate applied to chat turns (task P4-030, design docs/design/P4-004-sensitivity.md).
// Each turn's text is labelled by rule (sensitivity-rules.ts) and checked against the destination.
// A held turn keeps its role; its text is replaced by a placeholder and image parts are dropped.
// The caller audits each held turn (`send.held`) with the level and reason, never the content.
// gateText() does the same for one text: MCP tool results and channel messages (P4-032).
import { AuditLog } from "./audit.ts";
import type { ChatTurn, ContentPart } from "./local-model-client.ts";
import { type ContentKind, labelText } from "./sensitivity-rules.ts";
import { type Destination, gate, heldText, type Label } from "./sensitivity.ts";

export interface HeldTurn { index: number; label: Label; reason: string }

const textOf = (content: ChatTurn["content"]): string =>
  typeof content === "string" ? content : content.filter((p): p is Extract<ContentPart, { type: "text" }> => p.type === "text").map((p) => p.text).join("\n");

/** The turns as they may be sent to `destination`, and the turns that were held. Pure. */
export function gateTurns(turns: readonly ChatTurn[], destination: Destination): { turns: ChatTurn[]; held: HeldTurn[] } {
  const held: HeldTurn[] = [];
  const out = turns.map((turn, index): ChatTurn => {
    const label = labelText(textOf(turn.content), "chat");
    const result = gate(label, destination);
    if (result.action === "send") return turn;
    held.push({ index, label, reason: result.reason });
    return { role: turn.role, content: heldText(label) };
  });
  return { turns: out, held };
}

/** One text on its way to `destination`: as is, or the placeholder with what was held. Pure. */
export function gateText(text: string, kind: ContentKind, destination: Destination): { text: string; held?: { label: Label; reason: string } } {
  const label = labelText(text, kind);
  const result = gate(label, destination);
  return result.action === "send" ? { text } : { text: heldText(label), held: { label, reason: result.reason } };
}

/** Audit one hold: the level and reason (secret kinds), never the content. A broken audit never stops the send path. */
export function auditHeld(home: string, destination: Destination, held: { label: Label }, detail: Record<string, unknown> = {}, at?: Date): void {
  try {
    new AuditLog(home).append({ actor: "zenarch", action: "send.held", target: destination.id, detail: { level: held.label.level, reason: held.label.reason, ...detail } }, at === undefined ? {} : { at });
  } catch {
    // silent: the hold already happened; only its record is lost.
  }
}
