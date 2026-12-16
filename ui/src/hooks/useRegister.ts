// Fetch the agent register (P3-028) from GET /api/agents.
import { useEffect, useState } from "react";
import { readOffered } from "../lib/offered.ts";
import type { RegisterRow } from "../lib/register.ts";

/** The register rows by id, fetched again when `version` changes; empty until the first answer or on error. */
export function useRegister(version: string): Map<string, RegisterRow> {
  const [rows, setRows] = useState<Map<string, RegisterRow>>(new Map());
  useEffect(() => {
    let alive = true;
    readOffered("/api/agents")
      .then((r) => (r.ok ? (r.json() as Promise<{ agents: RegisterRow[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((v) => alive && setRows(new Map(v.agents.map((a) => [a.id, a]))), () => undefined);
    return () => { alive = false; };
  }, [version]);
  return rows;
}
