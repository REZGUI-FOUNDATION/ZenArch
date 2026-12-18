// The pieces every adapter case of the kit shares (P6-154): the check names, a result, and the secret probe.
import { redact } from "../../src/sensors/secrets.mjs";

export const CHECKS = ["sessions", "events", "cut", "repeat", "states", "secret", "decision"] as const;
export type CheckId = (typeof CHECKS)[number];
export type Status = "pass" | "fail" | "no-fixture";
export interface Check { check: CheckId; status: Status; note: string }
export interface AdapterCase { id: string; run: () => Promise<Check[]> }

/** A token that the scanner knows, built in pieces so no scanner finds it in this file. */
export const PROBE = `ghp_${"A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8"}`;

/** The scanner of the project must know the probe, or the secret check would prove nothing. */
export const probeIsSecret = (): boolean => Object.keys(redact(`key ${PROBE}`).found).length > 0;

/** True when the probe, a token the scanner knows, is still in the value. A `[REDACTED:...]` mark in its place is not a leak. */
export const leaks = (value: unknown): boolean => (typeof value === "string" ? value : JSON.stringify(value)).includes(PROBE);

export function must(ok: boolean, why: string): void {
  if (!ok) throw new Error(why);
}

/** Run one check: a thrown error is a fail with its message; the returned text is the note of a pass. */
export async function check(id: CheckId, fn: () => string | Promise<string>): Promise<Check> {
  try {
    return { check: id, status: "pass", note: await fn() };
  } catch (error) {
    return { check: id, status: "fail", note: (error instanceof Error ? error.message : String(error)).slice(0, 200) };
  }
}

export const noFixture = (id: CheckId, note: string): Check => ({ check: id, status: "no-fixture", note });

/** Read a JSON file under test/ (a fixture). */
export async function fixture<T>(rel: string): Promise<T> {
  const { readFileSync } = await import("node:fs");
  return JSON.parse(readFileSync(new URL(`../../test/${rel}`, import.meta.url), "utf8")) as T;
}
