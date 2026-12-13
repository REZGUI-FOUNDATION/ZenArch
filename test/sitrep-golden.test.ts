// Golden sitrep tests on the redacted status fixtures. The fixtures keep no tool_input, so
// filesChanged is empty here; hand-built tests in sitrep.test.ts cover it. UPDATE_GOLDEN=1 writes the files.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, test } from "node:test";

import { buildSitrep, sitrepMarkdown } from "../src/core/sitrep.ts";
import { FIXTURES, readFixture } from "./status-fixtures.ts";

describe("sitrep golden", () => {
  for (const file of FIXTURES) {
    test(`${file} gives the expected situation report`, () => {
      const records = readFixture(file);
      const from = new Date(records[0]!.ts);
      const to = new Date(Date.parse(records[records.length - 1]!.ts) + 1000);
      const sitrep = buildSitrep(records, { from, to });
      const url = new URL(`./fixtures/status/${file.replace(/\.jsonl$/, ".sitrep.expected.json")}`, import.meta.url);
      if (process.env["UPDATE_GOLDEN"] === "1") {
        writeFileSync(url, `${JSON.stringify(sitrep, null, 2)}\n`);
        return;
      }
      assert.deepEqual(sitrep, JSON.parse(readFileSync(url, "utf8")));
      assert.ok(sitrepMarkdown(sitrep).startsWith("# Situation report"));
    });
  }
});
