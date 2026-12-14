// A start from the icon that fails shows the reason in the browser (#169).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { showStartError, startErrorPage } from "../src/cli/start-error.ts";

test("the page escapes the message and names the log", () => {
  const html = startErrorPage("Port <3700> & more", "C:\\z\\logs\\server.log");
  assert.match(html, /Port &lt;3700&gt; &amp; more/);
  assert.match(html, /server\.log/);
  assert.doesNotMatch(html, /<3700>/);
});

test("showStartError writes the page in logs/ and opens it", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-se-"));
  const opened: string[] = [];
  const file = showStartError(home, "Ports 3700-3719 are all busy.", (u) => void opened.push(u));
  assert.deepEqual(opened, [file]);
  assert.equal(path.dirname(file), path.join(home, "logs"));
  assert.match(readFileSync(file, "utf8"), /all busy/);
});

test("a failing opener does not throw", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-se-"));
  assert.doesNotThrow(() => showStartError(home, "x", () => assert.fail("no browser")));
});
