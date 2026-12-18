// The bots registry in the Agents tab (P6-063, design docs/design/P6-060-bot-profile.md): each bot profile
// with its channel, what it may do, when it asks and its highest level, and its heartbeat from the register.
// Adding and changing open the form (P6-073); removing asks once more. The server takes each only from the human
// and audits it.
import { useEffect, useRef, useState } from "react";
import { Reading } from "./WaitingMark.tsx";
import { type Bot, fetchBots, removeBot } from "../lib/bots.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";
import type { Heartbeat, RegisterRow } from "../lib/register.ts";
import { th, td } from "./Sessions.tsx";
import { BotForm } from "./BotForm.tsx";
import { Shape } from "./Status.tsx";
import { whyWords } from "../lib/why.ts";

/** The heartbeat as a shape and a word (the colour never comes alone): live filled, quiet hollow, unknown dashed, gone none. */
export function Beat({ beat, word }: { beat: Heartbeat; word: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {beat === "live" && <Shape kind="working" />}
      {beat === "quiet" && <Shape kind="idle" />}
      {beat === "unknown" && <Shape kind="unknown" />}
      <span>{word}</span>
    </span>
  );
}

const COLS: Key[] = ["col.agent", "bots.col.channel", "bots.col.can", "bots.col.autonomy", "bots.col.ceiling", "col.heartbeat"];
const btn = "min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink focus-visible:outline-2 disabled:opacity-50";

export function Bots({ t, lang, register, version }: { t: T; lang: Lang; register: Map<string, RegisterRow>; version: string }) {
  const [bots, setBots] = useState<Bot[]>();
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<{ bot?: Bot }>();
  const title = useRef<HTMLHeadingElement>(null);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();
  useEffect(() => {
    let alive = true;
    void fetchBots().then((b) => { if (alive && b !== undefined) setBots(b); });
    return () => { alive = false; };
  }, [version]);
  if (bots === undefined) return <Reading t={t} label={t("wait.read")} className="mt-4" />;
  const sep = lang === "ar" ? "، " : ", ";
  const remove = async (b: Bot): Promise<void> => {
    setBusy(true);
    const r = await removeBot(b.id);
    setBusy(false);
    setAsking(undefined);
    if (r.ok) setBots(r.bots);
    setNote(r.ok ? { bad: false, text: t("bots.removed", { name: b.name }) } : { bad: true, text: t("bots.failed", { why: r.why === undefined ? t("bots.offline") : whyWords(r.why, t) }) });
  };
  const open = (bot?: Bot) => { setForm(bot === undefined ? {} : { bot }); setNote(undefined); setAsking(undefined); };
  const close = () => { setForm(undefined); title.current?.focus(); };
  const saved = (b: Bot) => {
    setBots((list = []) => (list.some((x) => x.id === b.id) ? list.map((x) => (x.id === b.id ? b : x)) : [...list, b]));
    setNote({ bad: false, text: t("bots.saved", { name: b.name }) });
    close();
  };
  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bots-title" ref={title} tabIndex={-1} className="text-lg font-semibold focus:outline-none">{t("bots.title")}</h2>
        {form === undefined && <button type="button" className={btn} onClick={() => open()}>{t("bots.add")}</button>}
      </div>
      {form !== undefined && <BotForm key={form.bot?.id ?? ""} t={t} bot={form.bot} taken={bots.map((b) => b.id)} onSaved={saved} onCancel={close} />}
      {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`mt-2 text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
      {bots.length === 0 ? <p className="mt-2 text-stone">{t("bots.none")}</p> : (
        <div className="relative mt-2 overflow-x-auto rounded-lg border border-hairline">
          <table aria-labelledby="bots-title" className="w-full text-sm">
            <thead className="border-b border-hairline bg-raised">
              <tr>{COLS.map((k) => <th key={k} scope="col" className={`${th} text-start`}>{t(k)}</th>)}<th scope="col" className={th}><span className="sr-only">{t("bots.remove")}</span></th></tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {bots.map((b) => {
                const reg = register.get(`bot:${b.id}`);
                return (
                  <tr key={b.id}>
                    <td className={`${td} font-semibold`}><bdi>{b.name}</bdi></td>
                    <td className={td}>{b.channel === "none" ? t("bots.noChannel") : <bdi className="font-mono text-xs">{b.channel}</bdi>}</td>
                    <td className={`${td} font-mono text-xs text-stone`}><bdi>{b.capabilities.join(sep)}</bdi></td>
                    <td className={td}>{t(b.autonomy === "ask" ? "bots.ask" : "bots.rules")}</td>
                    <td className={td}><span className="font-mono text-xs">{b.ceiling}</span> <span className="text-stone">{t(`risk.${b.ceiling}`)}</span></td>
                    <td className={`${td} text-stone`}>{reg === undefined ? t("notRecorded") : <Beat beat={reg.heartbeat} word={t(`beat.${reg.heartbeat}`)} />}</td>
                    <td className={`${td} text-end`}>
                      {asking === b.id ? (
                        <span role="group" aria-label={t("bots.removeConfirm", { name: b.name })} className="inline-flex min-w-36 flex-wrap items-center justify-end gap-2">
                          <span>{t("bots.removeConfirm", { name: b.name })}</span>
                          <button type="button" className={btn} disabled={busy} onClick={() => void remove(b)}>{t("bots.removeYes")}</button>
                          <button type="button" className={btn} disabled={busy} onClick={() => setAsking(undefined)}>{t("bots.cancel")}</button>
                        </span>
                      ) : (
                        <span className="inline-flex flex-nowrap items-center justify-end gap-2">
                          <button type="button" className={btn} aria-label={t("bots.changeLabel", { name: b.name })} onClick={() => open(b)}>{t("bots.change")}</button>
                          <button type="button" className={btn} onClick={() => { setAsking(b.id); setNote(undefined); }}>{t("bots.remove")}</button>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
