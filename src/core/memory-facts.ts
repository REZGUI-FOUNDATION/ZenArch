// Facts of a Second Brain note and their sources (task P8-004, design docs/design/P8-001-second-brain.md).
// A fact is a list item under the "## Facts" heading; it ends with one or more [src:n] markers, where n is a
// 1-based index into the note's `sources`. No source, no fact: a single bad line refuses the whole write.
// Pure: the caller passes the body, the sources and the lookups; no file, clock or network access here.

export const SOURCE_KINDS = ["journal", "audit", "receipt", "human", "url"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];
export interface Source { kind: SourceKind; ref: string }

/** First limits of the design note; a larger note is refused, not cut. */
export const MAX_FACTS = 200;
export const MAX_SOURCES = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RECEIPT = /^r-[0-9a-f]{8}$/;
const SEQ = /^[1-9]\d{0,15}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
const MARK = /\[src:(\d{1,3})\]/g;
const ITEM = /^\s*[-*]\s+(.*)$/;

/** The source written as text (`audit:12`, `receipt:r-...`, `https://...`), or undefined when it is not one. */
export function parseSource(text: string): Source | undefined {
  if (text.startsWith("https://")) {
    try {
      return new URL(text).protocol === "https:" ? { kind: "url", ref: text } : undefined;
    } catch {
      // silent: text that is not a URL is not a URL fact
      return undefined;
    }
  }
  const at = text.indexOf(":");
  if (at < 0) return undefined;
  const kind = text.slice(0, at);
  const ref = text.slice(at + 1);
  if (kind === "journal" && UUID.test(ref)) return { kind, ref };
  if (kind === "audit" && SEQ.test(ref)) return { kind, ref };
  if (kind === "receipt" && RECEIPT.test(ref)) return { kind, ref };
  if (kind === "human" && ISO.test(ref) && !Number.isNaN(Date.parse(ref))) return { kind, ref };
  return undefined;
}

export interface Fact { line: number; text: string; refs: number[] }

/** The facts of a body: list items under "## Facts", up to the next heading. Line numbers start at 1. */
export function factsOf(body: string): Fact[] {
  const facts: Fact[] = [];
  let inFacts = false;
  body.split("\n").forEach((raw, i) => {
    const line = raw.replace(/\r$/, "");
    const heading = /^(#{1,6})\s+(.*?)\s*$/.exec(line);
    if (heading) {
      inFacts = heading[1] === "##" && heading[2]?.toLowerCase() === "facts";
      return;
    }
    const item = inFacts ? ITEM.exec(line) : null;
    if (!item) return;
    const content = item[1] ?? "";
    const refs = [...content.matchAll(MARK)].map((m) => Number(m[1]));
    facts.push({ line: i + 1, text: content.replace(MARK, "").trim(), refs });
  });
  return facts;
}

/** Does the source exist? Each lookup is optional; a missing lookup means "not checked here". */
export interface Lookups {
  journal?: (id: string) => boolean;
  audit?: (seq: number) => boolean;
  receipt?: (id: string) => boolean;
}

export interface FactCheck { ok: boolean; facts: Fact[]; problems: string[] }

function missing(source: Source, lookups: Lookups): boolean {
  if (source.kind === "journal") return lookups.journal !== undefined && !lookups.journal(source.ref);
  if (source.kind === "audit") return lookups.audit !== undefined && !lookups.audit(Number(source.ref));
  if (source.kind === "receipt") return lookups.receipt !== undefined && !lookups.receipt(source.ref);
  return false; // a web address is kept as written and labelled "not checked"; "human" is the human's word
}

/** Check every fact of a body against its sources. `ok` only when there is no problem at all. */
export function checkFacts(body: string, sources: readonly string[], lookups: Lookups = {}): FactCheck {
  const problems: string[] = [];
  if (sources.length > MAX_SOURCES) problems.push(`${sources.length} sources: at most ${MAX_SOURCES}`);
  sources.forEach((text, i) => {
    const source = parseSource(text);
    if (source === undefined) problems.push(`source ${i + 1}: not a known kind of source`);
    else if (missing(source, lookups)) problems.push(`source ${i + 1}: ${source.kind} ${source.ref} not found`);
  });
  const facts = factsOf(body);
  if (facts.length > MAX_FACTS) problems.push(`${facts.length} facts: at most ${MAX_FACTS}`);
  for (const fact of facts) {
    if (fact.text === "") problems.push(`line ${fact.line}: a fact has no text`);
    if (fact.refs.length === 0) problems.push(`line ${fact.line}: a fact needs a source [src:n]`);
    for (const n of fact.refs) {
      if (n < 1 || n > sources.length) problems.push(`line ${fact.line}: [src:${n}] names no source`);
    }
  }
  return { ok: problems.length === 0, facts, problems };
}
