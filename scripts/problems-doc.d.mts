// Types for problems-doc.mjs.
export function render(rows?: readonly (readonly string[])[]): string;
export function isCurrent(read?: () => string): boolean;
export const BUTTON: Record<string, string>;
