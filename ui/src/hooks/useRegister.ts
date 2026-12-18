// Fetch the agent register (P3-028) from GET /api/agents.
// Several panels ask for it at the same moment (Command, the chat dock, Sessions): one request per version is shared, so a
// weak PC reads the day's journal once per report, not once per panel.
import { useEffect, useState } from "react";
import { readOffered } from "../lib/offered.ts";
import { parseRoles } from "../lib/register.ts";
import type { RegisterRow, RoleRecord } from "../lib/register.ts";

export interface RegisterView { rows: Map<string, RegisterRow>; roles: RoleRecord[] }
let shared: { version: string; view: Promise<RegisterView> } | undefined;

function load(version: string): Promise<RegisterView> {
  if (shared?.version === version) return shared.view;
  const view = readOffered("/api/agents")
    .then((r) => (r.ok ? (r.json() as Promise<{ agents: RegisterRow[]; roles?: unknown }>) : Promise.reject(new Error(String(r.status)))))
    .then((v): RegisterView => ({ rows: new Map(v.agents.map((a) => [a.id, a])), roles: parseRoles(v.roles) }));
  shared = { version, view };
  // silent: a failed answer is not kept, so the next panel or report asks again; the panel shows its own empty state
  view.catch(() => { if (shared?.view === view) shared = undefined; });
  return view;
}

const EMPTY: RegisterView = { rows: new Map(), roles: [] };

/** The register rows by id and the facts by role, fetched again when `version` changes; empty until the first answer or on error. */
export function useRegisterView(version: string): RegisterView {
  const [view, setView] = useState<RegisterView>(EMPTY);
  useEffect(() => {
    let alive = true;
    // silent: an unreadable register leaves the rows as they were; the live stream shows the server's own faults
    load(version).then((v) => alive && setView(v), () => undefined);
    return () => { alive = false; };
  }, [version]);
  return view;
}

/** The register rows by id. */
export function useRegister(version: string): Map<string, RegisterRow> {
  return useRegisterView(version).rows;
}
