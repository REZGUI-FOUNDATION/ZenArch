// The ACP agents the human allows ZenArch to start (task P5-029, board 15/12/2026, Q11;
// design docs/design/P5-002-acp-adapter.md). One control document, <home>/control/acp-agents.json.
// Only the human edits it; a change from any other source is refused and audited. An entry is a command
// and its arguments, run without a shell. Claude is never run through ACP: its ACP route uses the Agent
// SDK, refused by AGENTS.md rule 4, so an entry that names Claude's command or its ACP adapter is refused.
import path from "node:path";
import { z } from "zod";

import { AuditLog } from "../../core/audit.ts";
import { readDoc, type Source, writeDoc } from "../../core/control.ts";

export const ACP_AGENTS_DOC = "acp-agents";
const Arg = z.string().min(1).max(200);
const Entry = z.object({ name: z.string().trim().min(1).max(60).regex(/^[\w .-]+$/), command: Arg, args: z.array(Arg).max(20).default([]) }).strict();
const Doc = z.object({ v: z.literal(1), agents: z.array(Entry).max(50) });
export type AcpAgent = z.infer<typeof Entry>;
type DocValue = z.infer<typeof Doc>;

export class AcpAgentRefused extends Error {
  override name = "AcpAgentRefused";
}

/** Why an entry may never be started, or undefined. Pure. */
export function refusedEntry(entry: { command: string; args: readonly string[] }): string | undefined {
  const base = path.basename(entry.command.replaceAll("\\", "/")).toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/, "");
  if (base === "claude" || base.startsWith("claude-")) return "Claude is never run through ACP (AGENTS.md rule 4)";
  if ([entry.command, ...entry.args].some((a) => /claude-(code|agent)-acp|claude-agent-sdk/i.test(a))) return "Claude's ACP adapter uses the Agent SDK, refused by AGENTS.md rule 4";
  return undefined;
}

/** The allowed agents; none when the file is missing. A damaged file throws: nothing is guessed. */
export function readAcpAgents(home: string): AcpAgent[] {
  const raw = readDoc(home, ACP_AGENTS_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error(`the ACP agent list is damaged: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return parsed.data.agents;
}

/** Replace the list. Only the human may; every change and refusal is audited. */
export function saveAcpAgents(home: string, source: Source, agents: unknown, now: Date = new Date()): AcpAgent[] {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "acp.agents.refused", detail: { reason: "only the human edits the ACP agent list" } }, { at: now });
    throw new AcpAgentRefused(`only the human edits the ACP agent list, not ${source.kind}`);
  }
  const parsed = Doc.shape.agents.safeParse(agents);
  if (!parsed.success) throw new Error(`invalid ACP agents: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  for (const a of parsed.data) {
    const why = refusedEntry(a);
    if (why !== undefined) throw new AcpAgentRefused(`${a.name}: ${why}`);
  }
  if (new Set(parsed.data.map((a) => a.name)).size !== parsed.data.length) throw new Error("invalid ACP agents: two entries have the same name");
  const before = readAcpAgents(home);
  const doc: DocValue = { v: 1, agents: parsed.data };
  writeDoc(home, ACP_AGENTS_DOC, doc);
  const line = (a: AcpAgent) => [a.name, a.command, ...a.args].join(" ");
  audit.append({ actor: who, action: "acp.agents.change", detail: { before: before.map(line), after: parsed.data.map(line) } }, { at: now });
  return parsed.data;
}
