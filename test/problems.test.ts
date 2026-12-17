// P6-140: the table of problem codes.
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ErrorCode } from "../src/core/local-model-client.ts";
import { SYMPTOMS } from "../src/core/repair/check.ts";
import { ACTIONS, ALL_PROBLEMS, CHAT_CODE, CODE_FORMAT, codeLine, isCode, problemOf, RETIRED, SYMPTOM_CODE } from "../src/core/problems.ts";

/** Every code the table had when P6-140 was made. A code leaves this list only by moving to RETIRED. */
const KNOWN: readonly string[] = ALL_CODES_AT_START();
function ALL_CODES_AT_START(): string[] {
  const areas: Record<string, number> = { CORE: 2, CHAT: 11, CONN: 4, SENS: 6, INDEX: 2, AUDIT: 3, DOC: 3, DISK: 2, PLUG: 3, ADAPT: 2, CHECK: 2, SERVE: 4, GUARD: 3, UPD: 3, PHONE: 2, PUSH: 2, TG: 3, CAP: 3, TASK: 2, RECIPE: 2, BACKUP: 3, REPAIR: 4 };
  return Object.entries(areas).flatMap(([a, n]) => Array.from({ length: n }, (_, i) => `ZEN-${a}-${String(i + 1).padStart(2, "0")}`));
}

describe("the table of problems (P6-140)", () => {
  it("every row has a valid code, a level, a button, and plain words in both languages", () => {
    const seen = new Set<string>();
    for (const p of ALL_PROBLEMS) {
      assert.match(p.code, CODE_FORMAT);
      assert.ok(!seen.has(p.code), `${p.code} twice`);
      seen.add(p.code);
      assert.ok(["broken", "weak", "info"].includes(p.level), p.code);
      assert.ok(ACTIONS.includes(p.action), p.code);
      for (const text of [p.sentence.en, p.sentence.ar, p.doing.en, p.doing.ar]) {
        assert.ok(text.length > 8 && text.length < 200, `${p.code} text length`);
      }
      assert.match(p.sentence.ar, /[\u0600-\u06FF]/, `${p.code} ar sentence is Arabic`);
      assert.match(p.doing.ar, /[\u0600-\u06FF]/, `${p.code} ar doing is Arabic`);
      assert.match(p.sentence.en, /^[A-Z].*[.]$/, `${p.code} one sentence`);
    }
  });

  it("a code is never reused or lost: each known code is in the table or retired, and no code is both", () => {
    for (const c of KNOWN) assert.ok(isCode(c) || RETIRED.includes(c), `${c} was removed without being retired`);
    for (const c of RETIRED) assert.ok(!isCode(c), `${c} is retired and in the table`);
    assert.ok(KNOWN.every((c) => CODE_FORMAT.test(c)));
    assert.equal(new Set(RETIRED).size, RETIRED.length);
  });

  it("covers every gateway error, every symptom and the two core codes", () => {
    const chat: Record<ErrorCode, string> = CHAT_CODE;
    assert.equal(new Set(Object.values(chat)).size, 10);
    for (const c of [...Object.values(chat), ...Object.values(SYMPTOM_CODE)]) assert.ok(isCode(c), c);
    assert.deepEqual(Object.keys(SYMPTOM_CODE).sort(), [...SYMPTOMS].sort());
    assert.equal(problemOf("ZEN-CORE-01")?.level, "broken");
    assert.equal(problemOf("ZEN-CORE-02")?.action, "retry");
    assert.equal(problemOf("ZEN-NOPE-99"), undefined);
  });

  it("a fixed-by-itself notice is info, never an alarm", () => assert.equal(problemOf("ZEN-REPAIR-01")?.level, "info"));

  it("the terminal line ends with the code and what to type", () => {
    assert.match(codeLine("ZEN-INDEX-01", "zenarch repair"), /^ZEN-INDEX-01: .* Type: zenarch repair$/);
    assert.equal(codeLine("ZEN-X-00"), "ZEN-X-00");
  });
});
