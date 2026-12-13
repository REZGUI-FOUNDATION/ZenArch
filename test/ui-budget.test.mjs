import assert from "node:assert/strict";
import { test } from "node:test";
import { externalRefs, initialScripts } from "../scripts/ui-budget.mjs";

test("initial scripts are module entries and module preloads", () => {
  const html = `<script type="module" crossorigin src="/assets/index-a.js"></script>
<link rel="modulepreload" crossorigin href="/assets/vendor-b.js">
<link rel="stylesheet" href="/assets/index-c.css"><script src="/legacy.js"></script>`;
  assert.deepEqual(initialScripts(html), ["/assets/index-a.js", "/assets/vendor-b.js"]);
});

test("external references are found in HTML and CSS, local ones are not", () => {
  const text = `<link href="https://fonts.example.com/x.css"><script src="//cdn.example.com/a.js"></script>
<img src="/assets/a.svg"> @font-face{src:url(/assets/inter.woff2)} a{background:url( "http://x.test/b.png" )}`;
  assert.deepEqual(externalRefs(text), ["https://fonts.example.com/x.css", "//cdn.example.com/a.js", "http://x.test/b.png"]);
});

test("an SVG namespace attribute is not a load", () => {
  assert.deepEqual(externalRefs(`<svg xmlns="http://www.w3.org/2000/svg"></svg>`), []);
});
