import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseManifest } from "../src/core/manifest.ts";
import { labelOfPlugin, labelText, labelTexts } from "../src/core/sensitivity-rules.ts";

// Built at run time so no key-shaped string sits in the repository.
const fakeKey = ["sk", "ant", "y".repeat(32)].join("-");

describe("sensitivity labels from rules (P4-029)", () => {
  it("a secret-scanner hit is S3 and the reason never holds the secret", () => {
    const label = labelText(`use ${fakeKey} please`, "status");
    assert.deepEqual(label, { level: "S3", reason: "secret: anthropic-key" });
    assert.ok(!JSON.stringify(label).includes(fakeKey));
  });

  it("uploads, file contents and chat text are S2; status is S1", () => {
    assert.equal(labelText("hello", "upload").level, "S2");
    assert.equal(labelText("hello", "file").level, "S2");
    assert.equal(labelText("hello", "chat").level, "S2");
    assert.equal(labelText("3 sessions", "status").level, "S1");
  });

  it("several texts take the highest label", () => {
    assert.equal(labelTexts(["a", `b ${fakeKey}`], "chat").level, "S3");
    assert.equal(labelTexts([], "chat").level, "S2");
  });

  it("a plugin's output carries its declared sensitivity", () => {
    const m = parseManifest({ name: "demo", version: "1.0.0", kind: "automation", sensitivity: "S0" });
    assert.deepEqual(labelOfPlugin(m), { level: "S0", reason: "plugin demo" });
  });
});
