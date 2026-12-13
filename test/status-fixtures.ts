// Shared by the golden tests: read the redacted status fixtures.
import { readdirSync, readFileSync } from "node:fs";

import type { JournalRecord } from "../src/core/journal.ts";

const DIR = new URL("./fixtures/status/", import.meta.url);

export function readFixture(name: string): JournalRecord[] {
  return readFileSync(new URL(name, DIR), "utf8").split("\n").filter((l) => l.trim() !== "").map((l) => JSON.parse(l) as JournalRecord);
}

export const FIXTURES = readdirSync(DIR).filter((f) => f.endsWith(".jsonl")).sort();
