import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_MARKDOWN, parseInline, parseMarkdown, type Block, type Inline } from "../ui/src/lib/markdown.ts";

const text = (t: string): Inline => ({ type: "text", text: t });
const para = (s: string): Block | undefined => parseMarkdown(s)[0];

test("headings, paragraphs, rules and blank-line separation", () => {
  const b = parseMarkdown("# One\n\n###### Six\n\nfirst\n\nsecond\n\n---\n#nospace");
  assert.deepEqual(b.map((x) => x.type), ["heading", "heading", "paragraph", "paragraph", "hr", "paragraph"]);
  assert.deepEqual(b.filter((x) => x.type === "heading").map((x) => (x as { level: number }).level), [1, 6]);
  assert.deepEqual(b[5], { type: "paragraph", children: [text("#nospace")] });
});

test("a single newline inside a paragraph is a hard break", () => {
  assert.deepEqual(para("a\nb"), { type: "paragraph", children: [text("a"), { type: "br" }, text("b")] });
});

test("fenced code keeps its text and language; an unclosed fence runs to the end", () => {
  assert.deepEqual(para("```ts\nconst a = 1;\n\n  x\n```\nafter"), { type: "code", lang: "ts", text: "const a = 1;\n\n  x" });
  const b = parseMarkdown("~~~\nopen\n# not a heading");
  assert.deepEqual(b, [{ type: "code", lang: "", text: "open\n# not a heading" }]);
});

test("inline code, bold, italic, strike, nesting", () => {
  assert.deepEqual(parseInline("`a*b*` **b** *i* _u_ ~~s~~"), [
    { type: "code", text: "a*b*" }, text(" "), { type: "bold", children: [text("b")] }, text(" "),
    { type: "italic", children: [text("i")] }, text(" "), { type: "italic", children: [text("u")] }, text(" "),
    { type: "strike", children: [text("s")] },
  ]);
  assert.deepEqual(parseInline("snake_case_name"), [text("snake_case_name")]);
  assert.deepEqual(parseInline("\\*not\\*"), [text("*not*")]);
});

test("blockquote holds blocks", () => {
  assert.deepEqual(para("> quoted **x**\n> more"), { type: "quote", children: [{ type: "paragraph", children: [text("quoted "), { type: "bold", children: [text("x")] }, { type: "br" }, text("more")] }] });
});

test("lists: both kinds, one nesting level", () => {
  const b = parseMarkdown("- a\n  - b\n  - c\n- d\n\n3. x\n4) y");
  assert.equal(b.length, 2);
  const l = b[0] as Extract<Block, { type: "list" }>;
  assert.equal(l.ordered, false);
  assert.equal(l.items.length, 2);
  assert.deepEqual(l.items[0]?.sub?.items.map((i) => i.children), [[text("b")], [text("c")]]);
  const o = b[1] as Extract<Block, { type: "list" }>;
  assert.deepEqual([o.ordered, o.start, o.items.length], [true, 3, 2]);
});

test("a table keeps its alignment and pads short rows", () => {
  const t = para("| a | b | c |\n|:--|:-:|--:|\n| 1 | 2 |\n| x \\| y | `z` | 3 |\n\nafter") as Extract<Block, { type: "table" }>;
  assert.equal(t.type, "table");
  assert.deepEqual(t.align, ["left", "center", "right"]);
  assert.equal(t.head.length, 3);
  assert.equal(t.rows.length, 2);
  assert.deepEqual(t.rows[0]?.[2], []);
  assert.deepEqual(t.rows[1]?.[0], [text("x | y")]);
  assert.equal(parseMarkdown("a | b\nnot a delimiter")[0]?.type, "paragraph");
});

test("raw HTML stays text", () => {
  assert.deepEqual(para("<script>alert(1)</script> <b>x</b>"), { type: "paragraph", children: [text("<script>alert(1)</script> <b>x</b>")] });
});

test("only http, https and mailto links are made; javascript: and data: stay text", () => {
  assert.deepEqual(parseInline("[ok](https://a.example/p?q=1)"), [{ type: "link", href: "https://a.example/p?q=1", children: [text("ok")] }]);
  assert.equal((parseInline("[m](mailto:a@b.c)")[0] as { href: string }).href, "mailto:a@b.c");
  for (const bad of ["[x](javascript:alert(1))", "[x](JaVa\tScript:alert(1))", "[x](data:text/html,hi)", "[x](/relative)", "[x](//evil.example)"]) {
    assert.ok(!JSON.stringify(parseInline(bad)).includes('"link"'), bad);
  }
});

test("bare URLs become links without the trailing punctuation", () => {
  assert.deepEqual(parseInline("see https://a.example/x, ok"), [text("see "), { type: "link", href: "https://a.example/x", children: [text("https://a.example/x")] }, text(", ok")]);
  assert.ok(!JSON.stringify(parseInline("ftp://a.example")).includes('"link"'));
});

test("Arabic text is untouched", () => {
  const ar = "مرحبا بالعالم: **غامق** و `كود`";
  assert.deepEqual(parseInline(ar), [text("مرحبا بالعالم: "), { type: "bold", children: [text("غامق")] }, text(" و "), { type: "code", text: "كود" }]);
  assert.deepEqual(para("# عنوان"), { type: "heading", level: 1, children: [text("عنوان")] });
});

test("input over the limit is cut and a note follows", () => {
  const b = parseMarkdown("a".repeat(MAX_MARKDOWN + 500));
  assert.equal((b[0] as { children: Inline[] }).children.map((c) => (c as { text: string }).text).join("").length, MAX_MARKDOWN);
  assert.deepEqual(b[1], { type: "note", note: "cut" });
  assert.equal(parseMarkdown("a".repeat(MAX_MARKDOWN)).length, 1);
});

test("hostile input parses fast", () => {
  const cases = ["*", "[", "_", "`", "~~", "**a ", "[a](", "](", "http://", "- ", "> ", "|"].map((s) => s.repeat(20000));
  cases.push("[a](b".repeat(8000), "*a ".repeat(13000), "- a\n  ".repeat(6000), "| a |\n".repeat(6000), "> ".repeat(15000) + "x");
  // The budget catches super-linear parsing (seconds), not a busy CI runner: one cold sample on a shared
  // macOS runner took 209-291 ms (P1-068), and the best of three still took 219 ms there once, so the limit is 500 ms.
  for (const c of cases) {
    let ms = Infinity;
    for (let i = 0; i < 3 && ms >= 500; i++) {
      const t0 = performance.now();
      parseMarkdown(c);
      ms = Math.min(ms, performance.now() - t0);
    }
    assert.ok(ms < 500, `${c.slice(0, 8)} took ${Math.round(ms)} ms`);
  }
});
