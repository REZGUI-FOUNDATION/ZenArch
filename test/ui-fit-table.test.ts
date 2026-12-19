import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../ui/src/styles.css", import.meta.url), "utf8");
const head = (file: string, cols: string): string[] => {
  const src = readFileSync(new URL(`../ui/src/components/${file}`, import.meta.url), "utf8");
  const m = new RegExp(`\\(\\[(${cols})\\] as Key\\[\\]\\)`).exec(src.replace(/\s+/g, " "));
  return m === null ? [] : m[1]!.split(",").map((x) => x.trim().replace(/"/g, ""));
};

// The CSS folds columns by their place (nth-child). If a column moves, the wrong one folds: this test ties the two (P6-163).
test("the columns that fold in a narrow page are the ones meant", () => {
  const s = head("Sessions.tsx", '"col\\.status"[^\\]]*');
  assert.deepEqual([5, 6, 7, 8, 10].map((i) => s[i - 1]), ["col.prompts", "col.tools", "col.failed", "col.files", "col.cost"]);
  assert.equal(s[3], "col.model");
  const a = head("Agents.tsx", '"col\\.status"[^\\]]*');
  assert.deepEqual([4, 5, 6, 7, 10].map((i) => a[i - 1]), ["col.native", "col.issues", "col.runs", "col.queue", "col.error"]);
  assert.equal(a[8], "record.col");
  assert.match(css, /\[data-cols="sessions"\] :is\(th, td\):is\(:nth-child\(5\), :nth-child\(6\), :nth-child\(7\), :nth-child\(8\), :nth-child\(10\)\)/);
  assert.match(css, /\[data-cols="agents"\] :is\(th, td\):is\(:nth-child\(4\), :nth-child\(5\), :nth-child\(6\), :nth-child\(7\), :nth-child\(10\)\)/);
});
