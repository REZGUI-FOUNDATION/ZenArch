// The check ZenArch posts after a connect (P6-128, design P6-125 part 3). Every row comes from a real check or from what
// the handshake just saw, never from the model: a model must not be able to say "all is well" when it is not.
// Pure. `more` is a short plain word or number (no path, no secret).
import type { ChatData } from "../core/chat.ts";
import type { PartState } from "../core/repair/check.ts";
import { areaOf } from "../core/repair/check.ts";

export type CheckRow = ChatData["rows"][number];

export interface CheckInput {
  gateway: { name: string };
  /** The model that answered, and whether it was not the first one tried. */
  model: { id: string; fellBack: boolean; automatic: boolean };
  parts: readonly PartState[];
  /** Claude Code's settings carry the ZenArch sensors. */
  claudeConnected: boolean;
}

const ORDER = { ok: 0, weak: 1, broken: 2 } as const;

/** The worst state of the parts of these areas; undefined when none of them was checked. */
function worst(parts: readonly PartState[], areas: readonly string[]): PartState | undefined {
  return parts.filter((p) => areas.includes(areaOf(p.part))).reduce<PartState | undefined>((w, p) => (w === undefined || ORDER[p.state] > ORDER[w.state] ? p : w), undefined);
}

function rowOf(id: string, found: PartState | undefined, more?: (p: PartState) => string | undefined): CheckRow {
  if (found === undefined) return { id, state: "weak", more: "not checked" };
  const m = found.state === "ok" ? more?.(found) : (found.symptom ?? more?.(found));
  return { id, state: found.state, ...(m === undefined ? {} : { more: m }) };
}

/** The six rows: gateway, model, server, sensors, disk, Claude Code (off and optional when not connected). */
export function checkRows(i: CheckInput): CheckRow[] {
  const free = (p: PartState): string | undefined => (typeof p.evidence["freeMb"] === "number" ? `${p.evidence["freeMb"]} MB free` : undefined);
  return [
    { id: "gateway", state: "ok", more: i.gateway.name },
    { id: "model", state: i.model.fellBack ? "weak" : "ok", more: i.model.fellBack ? `${i.model.id} (the first choice did not answer)` : i.model.automatic ? `automatic (${i.model.id})` : i.model.id },
    rowOf("server", worst(i.parts, ["audit", "control", "index"])),
    rowOf("sensors", worst(i.parts, ["sensors"])),
    rowOf("disk", worst(i.parts, ["disk"]), free),
    i.claudeConnected ? { id: "claude-code", state: "ok" } : { id: "claude-code", state: "off", more: "optional" },
  ];
}

const WORDS: Record<string, string> = { gateway: "gateway", model: "model", server: "server", sensors: "sensors", disk: "disk", "claude-code": "Claude Code" };

/** The same rows as one plain line: what an old reader shows and what a model is told later. */
export function checkText(rows: readonly CheckRow[]): string {
  return `ZenArch check: ${rows.map((r) => `${WORDS[r.id] ?? r.id} ${r.state}${r.more === undefined ? "" : ` (${r.more})`}`).join("; ")}.`;
}
