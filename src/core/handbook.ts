// The handbook of the assistant (P6-147, design docs/design/P6-139-nothing-silent.md part 4): Markdown pages in
// assets/assistant/handbook/, each cut at its `##` headings into passages, and a plain word search over them.
// No model and no index service. The words are normalised as `pickTopics` does (assistant-skill.ts: lower case,
// no accents, Arabic without marks and with one form of alef), the pages are read once and kept in memory, and
// a missing folder gives an empty handbook, never an error: the chat then falls back to the topic files.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pickTopics, plain, skillDir, theSkill } from "./assistant-skill.ts";

export interface Passage {
  /** The file name without `.md`, for example `phone`. */
  page: string;
  /** The `#` title of the page. */
  title: string;
  /** The `##` heading, or the page title for the lines before the first `##`. */
  heading: string;
  text: string;
}

export const HANDBOOK_DIR = (): string => path.join(skillDir(), "handbook");
/** A passage returned to the model is cut here; the tool result is capped again by the tool loop. */
export const MAX_PASSAGE = 1600;
export const MAX_RESULTS = 3;

/** Page text without comments: everything from an opener to its closer, or to the end when no closer follows. */
function stripOnce(text: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = text.indexOf("<!--", at);
    if (open < 0) return out + text.slice(at);
    out += text.slice(at, open);
    const close = text.indexOf("-->", open + 4);
    if (close < 0) return out;
    at = close + 3;
  }
}

/** Comments removed again until none is left, so nested pieces cannot build a new opener. */
function withoutComments(text: string): string {
  let now = text;
  while (now.includes("<!--")) now = stripOnce(now);
  return now;
}

const clean = (raw: string): string => withoutComments(raw.replace(/^﻿/, "").replace(/\r\n/g, "\n")).trim();

/** The passages of one page text. Pure. */
export function passagesOf(page: string, raw: string): Passage[] {
  const lines = clean(raw).split("\n");
  const title = lines.find((l) => l.startsWith("# "))?.slice(2).trim() ?? page;
  const out: Passage[] = [];
  let heading = title;
  let body: string[] = [];
  const flush = (): void => {
    const text = body.join("\n").trim();
    if (text !== "") out.push({ page, title, heading, text });
  };
  for (const line of lines) {
    if (line.startsWith("# ")) continue;
    if (line.startsWith("## ")) {
      flush();
      heading = line.slice(3).trim();
      body = [];
    } else body.push(line);
  }
  flush();
  return out;
}

/** Every page of `dir`, in file order. A missing folder or file gives what could be read. */
export function loadHandbook(dir: string = HANDBOOK_DIR()): Passage[] {
  let names: string[];
  try {
    names = readdirSync(dir).filter((n) => n.endsWith(".md")).sort();
  } catch { // silent: no handbook folder means an empty handbook; zenarch_help then answers from the topic files
    return [];
  }
  return names.flatMap((n) => {
    try {
      return passagesOf(n.slice(0, -3), readFileSync(path.join(dir, n), "utf8"));
    } catch { // silent: one unreadable page is skipped, the others still answer
      return [];
    }
  });
}

let loaded: Passage[] | undefined;
/** The handbook of this install, read once. An empty read is tried again at the next call. */
export function theHandbook(): Passage[] {
  if (loaded === undefined || loaded.length === 0) loaded = loadHandbook();
  return loaded;
}

/** Words that never help to find a passage, in English, Arabic and French. */
const STOP = new Set(plain(
  "a an the is are am was do does did how what when where why who which i my me we you your it its to in on of for and or with can could should would will be this that there here please tell about not no yes " +
  "ما ماذا كيف وين اين متى ليش لماذا هل في من علي على عن الى هذا هذه هو هي انا انت لي لك ما لا نعم اريد ابغى ابي بدي ممكن لو " +
  "le la les un une des de du et ou est que qui comment quoi je mon ma mes pour dans sur avec ce cette",
).split(" "));

/** One word reduced to its root form: no Arabic article or prefix, no plural s, no ing or ed. Pure. */
export function stem(word: string): string {
  if (/^[a-z0-9]+$/.test(word)) {
    if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
    if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
    if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
    if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
    return word;
  }
  const bare = word.replace(/^(وال|بال|كال|فال|ولل|لل|ال)(?=.{3})/, "");
  return bare.length > 4 && /[؀-ۿ]/.test(bare) ? bare.replace(/(ات|ون|ين)$/, "") : bare;
}

const words = (text: string): string[] => plain(text).replace(/(?<![a-z])to[- ]do(?![a-z])/g, "todo").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && !STOP.has(w)).map(stem);

interface Indexed { p: Passage; head: Set<string>; body: Set<string> }
let indexKey: Passage[] | undefined;
let index: Indexed[] = [];
const indexed = (all: Passage[]): Indexed[] => {
  if (indexKey !== all) {
    indexKey = all;
    index = all.map((p) => ({ p, head: new Set(words(`${p.heading} ${p.page}`)), body: new Set(words(p.text)) }));
  }
  return index;
};

/** The best passages for a topic or a question: at most MAX_RESULTS, the best first, none when no word matches. Pure. */
export function searchHandbook(query: string, all: Passage[] = theHandbook()): Passage[] {
  const q = [...new Set(words(query))];
  if (q.length === 0 || all.length === 0) return [];
  const docs = indexed(all);
  const idf = new Map(q.map((w) => [w, Math.log(1 + docs.length / Math.max(1, docs.filter((d) => d.head.has(w) || d.body.has(w)).length))]));
  // The keyword table of pickTopics (English, Arabic, French) favours the page of that topic.
  const topics = new Set<string>(pickTopics(query));
  const scored = docs.map((d) => {
    let score = 0;
    for (const w of q) {
      if (d.head.has(w)) score += 3 * idf.get(w)!;
      else if (d.body.has(w)) score += idf.get(w)!;
    }
    return { p: d.p, score: score > 0 && topics.has(d.p.page) ? score + 1.5 : score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  const top = scored[0]?.score ?? 0;
  return scored.filter((x, i) => i === 0 || x.score >= top * 0.6).slice(0, MAX_RESULTS).map((x) => x.p);
}

/** The text a tool hands to the model for these passages: page, heading, then the passage. Pure. */
export function passagesText(found: Passage[]): string {
  return found.map((p) => `[${p.title}${p.heading === p.title ? "" : `: ${p.heading}`}] (page ${p.page})\n${p.text.length > MAX_PASSAGE ? `${p.text.slice(0, MAX_PASSAGE)}\n[cut]` : p.text}`).join("\n\n");
}

/** The page names, for the answer when nothing matches. */
export const pageNames = (all: Passage[] = theHandbook()): string[] => [...new Set(all.map((p) => p.page))];

export type HelpAnswer = { found: true; text: string } | { found: false; pages: string[] };

/** The answer to `zenarch_help`, the same for the local assistant, the MCP server and `zenarch help <question>`:
 *  the best handbook passages, else the older topic files, else the page names so the asker can say where to look. */
export function helpAnswer(question: string): HelpAnswer {
  const found = searchHandbook(question);
  if (found.length > 0) return { found: true, text: passagesText(found) };
  const old = pickTopics(question).map((id) => theSkill()?.topics[id] ?? "").filter((t) => t !== "");
  if (old.length > 0) return { found: true, text: old.join("\n\n") };
  return { found: false, pages: pageNames() };
}
