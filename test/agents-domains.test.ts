import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDomains, parseExecutors } from "../src/core/agents-domains.ts";

const DOMAINS = `# Domains
Who owns what.

| Domain | Scope | Owner | Executors | Reports to | Notes |
|---|---|---|---|---|---|
| Testing | lab | Atlas | Nova, Orion | Atlas | weekly |
| Website | shared | Nova | all | Atlas | |
| Billing | personal | Orion |  | | [TO VERIFY] |
| broken row
|  | lab | x | y | | |
`;

describe("parseDomains (P5-064)", () => {
  it("reads rows, executors as a list or all, and skips broken rows", () => {
    const rows = parseDomains(DOMAINS);
    assert.deepEqual(rows.map((r) => r.domain), ["Testing", "Website", "Billing"]);
    assert.deepEqual(rows[0], { domain: "Testing", scope: "lab", owner: "Atlas", executors: ["Nova", "Orion"], reportsTo: "Atlas", notes: "weekly" });
    assert.equal(rows[1]!.executors, "all");
    assert.deepEqual(rows[2]!.executors, []);
    assert.equal(rows[2]!.notes, "[TO VERIFY]");
  });
  it("accepts ALL in any case and ignores a lone empty item", () => {
    assert.equal(parseExecutors(" All "), "all");
    assert.deepEqual(parseExecutors("a,, b ,"), ["a", "b"]);
    assert.deepEqual(parseExecutors(undefined), []);
  });
  it("works with fewer columns, missing text, no table and a huge text", () => {
    assert.deepEqual(parseDomains("| Domain | Executors |\n|---|---|\n| Ops | a |\n"), [{ domain: "Ops", executors: ["a"] }]);
    assert.deepEqual(parseDomains(undefined), []);
    assert.deepEqual(parseDomains("no table here"), []);
    assert.deepEqual(parseDomains("x".repeat(300 * 1024)), []);
  });
});
