// Types for replace-file.mjs (plain JavaScript with no dependencies).
export const REPLACE_WAIT_MS: number;
export function replaceFile(temp: string, file: string, deps?: { rename?: (from: string, to: string) => void; platform?: string }): void;
