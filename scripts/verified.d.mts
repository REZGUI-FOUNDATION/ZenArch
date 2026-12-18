// Types for verified.mjs.
export type Feature = { id: string; name: string; state: "built" | "tested" | "live"; tests?: string[]; date?: string; evidence?: string; note?: string };
export type Verified = { features: Feature[] };
export const STATES: string[];
export function load(read?: () => string): Verified;
export function problems(data: Verified, exists?: (rel: string) => boolean): string[];
export function counts(data: Verified): number[];
export function render(data?: Verified): string;
export function releaseTable(data?: Verified): string;
export function stale(readJson?: () => string, readMd?: () => string): string[];
