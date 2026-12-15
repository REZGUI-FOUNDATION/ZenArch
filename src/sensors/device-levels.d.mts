// Types for device-levels.mjs (plain JavaScript with no dependencies).
export interface DeviceLevel { level: "L3" | "L4"; kind: "device-action"; why: string }
export const SAFETY_KINDS: readonly string[];
export const MOTION_KINDS: readonly string[];
export const SAFETY_WORDS: readonly string[];
export function deviceLevel(device: { kind?: unknown } | undefined, capability: { name?: unknown; safety?: unknown } | undefined): DeviceLevel;
