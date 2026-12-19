// Golden tests: fold redacted recordings of the real journal (test/fixtures/status/README.md) and
// compare with the reviewed <name>.expected.json. UPDATE_GOLDEN=1 writes the files instead.

import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, test } from "node:test";

import { DEFAULT_STATUS_OPTIONS, foldStatus } from "../src/core/status.ts";
import { FIXTURES, readFixture } from "./status-fixtures.ts";

const DIR = new URL("./fixtures/status/", import.meta.url);

describe("status golden", () => {
  for (const file of FIXTURES) {
    const records = readFixture(file);
    const last = Date.parse(records[records.length - 1]!.ts);
    test(`${file} folds to the expected rows`, () => {
      const rows = foldStatus(records, new Date(last + 1000));
      const expectedUrl = new URL(file.replace(/\.jsonl$/, ".expected.json"), DIR);
      if (process.env["UPDATE_GOLDEN"] === "1") {
        writeFileSync(expectedUrl, `${JSON.stringify(rows, null, 2)}\n`);
        return;
      }
      assert.deepEqual(rows, JSON.parse(readFileSync(expectedUrl, "utf8")));
    });
    test(`${file}: after the stale limit no row is working`, () => {
      const rows = foldStatus(records, new Date(last + DEFAULT_STATUS_OPTIONS.staleMs + 1000));
      for (const row of rows) {
        assert.notEqual(row.state, "working");
        if (row.state === "stuck") assert.ok(row.stuckReason === "failures" || row.stuckReason === "error");
      }
    });
  }
});
