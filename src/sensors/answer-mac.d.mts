// Types for answer-mac.mjs (the answer proof itself is plain JavaScript with no dependencies).
export function keyFile(home: string): string;
export function answerMac(key: string, id: string, behavior: string, message?: string): string;
export function macMatches(key: string | undefined, id: string, behavior: unknown, message: unknown, mac: unknown): boolean;
export function readKey(home: string): string | undefined;
export function newKey(home: string): string;
