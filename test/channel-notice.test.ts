// Task P6-029: the notice a paired chat gets and the 6-letter decision references (pure).
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decisionForRef, decisionRefs, MAX_TITLE, noticeText } from "../src/core/channel-notice.ts";
import { destinationFor } from "../src/core/sensitivity.ts";

const fakeKey = ["sk", "ant", "z".repeat(32)].join("-");
const chat = destinationFor("channel:test");
const ids = Array.from({ length: 500 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

describe("decision references (P6-029)", () => {
  it("gives each waiting decision 6 unique capital letters, stable for the same id", () => {
    const refs = decisionRefs(ids);
    assert.equal(refs.size, ids.length);
    assert.equal(new Set(refs.values()).size, ids.length);
    for (const ref of refs.values()) assert.match(ref, /^[A-Z]{6}$/);
    assert.equal(decisionRefs([ids[7]!]).get(ids[7]!), refs.get(ids[7]!));
    assert.equal(decisionRefs([ids[3]!, ids[3]!]).size, 1);
  });

  it("maps a typed reference back to its decision, and nothing else", () => {
    const refs = decisionRefs(ids.slice(0, 3));
    const ref = refs.get(ids[1]!)!;
    assert.equal(decisionForRef(refs, ` ${ref.toLowerCase()} `), ids[1]);
    assert.equal(decisionForRef(refs, "ZZZZZZ".replace(/./g, (c, i) => (ref[i] === c ? "Y" : c))), undefined);
    assert.equal(decisionForRef(refs, `${ref}A`), undefined);
    assert.equal(decisionForRef(refs, ""), undefined);
  });
});

describe("notice text (P6-029)", () => {
  it("counts the waiting decisions and lists each new one with its reference and title", () => {
    const { text, held } = noticeText(2, [{ ref: "ABCDEF", title: "Edit a file\nin the web app" }], chat);
    assert.deepEqual(text.split("\n"), ["ZenArch needs you: 2 waiting", "ABCDEF: Edit a file in the web app", "Reply: allow REF, or deny REF reason"]);
    assert.deepEqual(held, []);
    assert.equal(noticeText(1, [], chat).text, "ZenArch needs you: 1 waiting");
  });

  it("holds back a title above the channel's ceiling and cuts a long one", () => {
    const { text, held } = noticeText(2, [{ ref: "ABCDEF", title: `use ${fakeKey}` }, { ref: "GHIJKL", title: "x".repeat(200) }], chat);
    assert.ok(!text.includes(fakeKey));
    assert.match(text, /ABCDEF: \[held back: protected data\]/);
    assert.deepEqual(held.map((l) => l.level), ["S3"]);
    const long = text.split("\n")[2]!.slice("GHIJKL: ".length);
    assert.equal([...long].length, MAX_TITLE);
    assert.ok(long.endsWith("…"));
  });
});
