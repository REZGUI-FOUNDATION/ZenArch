// Types for silent-catch.mjs (plain JavaScript with no dependencies).
export function mask(text: string): string;
export interface Finding { line: number; why: string; reasoned: boolean }
export function scan(text: string): Finding[];
export function scanAll(read?: (file: string) => string, list?: string[]): Record<string, Finding[]>;
export function judge(all: Record<string, Finding[]>, allow: Record<string, number>): string[];
