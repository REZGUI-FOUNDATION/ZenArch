// Task P6-065: sort a capture into a project; suggestions by a host rule, then the newest opened folder.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { addCaptureRule, listCaptureRules, removeCaptureRule, SortRefused, sortCapture, suggestProject } from "../src/core/capture-sort.ts";
import { readCapture, saveCaptureLink } from "../src/core/captures.ts";
import { saveFolder } from "../src/core/launch.ts";

const home = () => mkdtempSync(path.join(tmpdir(), "zenarch-capture-sort-"));
const human = { kind: "human" as const };
const agent = { kind: "agent" as const, id: "s1" };
const at = (m: number) => new Date(Date.UTC(2026, 11, 16, 9, m));
const audit = (h: string) => readdirSync(path.join(h, "audit")).map((f) => readFileSync(path.join(h, "audit", f), "utf8")).join("");
const status = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof SortRefused ? e.status : -1;
  }
  return 0;
};

describe("capture rules", () => {
  it("adds, replaces and removes a rule by host name, human only, audited", () => {
    const h = home();
    assert.deepEqual(listCaptureRules(h), []);
    addCaptureRule(h, human, "Docs.Example.org.", "/work/site", at(1));
    addCaptureRule(h, human, "docs.example.org", "/work/docs", at(2));
    assert.deepEqual(listCaptureRules(h), [{ domain: "docs.example.org", project: "/work/docs" }]);
    assert.equal(status(() => addCaptureRule(h, agent, "a.org", "/x", at(3))), 403);
    assert.equal(status(() => addCaptureRule(h, human, "not a host", "/x", at(4))), 400);
    assert.equal(status(() => addCaptureRule(h, human, "a.org", "two\nlines", at(5))), 400);
    assert.equal(status(() => removeCaptureRule(h, human, "none.org", at(6))), 404);
    assert.deepEqual(removeCaptureRule(h, human, "DOCS.example.org", at(7)), []);
    const log = audit(h);
    assert.ok(log.includes('"capture.rule.add"') && log.includes('"capture.rule.remove"') && log.includes('"policy.refused"'));
  });
});

describe("suggestions", () => {
  it("a host rule first, the longest match winning, then the newest opened folder, then none", () => {
    const h = home();
    const link = saveCaptureLink(h, "https://blog.docs.example.org/post", undefined, "pc", at(0));
    const other = saveCaptureLink(h, "https://elsewhere.net/", undefined, "pc", at(0));
    assert.equal(suggestProject(h, link), undefined);
    const opened = path.join(h, "opened");
    mkdirSync(opened);
    saveFolder(h, opened);
    assert.deepEqual(suggestProject(h, other), { project: opened, why: "last-opened" });
    addCaptureRule(h, human, "example.org", "/work/all", at(1));
    addCaptureRule(h, human, "docs.example.org", "/work/docs", at(2));
    assert.deepEqual(suggestProject(h, link), { project: "/work/docs", why: "rule" });
    assert.deepEqual(suggestProject(h, other), { project: opened, why: "last-opened" });
  });
});

describe("sorting", () => {
  it("puts a capture in a project, moves it, takes it out; human only; unknown is 404", () => {
    const h = home();
    const c = saveCaptureLink(h, "https://example.org/", "later", "pc", at(0));
    assert.equal(sortCapture(h, human, c.id, "/work/a", at(1)).project, "/work/a");
    assert.equal(readCapture(h, c.id)?.project, "/work/a");
    sortCapture(h, human, c.id, "/work/b", at(2));
    assert.equal(readCapture(h, c.id)?.project, "/work/b");
    assert.equal(sortCapture(h, human, c.id, null, at(3)).project, undefined);
    assert.equal(readCapture(h, c.id)?.project, undefined);
    assert.equal(status(() => sortCapture(h, agent, c.id, "/work/a", at(4))), 403);
    assert.equal(status(() => sortCapture(h, human, "00000000-0000-4000-8000-000000000000", "/x", at(5))), 404);
    assert.equal(status(() => sortCapture(h, human, c.id, 5, at(6))), 400);
    assert.equal(readCapture(h, c.id)?.note, "later");
    assert.equal((audit(h).match(/"capture\.sort"/g) ?? []).length, 3);
  });
});
