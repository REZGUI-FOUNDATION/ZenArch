// The gateway panel in the Agents tab (P5-071): OmniRoute and FreeLLMAPI up or down with their models, and one box to ask a
// saved, ready gateway once. The answer is plain text in a box marked as an untrusted draft, kept in this page only.
// Gateway models are helpers: nothing here makes one the lead. Shown on the PC only (the ask is a write).
import { Check, Copy, RotateCw, Send } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { testConnection } from "../lib/assistant.ts";
import { detect, openConnect } from "../lib/connect-call.ts";
import { DOT_WORD } from "../lib/connect-screen.ts";
import type { Found } from "../lib/connect-screen.ts";
import { askable, askGateway, defaultGateway, gatewayIdOf, panelTiles } from "../lib/gateway-panel.ts";
import type { AskOutcome } from "../lib/gateway-panel.ts";
import { wordsOf } from "../lib/error-words.ts";
import type { T } from "../lib/i18n.ts";
import { gatewayCollapsed } from "../lib/opt-in.ts";
import { DotWord } from "./ConnectTiles.tsx";

const field = "w-full rounded-md border border-strong bg-paper px-3 py-2 text-sm outline-offset-2 focus-visible:outline-2";
const button = "inline-flex min-h-9 items-center gap-2 rounded-md border border-strong px-3 py-1.5 text-sm transition-transform duration-150 ease-out hover:border-ink active:scale-[0.97] disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100 max-sm:min-h-11";

function Copier({ text, t }: { text: string; t: T }) {
  const [done, setDone] = useState(false);
  const copy = () => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, () => undefined); };
  return (
    <button type="button" onClick={copy} className={button}>
      {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}<span aria-live="polite">{t(done ? "welcome.copied" : "welcome.copy")}</span>
    </button>
  );
}

export function GatewayPanel({ t }: { t: T }) {
  const [rows, setRows] = useState<Found[] | undefined>();
  const [seeking, setSeeking] = useState(true);
  const [picked, setPicked] = useState<string | undefined>();
  const [models, setModels] = useState<string[] | undefined>();
  const [model, setModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<AskOutcome | undefined>();
  const modelsFor = useRef<string | undefined>(undefined);

  const look = useCallback(async () => {
    setSeeking(true);
    const found = await detect();
    if (found !== undefined) setRows(found.rows);
    setSeeking(false);
  }, []);
  useEffect(() => { void look(); }, [look]);

  const tiles = panelTiles(rows);
  const usable = askable(tiles);
  const id = picked !== undefined && usable.some((u) => gatewayIdOf(u) === picked) ? picked : gatewayIdOf(defaultGateway(tiles));

  useEffect(() => {
    modelsFor.current = id;
    setModels(undefined); setModel("");
    if (id === undefined) return;
    void testConnection({ id }).then((r) => {
      if (modelsFor.current !== id) return; // another gateway was picked meanwhile
      const list = r.ok ? r.models : [];
      setModels(list); setModel(list[0] ?? "");
    });
  }, [id]);

  const send = async () => {
    if (id === undefined || model === "" || prompt.trim() === "" || busy) return;
    setBusy(true); setOut(undefined);
    setOut(await askGateway({ gatewayId: id, model, prompt }));
    setBusy(false);
  };

  if (rows === undefined) return null; // no answer yet, or none ever: nothing to show
  if (gatewayCollapsed(tiles)) {
    return (
      <p className="mt-8 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone">{t("gw.absent")}
        <button type="button" onClick={() => void look()} disabled={seeking} className="underline underline-offset-2 hover:text-torii disabled:opacity-60 max-sm:min-h-11">{t(seeking ? "gw.checking" : "gw.check")}</button>
      </p>
    );
  }
  return (
    <section aria-labelledby="gw-title" className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="gw-title" className="text-lg font-semibold">{t("gw.title")}</h2>
        <button type="button" onClick={() => void look()} disabled={seeking} className={button}><RotateCw size={15} strokeWidth={2} aria-hidden />{t(seeking ? "gw.checking" : "gw.check")}</button>
      </div>
      <p className="mt-1 text-sm text-stone">{t("gw.hint")}</p>
      <ul className="mt-3 grid gap-2">
        {tiles.map((x) => (
          <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-hairline bg-raised px-3 py-2 text-sm">
            <span className="font-semibold"><bdi>{x.name}</bdi></span>
            <DotWord dot={seeking && rows === undefined ? "seek" : x.dot} word={t(seeking && rows === undefined ? "cs.dot.seek" : DOT_WORD[x.dot])} />
            {x.dot === "ready" && x.models !== undefined && <span className="tabular-nums text-stone">{t("gw.models", { n: x.models })}</span>}
            {x.dot !== "off" && !x.saved && <span className="flex flex-wrap items-center gap-2 text-stone">{t("gw.connectFirst")}<button type="button" onClick={openConnect} className="underline underline-offset-2 hover:text-torii max-sm:min-h-11">{t("gw.connect")}</button></span>}
          </li>
        ))}
      </ul>
      <h3 className="mt-5 font-semibold">{t("gw.ask")}</h3>
      {usable.length === 0 ? <p className="mt-1 text-sm text-stone">{t("gw.none")}</p> : (
        <div className="mt-2 grid max-w-2xl gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">{t("gw.which")}
              <select className={field} value={id ?? ""} onChange={(e) => setPicked(e.target.value)}>{usable.map((u) => <option key={u.id} value={gatewayIdOf(u)}>{u.name}</option>)}</select>
            </label>
            <label className="grid gap-1 text-sm">{t("gw.model")}
              <select className={field} value={model} onChange={(e) => setModel(e.target.value)} disabled={models === undefined || models.length === 0}>
                {models === undefined ? <option>{t("gw.reading")}</option> : models.length === 0 ? <option>{t("gw.noModels")}</option> : models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-sm">{t("gw.prompt")}
            <textarea className={`${field} min-h-24`} dir="auto" rows={4} maxLength={20000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          </label>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => void send()} disabled={busy || model === "" || prompt.trim() === ""} className={button}><Send size={15} aria-hidden className="rtl:-scale-x-100" />{t("gw.send")}</button>
            {busy && <span role="status" className="text-sm text-stone">{t("gw.waiting")}</span>}
          </div>
        </div>
      )}
      {out?.ok === false && <p role="alert" className="mt-3 text-sm">{t(wordsOf(out.code).sentence)}</p>}
      {out?.ok === true && (
        <div className="mt-3 max-w-2xl rounded-lg border border-ochre bg-raised p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2"><strong className="rounded border border-ochre px-1.5 py-0.5 text-xs">{t("gw.draft")}</strong><span className="text-stone"><bdi>{t("gw.from", { model: out.draft.model, gateway: out.draft.gatewayName })}</bdi></span></span>
            <Copier text={out.draft.text} t={t} />
          </div>
          <p className="mt-2 text-stone"><bdi>{t("gw.warning", { model: out.draft.model })}</bdi></p>
          <pre dir="auto" className="mt-2 whitespace-pre-wrap break-words font-sans">{out.draft.text}</pre>
        </div>
      )}
    </section>
  );
}
