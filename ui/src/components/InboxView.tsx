// The inbox view (P6-045), under the Needs-you list: everything that arrived in one list, each item once, with
// a filter by channel. Three groups: to do (answered in the list above), unread, read. Titles only, masked by
// the server's send gate. Marking read or unread is the human's; a failure says so and changes nothing.
import { useCallback, useEffect, useState } from "react";
import { channelsOf, fetchArrived, filterChannel, groupsOf, markArrived, splitChannel } from "../lib/arrived.ts";
import type { Arrived, ArrivedItem } from "../lib/arrived.ts";
import { clock } from "../lib/format.ts";
import type { Key, Lang, T } from "../lib/i18n.ts";

const POLL_MS = 15_000;

export const channelWord = (id: string, t: T): string => {
  const { family, name } = splitChannel(id);
  return t(`arrived.ch.${family}` as Key, { name });
};

function Row({ item, t, lang, onMark }: { item: ArrivedItem; t: T; lang: Lang; onMark: (i: ArrivedItem) => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
      <span className="rounded-full border border-hairline px-2 text-xs">{t(`arrived.kind.${item.kind}` as Key)}</span>
      <span className="min-w-0 flex-1 break-words font-semibold"><bdi>{item.title}</bdi></span>
      <span className="text-xs text-stone"><bdi>{channelWord(item.channel, t)}</bdi> · {clock(item.at, lang)}</span>
      {!item.todo && <button type="button" onClick={() => onMark(item)} className="min-h-9 rounded-md border border-strong px-3 text-xs hover:border-ink">{item.read ? t("arrived.markUnread") : t("arrived.markRead")}</button>}
    </li>
  );
}

export function InboxView({ t, lang, version }: { t: T; lang: Lang; version: string }) {
  const [data, setData] = useState<Arrived>();
  const [failed, setFailed] = useState(false);
  const [channel, setChannel] = useState<string>();
  const [why, setWhy] = useState<string>();
  const load = useCallback(() => fetchArrived().then((a) => { if (a) { setData(a); setFailed(false); } else setFailed(true); }), []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load, version]);
  const mark = async (i: ArrivedItem) => {
    const r = await markArrived(i.id, !i.read);
    setWhy(r.ok ? undefined : r.why);
    if (r.ok) await load();
  };
  const channels = data ? channelsOf(data.items) : [];
  const shown = data ? filterChannel(data.items, channelOk(channel, channels) ? channel : undefined) : [];
  const g = groupsOf(shown);
  const chip = (id: string | undefined, label: string) => (
    <button key={id ?? "all"} type="button" role="radio" aria-checked={channel === id} onClick={() => setChannel(id)}
      className={`min-h-9 whitespace-nowrap rounded-full px-3 text-sm ${channel === id ? "bg-raised font-semibold text-ink shadow-[0_0_0_1px_var(--hairline)]" : "text-stone hover:text-ink"}`}>{label}</button>
  );
  const group = (key: "todo" | "unread" | "read", items: ArrivedItem[]) => items.length > 0 && (
    <section key={key} aria-label={t(`arrived.${key}` as Key)} className="mt-4">
      <h3 className="text-sm font-semibold">{t(`arrived.${key}` as Key)} <span className="font-normal text-stone tabular-nums">{items.length}</span></h3>
      {key === "todo" && <p className="text-xs text-stone">{t("arrived.todoWhere")}</p>}
      <ul className="divide-y divide-hairline">{items.map((i) => <Row key={i.id} item={i} t={t} lang={lang} onMark={(x) => void mark(x)} />)}</ul>
    </section>
  );
  return (
    <section aria-labelledby="arrived-title" className="border-t border-hairline py-6">
      <h2 id="arrived-title" className="text-lg font-semibold">{t("arrived.title")}</h2>
      <p className="mt-1 text-sm text-stone">{t("arrived.hint")}</p>
      {data === undefined ? <p className="mt-3 text-sm text-stone">{failed ? t("arrived.failed") : t("arrived.loading")}</p> : (
        <>
          {channels.length > 1 && (
            <div role="radiogroup" aria-label={t("arrived.filter")} className="mt-3 flex w-full gap-1 overflow-x-auto rounded-full border border-hairline bg-sunken p-0.5">
              {chip(undefined, t("arrived.all"))}
              {channels.map((c) => chip(c, channelWord(c, t)))}
            </div>
          )}
          {shown.length === 0 ? <p className="mt-3 text-sm text-stone">{channel === undefined ? t("arrived.none") : t("arrived.noneIn")}</p> : (["todo", "unread", "read"] as const).map((k) => group(k, g[k]))}
          {data.more > 0 && <p className="mt-2 text-xs text-stone">{t("arrived.more", { n: data.more })}</p>}
          {failed && <p role="alert" className="mt-2 text-xs text-torii">{t("arrived.failed")}</p>}
          {why !== undefined && <p role="alert" className="mt-2 text-xs text-torii">{t("arrived.markFailed", { why })}</p>}
        </>
      )}
    </section>
  );
}

const channelOk = (c: string | undefined, all: readonly string[]): c is string => c !== undefined && all.includes(c);
