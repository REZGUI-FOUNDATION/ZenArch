// Types for handbook.mjs.
export function PAGES(): Record<string, string>;
export function stale(read?: (name: string) => string): string[];
