// The UI mirrors the server's report type (ui/src/lib/api.ts). The type check fails if they drift apart.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sitrep as CoreSitrep } from "../src/core/sitrep.ts";
import type { Sitrep as UiSitrep } from "../ui/src/lib/api.ts";

const toUi = (s: CoreSitrep): UiSitrep => s;
const toCore = (s: UiSitrep): CoreSitrep => s;

test("the UI report type and the core report type are the same shape", () => {
  assert.equal(typeof toUi, "function");
  assert.equal(typeof toCore, "function");
});
