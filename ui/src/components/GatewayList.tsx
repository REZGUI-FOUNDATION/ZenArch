// The saved local gateways (P1-096, #247): one row per gateway with test, edit and remove, and a form to
// add or edit one. The key is typed into a masked field, sent once on Save, then cleared; never kept here.
import { useState } from "react";
import { useRetry } from "../hooks/useRetry.ts";
import { removeGateway, saveGateway, testConnection } from "../lib/assistant.ts";
import type { PublicAssistantSettings, SavedGateway, TestResult } from "../lib/assistant.ts";
import type { T } from "../lib/i18n.ts";
import { ConnState, RetryButton } from "./LinkState.tsx";

const field = "w-full rounded-md border border-strong bg-paper px-3 py-1.5 text-sm placeholder:text-stone focus-visible:outline-2 focus-visible:outline-torii";
const small = "rounded-md border border-strong px-2.5 py-1 text-xs hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";
const tag = "rounded-full border border-hairline px-2 py-0.5 text-xs text-stone";

interface Draft { id?: string; name: string; endpoint: string; key: string; images: boolean }
const EMPTY: Draft = { name: "", endpoint: "", key: "", images: false };

/** The state of one gateway after a test, as every connection shows it (P6-109). */
function Tested({ g, r, onCheck, t }: { g: SavedGateway; r: TestResult; onCheck: () => Promise<void>; t: T }) {
  const [asked, retry] = useRetry(onCheck);
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 text-xs">
      <ConnState phase={r.ok ? "live" : "lost"} more={r.ok ? t("local.models", { n: r.models.length }) : r.error} t={t} />
      {!r.ok && <RetryButton asked={asked} onRetry={retry} about={g.name} t={t} />}
    </div>
  );
}

export function GatewayList({ t, saved, onSaved }: { t: T; saved: PublicAssistantSettings; onSaved: (s: PublicAssistantSettings) => void }) {
  const [draft, setDraft] = useState<Draft>();
  const [tests, setTests] = useState<Record<string, TestResult>>({});
  const [removing, setRemoving] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();

  const done = (r: { ok: true; value: PublicAssistantSettings } | { ok: false; error: string }, text: string): boolean => {
    if (!r.ok) { setNote({ bad: true, text: t("local.saveFailed", { why: r.error }) }); return false; }
    onSaved(r.value);
    setNote({ bad: false, text });
    return true;
  };
  const submit = async (d: Draft) => {
    setBusy(true);
    setNote(undefined);
    const r = await saveGateway({ ...(d.id !== undefined ? { id: d.id } : {}), name: d.name, endpoint: d.endpoint.trim(), images: d.images, ...(d.key !== "" ? { key: d.key } : {}) });
    setBusy(false);
    if (done(r, t("local.gatewaySaved"))) setDraft(undefined);
  };
  const remove = async (g: SavedGateway) => {
    if (removing !== g.id) return setRemoving(g.id);
    setBusy(true);
    setRemoving(undefined);
    const r = await removeGateway(g.id);
    setBusy(false);
    done(r, t("local.gatewayRemoved"));
  };
  const check = async (id: string) => {
    setBusy(true);
    const r = await testConnection({ id });
    setBusy(false);
    setTests((all) => ({ ...all, [id]: r }));
  };
  const edit = (g: SavedGateway) => { setDraft({ id: g.id, name: g.name, endpoint: g.endpoint, key: "", images: g.images }); setRemoving(undefined); };

  return (
    <section className="flex flex-col gap-2" aria-labelledby="gateways-title">
      <h3 id="gateways-title" className="text-sm font-semibold">{t("local.gateways")}</h3>
      {saved.gateways.length === 0 && <p className="text-sm text-stone">{t("local.noGateways")}</p>}
      <ul className="flex flex-col divide-y divide-hairline rounded-md border border-hairline">
        {saved.gateways.map((g) => {
          const r = tests[g.id];
          return (
            <li key={g.id} className="flex flex-col gap-1 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{g.name}</span>
                {g.id === saved.active && <span className={tag}>{t("local.active")}</span>}
                {g.keySet && <span className={tag}>{t("local.keyTag")}</span>}
                <span className="ms-auto flex gap-1.5">
                  <button type="button" disabled={busy} onClick={() => void check(g.id)} className={small}>{t("local.testShort")}</button>
                  <button type="button" disabled={busy} onClick={() => edit(g)} className={small}>{t("local.edit")}</button>
                  <button type="button" disabled={busy} onClick={() => void remove(g)} className={`${small} ${removing === g.id ? "border-torii text-torii" : ""}`}>
                    {t(removing === g.id ? "local.confirmRemove" : "local.remove")}
                  </button>
                </span>
              </div>
              <span dir="ltr" className="text-start text-xs text-stone">{g.endpoint}</span>
              {r !== undefined && <Tested g={g} r={r} onCheck={() => check(g.id)} t={t} />}
            </li>
          );
        })}
      </ul>
      {draft === undefined ? (
        <button type="button" disabled={busy || saved.gateways.length >= 10} onClick={() => setDraft(EMPTY)} className={`${small} self-start`}>{t("local.addGateway")}</button>
      ) : (
        <form className="flex flex-col gap-2 rounded-md border border-strong p-3" onSubmit={(e) => { e.preventDefault(); void submit(draft); }}>
          <label className="flex flex-col gap-1 text-sm">{t("local.gatewayName")}
            <input value={draft.name} maxLength={60} autoComplete="off" onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm">{t("local.endpoint")}
            <input type="url" dir="ltr" required value={draft.endpoint} placeholder="http://127.0.0.1:11434/v1" autoComplete="off" spellCheck={false}
              onChange={(e) => setDraft({ ...draft, endpoint: e.target.value })} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm">{t("local.key")}
            <input type="password" dir="ltr" value={draft.key} autoComplete="off" spellCheck={false} onChange={(e) => setDraft({ ...draft, key: e.target.value })}
              placeholder={saved.gateways.find((g) => g.id === draft.id)?.keySet === true ? t("local.keySaved") : ""} className={field} />
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" role="switch" className="size-4 accent-ink" checked={draft.images} onChange={(e) => setDraft({ ...draft, images: e.target.checked })} />
            {t("local.images")}
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="rounded-md border border-ink bg-ink px-3 py-1 text-sm text-paper disabled:opacity-50">{t("local.save")}</button>
            <button type="button" disabled={busy} onClick={() => setDraft(undefined)} className={small}>{t("local.cancel")}</button>
          </div>
        </form>
      )}
      {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
    </section>
  );
}
