// Own Markdown parser for chat replies: plain text in, a tree out. No HTML is ever produced or
// interpreted, so `<script>` stays the text `<script>`. Every scan moves forward only (no regex
// that can backtrack, searches are cached), so hostile input stays fast.

export const MAX_MARKDOWN = 40000;

export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "bold" | "italic" | "strike"; children: Inline[] }
  | { type: "link"; href: string; children: Inline[] }
  | { type: "br" };
export type Align = "left" | "center" | "right" | null;
export type ListItem = { children: Inline[]; sub?: ListBlock };
export type ListBlock = { type: "list"; ordered: boolean; start: number; items: ListItem[] };
export type Block =
  | { type: "heading"; level: number; children: Inline[] }
  | { type: "paragraph"; children: Inline[] }
  | { type: "code"; lang: string; text: string }
  | { type: "quote"; children: Block[] }
  | ListBlock
  | { type: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { type: "hr" }
  | { type: "note"; note: "cut" };

const isSpace = (c: string | undefined): boolean => c === " " || c === "\t" || c === "\n" || c === undefined;
const isAlnum = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** Only http, https and mailto become links; anything else (javascript:, data:, relative) is refused. */
function safeHref(raw: string): string | undefined {
  const href = raw.trim();
  if (href.length < 5 || /[\s<>"]/.test(href)) return undefined;
  try {
    const p = new URL(href).protocol;
    return p === "http:" || p === "https:" || p === "mailto:" ? href : undefined;
  } catch {
    // silent: an address that is not a URL is not made a link
    return undefined;
  }
}

export function parseInline(src: string): Inline[] {
  return inline(src, 0, false);
}

function inline(s: string, depth: number, inLink: boolean): Inline[] {
  const out: Inline[] = [];
  const cache = new Map<string, { from: number; res: number }>();
  const find = (tok: string, from: number): number => {
    const c = cache.get(tok);
    if (c && from >= c.from && (c.res < 0 || from <= c.res)) return c.res;
    const res = s.indexOf(tok, from);
    cache.set(tok, { from, res });
    return res;
  };
  let buf = "";
  const flush = (): void => { if (buf) { out.push({ type: "text", text: buf }); buf = ""; } };
  const wrap = (type: "bold" | "italic" | "strike", from: number, to: number): void => {
    flush();
    out.push({ type, children: inline(s.slice(from, to), depth + 1, inLink) });
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    const n = s[i + 1];
    if (c === "\\" && n !== undefined && "\\`*_{}[]()#+-.!~|<>".includes(n)) { buf += n; i += 2; continue; }
    if (c === "\n") { flush(); out.push({ type: "br" }); i++; continue; }
    if (c === "`") {
      let e = i;
      while (s[e] === "`") e++;
      const run = s.slice(i, e);
      const j = find(run, e);
      if (j > e) {
        let t = s.slice(e, j);
        if (t.length > 2 && t.startsWith(" ") && t.endsWith(" ") && t.trim()) t = t.slice(1, -1);
        flush(); out.push({ type: "code", text: t }); i = j + run.length;
      } else { buf += run; i = e; }
      continue;
    }
    if (depth < 4 && ((c === "*" && n === "*") || (c === "~" && n === "~"))) {
      const tok = c + c;
      let j = find(tok, i + 2);
      while (j > 0 && s[j + 2] === c) j++; // "***": the closer is the last two of the run
      if (j > i + 2 && !isSpace(s[i + 2])) { wrap(c === "*" ? "bold" : "strike", i + 2, j); i = j + 2; }
      else { buf += tok; i += 2; }
      continue;
    }
    if (depth < 4 && (c === "*" || c === "_") && !isSpace(n) && !(c === "_" && isAlnum(s[i - 1]))) {
      const j = find(c, i + 1);
      if (j > i + 1 && !(c === "_" && isAlnum(s[j + 1]))) { wrap("italic", i + 1, j); i = j + 1; continue; }
    }
    if (depth < 4 && c === "[" && !inLink) {
      const mid = find("](", i + 1);
      const end = mid >= 0 ? find(")", mid + 2) : -1;
      if (end >= 0) {
        const href = safeHref(s.slice(mid + 2, end));
        if (href) {
          flush();
          out.push({ type: "link", href, children: inline(s.slice(i + 1, mid), depth + 1, true) });
        } else buf += s.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    if (c === "h" && !inLink && !isAlnum(s[i - 1]) && (s.startsWith("http://", i) || s.startsWith("https://", i))) {
      let e = i;
      while (e < s.length && !isSpace(s[e]) && s[e] !== "<") e++;
      while (e > i && ".,;:!?)]'\"".includes(s[e - 1]!)) e--;
      const href = safeHref(s.slice(i, e));
      if (href) { flush(); out.push({ type: "link", href, children: [{ type: "text", text: href }] }); i = e; continue; }
    }
    buf += c;
    i++;
  }
  flush();
  return out;
}

// ---- blocks ----

const indentOf = (l: string): number => { let k = 0; while (l[k] === " ") k++; return k; };
const isBlank = (l: string): boolean => l.trim() === "";

function fenceOf(l: string): { ch: string; n: number; lang: string } | undefined {
  const k = indentOf(l);
  const ch = l[k];
  if (k > 3 || (ch !== "`" && ch !== "~")) return undefined;
  let e = k;
  while (l[e] === ch) e++;
  if (e - k < 3) return undefined;
  const lang = l.slice(e).trim().split(/\s/, 1)[0] ?? "";
  return ch === "`" && lang.includes("`") ? undefined : { ch, n: e - k, lang };
}

function headingOf(l: string): { level: number; text: string } | undefined {
  const k = indentOf(l);
  let e = k;
  while (l[e] === "#") e++;
  const level = e - k;
  if (k > 3 || level < 1 || level > 6 || (l[e] !== undefined && l[e] !== " " && l[e] !== "\t")) return undefined;
  let text = l.slice(e).trim();
  let t = text.length;
  while (t > 0 && text[t - 1] === "#") t--;
  if (t < text.length && (t === 0 || text[t - 1] === " ")) text = text.slice(0, t).trim();
  return { level, text };
}

function isRule(l: string): boolean {
  const t = l.trim();
  const ch = t[0];
  if (indentOf(l) > 3 || (ch !== "-" && ch !== "*" && ch !== "_")) return false;
  let n = 0;
  for (const x of t) { if (x === ch) n++; else if (x !== " ") return false; }
  return n >= 3;
}

function itemOf(l: string): { indent: number; ordered: boolean; num: number; text: string } | undefined {
  const k = indentOf(l);
  let e = k;
  const ch = l[e];
  let ordered = false;
  let num = 1;
  if (ch === "-" || ch === "*" || ch === "+") e++;
  else {
    while (l[e] !== undefined && l[e]! >= "0" && l[e]! <= "9" && e - k < 9) e++;
    if (e === k || (l[e] !== "." && l[e] !== ")")) return undefined;
    num = Number(l.slice(k, e));
    ordered = true;
    e++;
  }
  if (l[e] !== " " && l[e] !== "\t") return undefined;
  return { indent: k, ordered, num, text: l.slice(e).trim() };
}

const splitRow = (l: string): string[] => {
  let t = l.trim();
  if (t.startsWith("|")) t = t.slice(1);
  if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map((c) => c.trim().replaceAll("\\|", "|"));
};

function alignsOf(l: string, cols: number): Align[] | undefined {
  if (!l.includes("-")) return undefined;
  const cells = splitRow(l);
  if (cells.length !== cols) return undefined;
  const out: Align[] = [];
  for (const c of cells) {
    const a = c.startsWith(":"), b = c.endsWith(":");
    const core = c.slice(a ? 1 : 0, b ? -1 : undefined);
    if (core.length === 0 || core.replaceAll("-", "") !== "") return undefined;
    out.push(a && b ? "center" : b ? "right" : a ? "left" : null);
  }
  return out;
}

export function parseMarkdown(src: string): Block[] {
  const cut = src.length > MAX_MARKDOWN;
  const blocks = blocksOf((cut ? src.slice(0, MAX_MARKDOWN) : src).replaceAll("\r\n", "\n").split("\n"), 0);
  if (cut) blocks.push({ type: "note", note: "cut" });
  return blocks;
}

function startsBlock(l: string): boolean {
  const it = itemOf(l);
  return !!fenceOf(l) || !!headingOf(l) || isRule(l) || l.trimStart().startsWith(">") || (!!it && (!it.ordered || it.num === 1));
}

function blocksOf(lines: string[], depth: number): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    if (isBlank(l)) { i++; continue; }
    const f = fenceOf(l);
    if (f) {
      const body: string[] = [];
      i++;
      while (i < lines.length) {
        const x = lines[i]!.trim();
        if (x.length >= f.n && x[0] === f.ch && x.replaceAll(f.ch, "") === "" && indentOf(lines[i]!) <= 3) break;
        body.push(lines[i]!);
        i++;
      }
      i++;
      out.push({ type: "code", lang: f.lang, text: body.join("\n") });
      continue;
    }
    const h = headingOf(l);
    if (h) { out.push({ type: "heading", level: h.level, children: inline(h.text, 0, false) }); i++; continue; }
    if (isRule(l)) { out.push({ type: "hr" }); i++; continue; }
    if (l.trimStart().startsWith(">")) {
      const inner: string[] = [];
      while (i < lines.length && lines[i]!.trimStart().startsWith(">")) {
        inner.push(lines[i]!.trimStart().slice(1).replace(/^ /, ""));
        i++;
      }
      out.push({ type: "quote", children: depth < 3 ? blocksOf(inner, depth + 1) : [{ type: "paragraph", children: inline(inner.join("\n"), 0, false) }] });
      continue;
    }
    const next = lines[i + 1];
    if (l.includes("|") && next !== undefined) {
      const head = splitRow(l);
      const align = alignsOf(next, head.length);
      if (align) {
        i += 2;
        const rows: Inline[][][] = [];
        while (i < lines.length && !isBlank(lines[i]!) && lines[i]!.includes("|")) {
          const cells = splitRow(lines[i]!);
          rows.push(head.map((_, k) => inline(cells[k] ?? "", 0, false)));
          i++;
        }
        out.push({ type: "table", align, head: head.map((c) => inline(c, 0, false)), rows });
        continue;
      }
    }
    if (itemOf(l)) {
      const [list, used] = listOf(lines, i);
      out.push(list);
      i += used;
      continue;
    }
    const para: string[] = [l.trim()];
    i++;
    while (i < lines.length && !isBlank(lines[i]!) && !startsBlock(lines[i]!)) { para.push(lines[i]!.trim()); i++; }
    out.push({ type: "paragraph", children: inline(para.join("\n"), 0, false) });
  }
  return out;
}

/** One list with one nesting level: items indented 2+ more than the first belong to the item above. */
function listOf(lines: string[], from: number): [ListBlock, number] {
  const first = itemOf(lines[from]!)!;
  const list: ListBlock = { type: "list", ordered: first.ordered, start: first.num, items: [] };
  let i = from;
  let lastTop: { item: ListItem; text: string } | undefined;
  let sub: { item: ListItem; list: ListBlock; text: string } | undefined;
  const finish = (): void => {
    if (lastTop) lastTop.item.children = inline(lastTop.text, 0, false);
    if (sub) sub.item.children = inline(sub.text, 0, false);
    lastTop = sub = undefined;
  };
  while (i < lines.length) {
    let l = lines[i]!;
    if (isBlank(l)) {
      const nx = lines[i + 1];
      if (nx === undefined || !itemOf(nx)) break;
      i++;
      l = nx;
    }
    const it = itemOf(l);
    if (it) {
      if (it.indent >= first.indent + 2 && lastTop) {
        if (sub) sub.item.children = inline(sub.text, 0, false);
        const item: ListItem = { children: [] };
        if (!lastTop.item.sub) lastTop.item.sub = { type: "list", ordered: it.ordered, start: it.num, items: [] };
        lastTop.item.sub.items.push(item);
        sub = { item, list: lastTop.item.sub, text: it.text };
      } else if (it.ordered === first.ordered) {
        finish();
        const item: ListItem = { children: [] };
        list.items.push(item);
        lastTop = { item, text: it.text };
      } else break;
    } else if (isRule(l) || fenceOf(l) || headingOf(l) || l.trimStart().startsWith(">") || (indentOf(l) <= first.indent && !sub && !lastTop)) {
      break;
    } else if (indentOf(l) <= first.indent && startsBlock(l)) {
      break;
    } else if (sub && indentOf(l) >= first.indent + 2) sub.text += "\n" + l.trim();
    else if (lastTop) { if (sub) { sub.item.children = inline(sub.text, 0, false); sub = undefined; } lastTop.text += "\n" + l.trim(); }
    i++;
  }
  finish();
  return [list, i - from];
}
