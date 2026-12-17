// The list of kept things (P6-122): kind, age and project of each capture, a small picture only for images, and the way to
// open it or to pick its project later. Reached from the inbox, and from More on a phone. A link opens in a new tab without
// telling the site where it came from; a voice note or a HEIC photo is saved as a file; nothing is played or run here.
import { ChevronLeft, File, Image, Link, Mic } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { fetchCaptures, folderName, opening, PAGE, projectChoices, sortInto } from "../lib/capture.ts";
import type { CaptureKind, CaptureRow } from "../lib/capture.ts";
import { duration } from "../lib/format.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { whyWords } from "../lib/why.ts";
import { Dialog } from "./Dialog.tsx";
import { PickProject } from "./PickProject.tsx";
import { Reading } from "./WaitingMark.tsx";

const ICON: Record<CaptureKind, LucideIcon> = { photo: File, screenshot: Image, voice: Mic, link: Link };
const button = "min-h-9 rounded-md border border-strong px-3 text-sm hover:border-ink active:scale-[0.97] max-sm:min-h-11";

interface Props { projects: readonly (string | undefined)[]; /** A capture was sorted: read the inbox again. */ onChanged: () => void; now: number; /** The phone's header has the title and the way back. */ phone: boolean; t: T; lang: Lang }

export function Captures({ projects, onChanged, now, phone, t, lang }: Props) {
  const [rows, setRows] = useState<CaptureRow[]>();
  const [why, setWhy] = useState<string>();
  const [shown, setShown] = useState(PAGE);
  const [picking, setPicking] = useState<CaptureRow>();
  const load = useCallback(async () => {
    const r = await fetchCaptures();
    if (r.ok) setRows(r.rows);
    setWhy(r.ok ? undefined : t("capture.list.failed", { why: whyWords(r.why, t) }));
  }, [t]);
  useEffect(() => { void load(); }, []);
  const changed = () => { onChanged(); void load(); };
  const takeOut = async (c: CaptureRow) => {
    const r = await sortInto(c.id, null);
    setPicking(undefined);
    if (r.ok) changed();
    else setWhy(t("capture.sortFailed", { why: whyWords(r.why, t) }));
  };
  return (
    <section aria-labelledby="captures-title" className="max-w-3xl py-6 max-sm:py-4">
      {!phone && <a href="#inbox" className="inline-flex min-h-9 items-center gap-1 text-sm text-stone hover:text-ink"><ChevronLeft size={16} className="rtl:rotate-180" aria-hidden />{t("capture.list.back")}</a>}
      <h1 id="captures-title" className="text-2xl font-semibold max-sm:sr-only">{t("tab.captures")}</h1>
      <p className="mt-1 text-sm text-stone">{t("capture.list.hint")}</p>
      {why !== undefined && <p role="alert" className="mt-3 text-sm text-torii">{why}</p>}
      {rows === undefined ? why === undefined && <Reading t={t} label={t("capture.list.loading")} className="mt-3" />
        : rows.length === 0 ? <p className="mt-3">{t("capture.list.none")}</p> : (
          <ul className="mt-4 divide-y divide-hairline border-y border-hairline">
            {rows.slice(0, shown).map((c) => <Row key={c.id} c={c} now={now} onPick={() => setPicking(c)} t={t} lang={lang} />)}
          </ul>
        )}
      {rows !== undefined && rows.length > shown && <button type="button" onClick={() => setShown((n) => n + PAGE)} className={`${button} mt-4`}>{t("capture.list.more", { n: Math.min(PAGE, rows.length - shown) })}</button>}
      {picking !== undefined && (
        <Dialog title={t(picking.project === undefined ? "capture.list.choose" : "capture.list.move")} closeLabel={t("capture.close")} onClose={() => setPicking(undefined)}>
          <PickProject id={picking.id} suggested={picking.project === undefined && picking.suggested !== undefined} choices={projectChoices(picking.suggested, projects)}
            later={t("capture.close")} onKept={changed} onDone={() => setPicking(undefined)} t={t} />
          {picking.project !== undefined && <button type="button" onClick={() => void takeOut(picking)} className={`${button} mt-3 w-full`}>{t("capture.list.out")}</button>}
        </Dialog>
      )}
    </section>
  );
}

function Row({ c, now, onPick, t, lang }: { c: CaptureRow; now: number; onPick: () => void; t: T; lang: Lang }) {
  const [broken, setBroken] = useState(false);
  const open = opening(c);
  const Icon = ICON[c.kind];
  const kind = t(`capture.list.${c.kind}`);
  const text = c.url ?? c.name ?? "";
  const when = new Date(c.at);
  const box = "grid size-14 shrink-0 place-items-center overflow-hidden rounded-md border border-hairline bg-sunken";
  const outside = { target: "_blank", rel: "noopener noreferrer" };
  return (
    <li className="flex gap-3 py-3">
      {open?.as === "picture" && !broken
        ? <a href={open.href} {...outside} aria-label={t("capture.list.open")} className={box}><img src={open.href} alt="" loading="lazy" decoding="async" width={56} height={56} onError={() => setBroken(true)} className="size-full object-cover" /></a>
        : <span className={box}><Icon size={20} strokeWidth={1.75} className="text-stone" aria-hidden /></span>}
      <div className="min-w-0 flex-1">
        <p className="text-sm"><span className="font-semibold">{kind}</span> <time dateTime={c.at} title={when.toLocaleString(lang)} className="text-stone">{t("capture.list.ago", { d: duration(now - when.getTime(), lang) })}</time></p>
        <p className="mt-0.5 text-sm wrap-anywhere">
          {open?.as === "link" ? <a href={open.href} {...outside} dir="ltr" className="underline underline-offset-2 hover:text-torii">{text}</a> : <bdi>{text}</bdi>}
        </p>
        {c.note !== undefined && <p className="text-sm text-stone wrap-anywhere"><bdi>{c.note}</bdi></p>}
        {c.kind === "link" && c.secret && <p className="text-xs text-stone">{t("capture.list.hidden")}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={`text-sm ${c.project === undefined ? "text-stone" : "font-semibold"}`}>{c.project === undefined ? t("capture.list.no") : <bdi title={c.project}>{folderName(c.project)}</bdi>}</span>
          <span className="ms-auto flex flex-wrap justify-end gap-2">
            {open?.as === "file" && <a href={open.href} download className={`${button} inline-flex items-center`}>{t("capture.list.save")}</a>}
            <button type="button" onClick={onPick} className={button}>{t(c.project === undefined ? "capture.list.choose" : "capture.list.move")}</button>
          </span>
        </div>
      </div>
    </li>
  );
}
