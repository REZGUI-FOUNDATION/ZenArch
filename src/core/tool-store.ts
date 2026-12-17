// What ZenArch keeps about the tools it found (P6-144): the results the person hid, and the address a tool was
// connected at. One control document, <home>/control/tools.json. Ids and loopback addresses only: no key, no name of a
// company, no path. A damaged file is read as empty and replaced at the next write.
import { z } from "zod";
import { readDoc, writeDoc } from "./control.ts";

export const TOOLS_DOC = "tools";
const Doc = z.object({ v: z.literal(1), hidden: z.array(z.string().max(40)).max(100), addresses: z.record(z.string().max(40), z.string().max(200)) });
export type ToolsDoc = z.infer<typeof Doc>;

export function readTools(home: string): ToolsDoc {
  try {
    const parsed = Doc.safeParse(readDoc(home, TOOLS_DOC));
    if (parsed.success) return parsed.data;
  } catch {
    // silent: a damaged or unreadable file is read as empty; the next write replaces it
  }
  return { v: 1, hidden: [], addresses: {} };
}

export function hideTool(home: string, id: string, hidden: boolean): ToolsDoc {
  const doc = readTools(home);
  const next: ToolsDoc = { ...doc, hidden: hidden ? [...new Set([...doc.hidden, id])] : doc.hidden.filter((h) => h !== id) };
  writeDoc(home, TOOLS_DOC, next);
  return next;
}

export function saveToolAddress(home: string, id: string, address: string): void {
  const doc = readTools(home);
  const next: ToolsDoc = { ...doc, addresses: { ...doc.addresses, [id]: address } };
  writeDoc(home, TOOLS_DOC, next);
}
