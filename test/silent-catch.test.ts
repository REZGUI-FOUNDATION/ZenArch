// P6-143: the check that refuses a silent catch.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { judge, mask, scan, scanAll } from "../scripts/silent-catch.mjs";

const hits = (code: string) => scan(code).map((h) => [h.line, h.reasoned]);

describe("the silent catch check (P6-143)", () => {
  it("finds an empty block, a promise that does nothing, and a block that drops the error", () => {
    assert.deepEqual(hits("try { a(); } catch {\n}\n"), [[1, false]]);
    assert.deepEqual(hits("try { a(); } catch (e) { /* nothing */ }\n"), [[1, false]]);
    assert.deepEqual(hits("x.catch(() => undefined);\ny.catch(() => {});\nz.catch((_e) => void 0);\nw.catch(() => null);\n"), [[1, false], [2, false], [3, false], [4, false]]);
    assert.deepEqual(hits("try { a(); } catch {\n  return undefined;\n}\n"), [[1, false]]);
    assert.deepEqual(hits("for (;;) { try { a(); } catch { continue; } }\n"), [[1, false]]);
  });

  it("accepts a catch that uses the error, reports, rethrows, returns a value or stores one", () => {
    const ok = [
      "try { a(); } catch (e) { use(e); }",
      "try { a(); } catch (e) { throw new Error(`x ${e}`); }",
      "try { a(); } catch { reportProblem('ZEN-DOC-02'); }",
      "try { a(); } catch { console.error('x'); }",
      "try { a(); } catch { return false; }",
      "try { a(); } catch { return []; }",
      "try { a(); } catch { ok = false; }",
      "try { a(); } catch { skipped++; }",
      "try { a(); } catch { setError('no'); }",
      "try { a(); } catch { reply(res, 500, {}); }",
      "p.catch((e) => log(e));",
      "p.catch(() => { throw new Error('x'); });",
      "try { a(); } catch (error) { x(`${error}`); }",
    ];
    for (const code of ok) assert.deepEqual(scan(code), [], code);
  });

  it("a line // silent: <reason> in the block or just above passes; an empty reason does not", () => {
    assert.deepEqual(hits("try { a(); } catch {\n  // silent: a missing file reads as nothing\n}\n"), [[1, true]]);
    assert.deepEqual(hits("// silent: best effort\ntry { a(); } catch {}\n"), [[2, true]]);
    assert.deepEqual(hits("try {\n  a();\n  // silent: the line above the catch\n} catch {\n  return undefined;\n}\n"), [[4, true]]);
    assert.deepEqual(hits("p.catch(() => undefined); // silent: the next tick tries again\n"), [[1, true]]);
    assert.deepEqual(hits("try { a(); } catch {\n  // silent:\n}\n"), [[1, false]]);
    assert.deepEqual(hits("try { a(); } catch {\r\n  // silent: crlf files too\r\n}\r\n"), [[1, true]]);
    assert.deepEqual(hits("try { a(); } catch {\n  // we ignore it\n}\n"), [[1, false]], "a plain comment says nothing to the check");
  });

  it("does not take a word in a string, a comment or a regular expression for a catch, and sees the code inside a template", () => {
    assert.deepEqual(scan("const s = 'catch { }'; // catch { }\n/* catch { } */\nconst r = /catch \\{ \\}/;\n"), []);
    assert.deepEqual(scan("const t = `${(() => { try { a(); } catch (e) { return e; } })()}`;\n"), []);
    assert.deepEqual(hits("const t = `x ${(() => { try { a(); } catch {} })()} y`;\n"), [[1, false]]);
    assert.equal(mask("a // b\n'c' `d` /e/").length, "a // b\n'c' `d` /e/".length);
    assert.deepEqual(scan("const s = \"it's\"; try { a(); } catch (e) { b(e); }\n"), []);
  });

  it("judges: a src catch with no reason fails; a ui file may not pass its count, nor stay above a lower one", () => {
    const src = { "src/a.ts": [{ line: 3, why: "empty block", reasoned: false }, { line: 9, why: "empty block", reasoned: true }] };
    assert.equal(judge(src, {}).length, 1);
    assert.match(judge(src, {})[0]!, /^src\/a\.ts:3: silent catch/);
    const ui = { "ui/src/x.tsx": [{ line: 1, why: "w", reasoned: false }, { line: 2, why: "w", reasoned: false }] };
    assert.deepEqual(judge(ui, { "ui/src/x.tsx": 2 }), []);
    assert.match(judge(ui, { "ui/src/x.tsx": 1 })[0]!, /2 silent catch/);
    assert.match(judge(ui, { "ui/src/x.tsx": 3 })[0]!, /Lower the number/);
    assert.match(judge({}, { "ui/src/gone.tsx": 1 })[0]!, /no silent catch left/);
  });

  it("the repository has no silent catch without a reason, and the ui allow-list is exact", () => {
    const allow = JSON.parse(readFileSync(new URL("../scripts/silent-catch-ui.json", import.meta.url), "utf8")) as Record<string, number>;
    assert.deepEqual(judge(scanAll(), allow), []);
  });
});
