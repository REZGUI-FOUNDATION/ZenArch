// Settings card for the local model (#132): which assistant, the gateway address, the key, the model.
// The key is typed into a masked field, sent once on Save, then cleared; it is never kept in the browser.
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { getAssistant, saveAssistant, testConnection } from "../lib/assistant.ts";
import type { AssistantChoice, PublicAssistantSettings, TestResult } from "../lib/assistant.ts";
import type { T } from "../lib/i18n.ts";

const field = "w-full rounded-md border border-strong bg-paper px-3 py-1.5 text-sm placeholder:text-stone focus-visible:outline-2 focus-visible:outline-torii";
const small = "rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

export function LocalModelCard({ t }: { t: T }) {
  const [saved, setSaved] = useState<PublicAssistantSettings>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [choice, setChoice] = useState<AssistantChoice>("claude");
  const [enabled, setEnabled] = useState(false);
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [show, setShow] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [test, setTest] = useState<TestResult>();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string }>();

  const load = (s: PublicAssistantSettings) => {
    setSaved(s);
    setChoice(s.choice ?? "claude");
    setEnabled(s.local.enabled);
    setEndpoint(s.local.endpoint);
    setModel(s.local.model);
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
    const r = await saveAssistant({ choice, enabled, endpoint: endpoint.trim(), model, ...patch });
    setBusy(false);
    if (r.ok) { load(r.value); setNote({ bad: false, text: t(patch.key === "" ? "local.removed" : "local.saved") }); }
    else setNote({ bad: true, text: t("local.saveFailed", { why: r.error }) });
  };
  const check = async () => {
    setBusy(true);
    setTest(undefined);
    const r = await testConnection({ ...(endpoint.trim() !== "" ? { endpoint: endpoint.trim() } : {}), ...(key !== "" ? { key } : {}) });
    setBusy(false);
    setTest(r);
    if (r.ok) setModels(r.models);
  };
  const options = model !== "" && !models.includes(model) ? [model, ...models] : models;

  return (
    <fieldset className="border-b border-hairline py-5" aria-describedby="local-note">
      <legend className="float-start w-48 pe-4 font-semibold">{t("local.title")}</legend>
      {saved === undefined ? <p className="text-sm text-stone" role={loadFailed ? "alert" : undefined}>{t(loadFailed ? "local.loadFailed" : "local.loading")}</p> : (
        <div className="flex flex-col gap-3">
          <div role="radiogroup" aria-label={t("local.choice")} className="flex flex-wrap gap-2">
            {(["claude", "local"] as const).map((c) => (
              <label key={c} className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-torii ${c === choice ? "border-ink bg-ink text-paper" : "border-strong hover:border-ink"}`}>
                <input type="radio" name="assistant-choice" className="sr-only" checked={c === choice} onChange={() => setChoice(c)} />
                {t(c === "claude" ? "local.claude" : "local.local")}
              </label>
            ))}
          </div>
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
            <button type="button" disabled={busy || (endpoint.trim() === "" && saved.local.endpoint === "")} onClick={() => void check()} className={small}>{t("local.test")}</button>
            {test !== undefined && <p role="status" className={`text-sm ${test.ok ? "" : "text-torii"}`}>{test.ok ? t("local.connected", { n: test.models.length }) : t("local.testFailed", { why: test.error })}</p>}
          </div>
          <label className="flex flex-col gap-1 text-sm">{t("local.model")}
            <select value={model} onChange={(e) => setModel(e.target.value)} dir="ltr" className={field}>
              <option value="">{t("local.noModel")}</option>
              {options.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={busy} onClick={() => void save(key !== "" ? { key } : {})} className="rounded-md border border-ink bg-ink px-4 py-1.5 text-sm text-paper disabled:opacity-50">{t("local.save")}</button>
            {note !== undefined && <p role={note.bad ? "alert" : "status"} className={`text-sm ${note.bad ? "text-torii" : ""}`}>{note.text}</p>}
          </div>
        </div>
      )}
      <p id="local-note" className="mt-3 text-xs text-stone">{t("local.note")}</p>
    </fieldset>
  );
}
