// Settings card for the local model (#132): the gateway address, the key, the model. The assistant choice
// itself is the Settings row and the welcome card (prefs.assistant, saved to the home by useAssistantSync).
// The key is typed into a masked field, sent once on Save, then cleared; it is never kept in the browser.
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useRetry } from "../hooks/useRetry.ts";
import { ASSISTANT_SAVED, getAssistant, saveAssistant, testConnection } from "../lib/assistant.ts";
import type { PublicAssistantSettings, TestResult } from "../lib/assistant.ts";
import type { T } from "../lib/i18n.ts";
import { GatewayList } from "./GatewayList.tsx";
import { ConnState, RetryButton } from "./LinkState.tsx";
import { Reading, WaitingMark } from "./WaitingMark.tsx";

const field = "w-full rounded-md border border-strong bg-paper px-3 py-1.5 text-sm placeholder:text-stone focus-visible:outline-2 focus-visible:outline-torii";
const small = "rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

export function LocalModelCard({ t }: { t: T }) {
  const [saved, setSaved] = useState<PublicAssistantSettings>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const [images, setImages] = useState(false);
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [test, setTest] = useState<TestResult>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();

  const load = (s: PublicAssistantSettings) => {
    setSaved(s);
    setEnabled(s.local.enabled);
    setEndpoint(s.local.endpoint);
    setModel(s.local.model);
    setImages(s.local.images);
    setKey("");
    setShow(false);
  };
  useEffect(() => {
    let alive = true;
    void getAssistant().then((r) => { if (!alive) return; if (r.ok) load(r.value); else setLoadFailed(true); });
    return () => { alive = false; };
  }, []);

  const save = async (patch: { key?: string }) => {
    setBusy(true);
    setNote(undefined);
    const r = await saveAssistant({ enabled, endpoint: endpoint.trim(), model, images, ...patch });
    setBusy(false);
    if (r.ok) { load(r.value); window.dispatchEvent(new Event(ASSISTANT_SAVED)); setNote({ bad: false, text: t(patch.key === "" ? "local.removed" : "local.saved") }); }
    else setNote({ bad: true, text: t("local.saveFailed", { why: r.error }) });
  };
  const [testing, setTesting] = useState(false);
  const check = async () => {
    setBusy(true);
    setTesting(true);
    const r = await testConnection({ ...(endpoint.trim() !== "" ? { endpoint: endpoint.trim() } : {}), ...(key !== "" ? { key } : {}) });
    setBusy(false);
    setTesting(false);
    setTest(r);
    if (r.ok) setModels(r.models);
  };
  const [asked, retry] = useRetry(check);
  const options = model !== "" && !models.includes(model) ? [model, ...models] : models;

  return (
    <fieldset className="border-b border-hairline py-5" aria-describedby="local-note">
      <legend className="float-start w-48 pe-4 font-semibold">{t("local.title")}</legend>
      {saved === undefined ? loadFailed ? <p className="text-sm text-stone" role="alert">{t("local.loadFailed")}</p> : <Reading t={t} label={t("local.loading")} /> : (
        <div className="flex flex-col gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" role="switch" className="size-4 accent-ink" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            {t("local.use")}
          </label>
          <label className="flex flex-col gap-1 text-sm">{t("local.endpoint")}
            <input type="url" dir="ltr" value={endpoint} placeholder="http://127.0.0.1:11434/v1" autoComplete="off" spellCheck={false}
              onChange={(e) => { setEndpoint(e.target.value); setTest(undefined); }} className={field} />
          </label>
          <div className="flex flex-col gap-1 text-sm">
            <label htmlFor="local-key">{t("local.key")}</label>
            <div className="flex gap-2">
              <input id="local-key" type={show ? "text" : "password"} dir="ltr" value={key} autoComplete="off" spellCheck={false}
                placeholder={saved.local.keySet ? t("local.keySaved") : ""} onChange={(e) => setKey(e.target.value)} className={field} />
              <button type="button" onClick={() => setShow(!show)} aria-pressed={show} aria-label={t(show ? "local.hideKey" : "local.showKey")} className={small}>
                {show ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
              </button>
              {saved.local.keySet && <button type="button" disabled={busy} onClick={() => void save({ key: "" })} className={`${small} shrink-0`}>{t("local.removeKey")}</button>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {test?.ok !== false && <button type="button" disabled={busy || (endpoint.trim() === "" && saved.local.endpoint === "")} onClick={() => void check()} className={small}>{t("local.test")}</button>}
            {test?.ok === false && <RetryButton asked={asked} onRetry={retry} about={t("local.title")} t={t} />}
            {testing && <WaitingMark words size={20} label={t("wait.test")} what={t("wait.test.slow")} />}
            {test !== undefined && <p role="status" className="text-sm"><ConnState phase={test.ok ? "live" : "lost"} more={test.ok ? t("local.models", { n: test.models.length }) : test.error} t={t} /></p>}
          </div>
          <label className="flex flex-col gap-1 text-sm">{t("local.model")}
            <select value={model} onChange={(e) => setModel(e.target.value)} dir="ltr" className={field}>
              <option value="">{t("local.noModel")}</option>
              {options.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" role="switch" className="size-4 accent-ink" checked={images} onChange={(e) => setImages(e.target.checked)} />
            {t("local.images")}
          </label>
          <p className="-mt-2 text-xs text-stone">{t("local.imagesHint")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={() => void save(key !== "" ? { key } : {})} className="rounded-md border border-ink bg-ink px-4 py-1.5 text-sm text-paper disabled:opacity-50">{t("local.save")}</button>
            {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
          </div>
          <GatewayList t={t} saved={saved} onSaved={(s) => { load(s); window.dispatchEvent(new Event(ASSISTANT_SAVED)); }} />
        </div>
      )}
      <p id="local-note" className="mt-3 text-xs text-stone">{t("local.note")}</p>
    </fieldset>
  );
}
