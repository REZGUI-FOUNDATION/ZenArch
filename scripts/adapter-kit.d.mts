// Types for adapter-kit.mjs.
export type CheckResult = { check: string; status: "pass" | "fail" | "no-fixture"; note: string };
export type KitResult = { id: string; manifest: unknown; checks: CheckResult[]; allowed: "compatible" | "experimental" };
export type LiveFeature = { id: string; state: string; date?: string; evidence?: string };
export const SHIPPED: { id: string; manifest: unknown }[];
export function allowedLevel(checks: readonly CheckResult[]): "compatible" | "experimental";
export function runKit(shipped?: unknown[]): Promise<KitResult[]>;
export function liveChecks(read?: () => string): Map<string, LiveFeature>;
export function problems(results: readonly KitResult[], live?: Map<string, LiveFeature>): string[];
export function report(results: readonly KitResult[]): string;
