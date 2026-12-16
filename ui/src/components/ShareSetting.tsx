// "Help develop ZenArch" in Settings (P6-103, design docs/design/P6-091-shared-learning.md, "Consent"): what is shared
// and what never is, the three choices, one card at most, and everything that was sent. On the PC only.
import { useCallback, useState } from "react";
import { clock } from "../lib/format.ts";
import type { Health } from "../lib/health.ts";
import { faultText } from "../lib/health-words.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { offerOf, postShare, symptomOf, takeWanted } from "../lib/share.ts";
import type { Opened, Sent, ShareDone, ShareMode, ShareView } from "../lib/share.ts";
import { quiet, Sure } from "./HealthParts.tsx";
import { Choice } from "./Settings.tsx";
import { OpenedCard, ShareCard } from "./ShareCard.tsx";
import { Status } from "./Status.tsx";

const KIND = { opened: "idle", sending: "working", sent: "done", found: "done", unknown: "stuck", failed: "stuck" } as const;

export function ShareSetting({ health, onHealth, t, lang }: { health: Health | undefined; onHealth: (h: Health) => void; t: T; lang: Lang }) {
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string>();
  const [sure, setSure] = useState(false);
  const [opened, setOpened] = useState<Opened>();
  const title = useCallback((el: HTMLElement | null) => {
    if (el === null || !takeWanted()) return;
    requestAnimationFrame(() => el.scrollIntoView({ block: "start" })); // after App took the new place to its top
    el.focus({ preventScroll: true });
  }, []);
  const share = health?.share;
  if (health === undefined || share === undefined) return null;

  const send = async (body: object): Promise<ShareDone> => {
    setBusy(true);
    setWhy(undefined);
    const r = await postShare(body);
    setBusy(false);
    if (r.share !== undefined) onHealth({ ...health, share: r.share });
    if (!r.ok) setWhy(r.why === "" ? t("health.offline") : r.why);
    return r;
  };
  const choose = async (mode: ShareMode) => { await send({ op: "mode", mode, confirm: true }); setSure(false); };
  const offer = opened === undefined ? offerOf(share) : undefined;
  return (
    <section aria-labelledby="share-title" className="border-b border-hairline py-5">
      <h2 id="share-title" ref={title} tabIndex={-1} className="w-fit scroll-mt-28 font-semibold">{t("share.title")}</h2>
      <p className="mt-1 max-w-prose text-sm">{t("share.intro")}</p>
      <dl className="mt-3 max-w-prose space-y-1 text-sm text-stone">
        <div><dt className="inline font-semibold text-ink">{t("share.what")}: </dt><dd className="inline">{t("share.whatList")}</dd></div>
        <div><dt className="inline font-semibold text-ink">{t("share.not")}: </dt><dd className="inline">{t("share.notList")}</dd></div>
      </dl>
      {share.damaged ? <p className="mt-4 max-w-prose text-sm">{t("share.damaged")}</p> : (
        <>
          <div className="mt-4">
            <Choice<ShareMode> bare named legend={t("share.mode")} value={share.mode} onPick={(m) => (m === "always" ? setSure(true) : void choose(m))}
              options={[["ask", t("share.mode.ask")], ["always", t("share.mode.always")], ["never", t("share.mode.never")]]} />
          </div>
          {share.mode === "always" && share.waits !== null && <p className="mt-3 max-w-prose text-sm" role="status">{t(`share.waits.${share.waits}`, { n: share.maxAWeek })}</p>}
          {why !== undefined && <p role="alert" className="mt-3 max-w-prose text-sm text-torii">{t("health.failed", { why })}</p>}
          {offer !== undefined && <ShareCard key={offer.id} offer={offer} others={share.ready.length - 1} busy={busy} onSend={send} onOpened={setOpened} t={t} />}
          {opened !== undefined && <OpenedCard opened={opened} onDone={() => setOpened(undefined)} t={t} />}
          <SentList share={share} busy={busy} onSend={send} t={t} lang={lang} />
        </>
      )}
      {sure && (
        <Sure title={t("share.sure")} yes={t("share.sure.yes")} busy={busy} t={t} onNo={() => setSure(false)} onYes={() => void choose("always")}
          lines={[t("share.sure.public"), t("share.sure.limit", { n: share.maxAWeek }), t("share.sure.gh"), t("share.sure.off")]} />
      )}
    </section>
  );
}

function SentList({ share, busy, onSend, t, lang }: { share: ShareView; busy: boolean; onSend: (body: object) => Promise<ShareDone>; t: T; lang: Lang }) {
  return (
    <>
      <h3 className="mt-5 text-sm font-semibold">{t("share.sent")}</h3>
      {share.sent.length === 0 ? <p className="mt-1 text-sm text-stone">{t("share.sent.none")}</p> : (
        <ul className="mt-2 divide-y divide-hairline border-y border-hairline text-sm">
          {share.sent.map((s) => <SentRow key={`${s.id}:${s.at}`} s={s} busy={busy} onSeen={() => void onSend({ op: "seen", id: s.id })} t={t} lang={lang} />)}
        </ul>
      )}
      {share.never.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="w-fit cursor-pointer">{t("share.refused", { n: share.never.length })}</summary>
          <ul className="mt-2 space-y-2">
            {share.never.map((id) => (
              <li key={id} className="flex flex-wrap items-center gap-3"><span>{faultText(symptomOf(id), t)}</span>
                <button type="button" disabled={busy} onClick={() => void onSend({ op: "again", id })} className={quiet}>{t("share.refused.again")}</button></li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

function SentRow({ s, busy, onSeen, t, lang }: { s: Sent; busy: boolean; onSeen: () => void; t: T; lang: Lang }) {
  return (
    <li className="py-3">
      {!s.seen && <p className="mb-1 font-semibold">{t("share.sent.new")}</p>}
      <p className="flex flex-wrap items-baseline gap-x-3"><span>{faultText(symptomOf(s.id), t)}</span><span className="text-stone tabular-nums">{clock(s.at, lang)}</span></p>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 [&>span]:whitespace-normal">
        <Status kind={KIND[s.state]} word={t(`share.state.${s.state}`)} />
        {s.link !== null && <a href={s.link} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2 hover:text-torii">{t("share.sent.link")}</a>}
      </p>
      <details className="mt-1" {...(s.seen ? {} : { open: true })}>
        <summary className="w-fit cursor-pointer text-stone">{t("share.sent.file")}</summary>
        <pre dir="ltr" className="mt-2 max-h-64 overflow-auto rounded-md border border-hairline bg-sunken p-3 font-mono text-xs">{s.text}</pre>
      </details>
      {!s.seen && <button type="button" disabled={busy} onClick={onSeen} className={`${quiet} mt-2`}>{t("share.sent.seen")}</button>}
    </li>
  );
}
