// Renders a chat reply as Markdown with React elements only: no raw HTML is ever inserted.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { T } from "../lib/i18n.ts";
import { parseMarkdown, type Align, type Block, type Inline, type ListBlock } from "../lib/markdown.ts";

const LINK = "text-torii underline underline-offset-2 hover:text-ink";
const HEADINGS = ["text-xl", "text-lg", "text-base", "text-base", "text-sm", "text-sm"];

function Inlines({ nodes }: { nodes: Inline[] }): ReactNode {
  return nodes.map((n, i) => {
    switch (n.type) {
      case "text": return n.text;
      case "br": return <br key={i} />;
      case "code": return <code key={i} dir="ltr" className="rounded bg-sunken px-1 py-0.5 font-mono text-[0.9em]">{n.text}</code>;
      case "bold": return <strong key={i}><Inlines nodes={n.children} /></strong>;
      case "italic": return <em key={i}><Inlines nodes={n.children} /></em>;
      case "strike": return <del key={i}><Inlines nodes={n.children} /></del>;
      case "link": return <a key={i} href={n.href} target="_blank" rel="noopener noreferrer" className={LINK}><Inlines nodes={n.children} /></a>;
    }
  });
}

function CodeBlock({ lang, text, t }: { lang: string; text: string; t: T }) {
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = (): void => {
    navigator.clipboard.writeText(text).then(() => {
      setDone(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setDone(false), 1500);
    }, () => undefined);
  };
  return (
    <div className="overflow-hidden rounded-lg border border-hairline bg-sunken">
      <div className="flex items-center justify-between border-b border-hairline px-3 py-1 text-xs text-stone">
        <span dir="ltr">{lang || t("md.code")}</span>
        <button type="button" onClick={copy} aria-label={t("md.copyCode")} aria-live="polite"
          className="rounded px-2 py-0.5 transition-colors hover:text-ink active:scale-[0.97]">
          {t(done ? "md.copied" : "md.copy")}
        </button>
      </div>
      <pre dir="ltr" className="overflow-x-auto p-3 font-mono text-xs leading-5"><code>{text}</code></pre>
    </div>
  );
}

const ALIGN: Record<string, string> = { left: "text-left", center: "text-center", right: "text-right" };
const cellAlign = (a: Align): string => (a ? ALIGN[a]! : "text-start");

function List({ list }: { list: ListBlock }) {
  const Tag = list.ordered ? "ol" : "ul";
  return (
    <Tag dir="auto" start={list.ordered ? list.start : undefined}
      className={`ps-6 ${list.ordered ? "list-decimal" : "list-disc"} space-y-1`}>
      {list.items.map((it, i) => (
        <li key={i}><Inlines nodes={it.children} />{it.sub && <List list={it.sub} />}</li>
      ))}
    </Tag>
  );
}

function BlockView({ b, t }: { b: Block; t: T }): ReactNode {
  switch (b.type) {
    case "heading": {
      const H = `h${b.level}` as "h1";
      return <H dir="auto" className={`${HEADINGS[b.level - 1]} font-semibold`}><Inlines nodes={b.children} /></H>;
    }
    case "paragraph": return <p dir="auto" className="leading-relaxed"><Inlines nodes={b.children} /></p>;
    case "code": return <CodeBlock lang={b.lang} text={b.text} t={t} />;
    case "quote": return <blockquote dir="auto" className="space-y-2 border-s-2 border-strong ps-3 text-stone"><Blocks blocks={b.children} t={t} /></blockquote>;
    case "list": return <List list={b} />;
    case "hr": return <hr className="border-hairline" />;
    case "note": return <p dir="auto" className="text-xs text-stone">{t("md.cut")}</p>;
    case "table": return (
      <div className="overflow-x-auto">
        <table dir="auto" className="min-w-full border-collapse text-sm">
          <thead className="border-b border-hairline bg-raised">
            <tr>{b.head.map((c, i) => <th key={i} scope="col" className={`px-3 py-1.5 font-semibold ${cellAlign(b.align[i] ?? null)}`}><Inlines nodes={c} /></th>)}</tr>
          </thead>
          <tbody>
            {b.rows.map((r, ri) => (
              <tr key={ri} className="border-b border-hairline">
                {r.map((c, i) => <td key={i} className={`px-3 py-1.5 ${cellAlign(b.align[i] ?? null)}`}><Inlines nodes={c} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
}

function Blocks({ blocks, t }: { blocks: Block[]; t: T }) {
  return <>{blocks.map((b, i) => <BlockView key={i} b={b} t={t} />)}</>;
}

export function Markdown({ text, t }: { text: string; t: T }) {
  return <div className="space-y-2 text-sm"><Blocks blocks={parseMarkdown(text)} t={t} /></div>;
}
