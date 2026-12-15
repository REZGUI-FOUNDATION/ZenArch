// The saved Daily Review (P2-083): `<home>/reviews/<local day>.md`, owner-only. It is written once, at the first
// opening of the day, so the file keeps what the human saw that morning; later views are built fresh.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolveInside } from "./paths.ts";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Save the Markdown of `day` when it is not saved yet. Returns true when this call wrote it. */
export function saveReviewOnce(home: string, day: string, markdown: string): boolean {
  if (!DAY.test(day)) throw new Error("day is YYYY-MM-DD");
  const file = resolveInside(home, `reviews/${day}.md`);
  if (existsSync(file)) return false;
  mkdirSync(resolveInside(home, "reviews"), { recursive: true, mode: 0o700 });
  try {
    writeFileSync(file, markdown, { mode: 0o600, flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw e;
  }
  return true;
}
