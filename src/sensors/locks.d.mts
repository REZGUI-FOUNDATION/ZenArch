// Types for locks.mjs (the sensor itself is plain JavaScript with no dependencies).

export interface Lock { path: string; holder: string; taken: string; until: string }
export type LockState = "free" | "mine" | "expired" | "held";
export type TakeResult = { ok: true; renewed: boolean; lock: Lock | undefined } | { ok: false; lock: Lock | undefined };

export const LEASE_MS: number;
export function lockDir(home: string): string;
export function lockKey(filePath: string, platform?: NodeJS.Platform): string;
export function lockName(filePath: string, platform?: NodeJS.Platform): string;
export function parseLock(text: string): Lock | undefined;
export function lockState(lock: Lock | undefined, holder: string, now: Date): LockState;
export function takeLock(home: string, filePath: string, holder: string, now?: Date): TakeResult;
export function releaseLock(home: string, filePath: string, holder?: string): boolean;
export function listLocks(home: string, now?: Date): Lock[];
