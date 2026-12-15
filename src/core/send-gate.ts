// The send gate applied to chat turns (task P4-030, design docs/design/P4-004-sensitivity.md).
// Each turn's text is labelled by rule (sensitivity-rules.ts) and checked against the destination.
// A held turn keeps its role; its text is replaced by a placeholder and image parts are dropped.
// The caller audits each held turn (`send.held`) with the level and reason, never the content.
import type { ChatTurn, ContentPart } from "./local-model-client.ts";
import { labelText } from "./sensitivity-rules.ts";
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
