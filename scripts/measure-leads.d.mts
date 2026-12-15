// Types for measure-leads.mjs (the script itself is plain JavaScript with no dependencies).
export interface ProcRow { pid: number; rssMB: number; cpu: number; args: string }
export function parsePs(text: string): ProcRow[];
export function parseWinCsv(text: string): ProcRow[];
export function classify(rows: ProcRow[], name?: string): { zenarch: ProcRow[]; sessions: ProcRow[] };
