// Fetch the agent register (P3-028) from GET /api/agents.
// Several panels ask for it at the same moment (Command, the chat dock, Sessions): one request per version is shared, so a
// weak PC reads the day's journal once per report, not once per panel.
import { useEffect, useState } from "react";
import { readOffered } from "../lib/offered.ts";
import type { RegisterRow } from "../lib/register.ts";

type Rows = Map<string, RegisterRow>;
let shared: { version: string; rows: Promise<Rows> } | undefined;

function load(version: string): Promise<Rows> {
  if (shared?.version === version) return shared.rows;
  const rows = readOffered("/api/agents")
    .then((r) => (r.ok ? (r.json() as Promise<{ agents: RegisterRow[] }>) : Promise.reject(new Error(String(r.status)))))
    .then((v) => new Map(v.agents.map((a) => [a.id, a])));
  shared = { version, rows };
  // silent: a failed answer is not kept, so the next panel or report asks again; the panel shows its own empty state
  rows.catch(() => { if (shared?.rows === rows) shared = undefined; });
  return rows;
}

/** The register rows by id, fetched again when `version` changes; empty until the first answer or on error. */
export function useRegister(version: string): Rows {
  const [rows, setRows] = useState<Rows>(new Map());
  useEffect(() => {
    let alive = true;
    // silent: an unreadable register leaves the rows as they were; the live stream shows the server's own faults
    load(version).then((v) => alive && setRows(v), () => undefined);
    return () => { alive = false; };
  }, [version]);
  return rows;
}
