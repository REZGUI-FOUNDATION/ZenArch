// Types for runs-later.mjs (plain JavaScript with no dependencies).
export const RUNS_LATER: readonly { name: string; why: string }[];
export function runsLater(file: string): boolean;
