// The connect screen (P6-134, docs/design/P6-125-connect-first.md, the board's drawing connect-0.2.3.html): the first full page
// until an assistant is connected, and one click away afterwards. It looks for gateways by itself, chooses the best one, and
// connects it with one big button. A person who is young, not technical and easily bored sees one thing at a time.
import { useEffect, useRef, useState } from "react";
import { useClaudeChat } from "../hooks/useClaudeChat.ts";
import { useConnect } from "../hooks/useConnect.ts";
import { chooseTile, currentTile, isHeadless, leadOf, markDots } from "../lib/connect-screen.ts";
import type { Arrived } from "../lib/connect-steps.ts";
import type { Lang, T } from "../lib/i18n.ts";
import { BigMark } from "./BigMark.tsx";
import { ClaudeTile, GatewayTile, SoonTile } from "./ConnectTiles.tsx";
import { ConnectMore } from "./ConnectMore.tsx";
import { ConnectRun } from "./ConnectRun.tsx";

interface Props {
  t: T;
  lang: Lang;
  /** The steps ended well. `name` is the gateway's name. */
  onArrived: (a: Arrived, name: string) => void;
  /** Claude is chosen: headless Claude answered its check (`thread` holds its hello), or the channel flow is connected. */
  onClaude: (thread?: string) => void;
  /** "Look around first, without a model". */
  onSkip: () => void;
  /** The language switch at the top: a language, or undefined for the browser's. */
  onLang: (l: Lang | undefined) => void;
  /** Opened later from the top bar or Settings: a way back to the page that was open. */
  onClose?: () => void;
  /** The browser's assistant choice: the one that answers now stays chosen (board 18/12/2026). */
  assistant?: string | undefined;
}

export function ConnectScreen({ t, lang, onArrived, onClaude, onSkip, onClose, onLang, assistant }: Props) {
  const c = useConnect(lang, onArrived, assistant);
  const { tiles, chosen, seeking, run, aimed } = c;
  const tile = tiles.find((x) => x.id === chosen);
  const chat = useClaudeChat(true);
  // The assistant that answers now is chosen: the big button keeps it, and changes only when another tile is picked.
  const keeps = onClose !== undefined && chosen !== "" && currentTile(tiles, c.claude, c.current) === chosen && !(chosen === "claude" && c.claude === "connected" && chat === "no-answer");
  const lead = leadOf(tiles, chosen, seeking, chosen === "claude" && c.claude === "connected" ? chat : undefined, keeps);
  const go = useRef<HTMLButtonElement>(null);
  const [address, setAddress] = useState(false);
  const addr = useRef<HTMLInputElement>(null);
  const rtl = lang === "ar";
  // When the search ends the big button has the focus, so Enter starts.
  useEffect(() => {
    if (!seeking && run === undefined && (document.activeElement === document.body || document.activeElement === null)) go.current?.focus({ preventScroll: true });
  }, [seeking, run]);

  const ready = tile?.dot === "ready" || (chosen === "claude" && ((c.claude === "connected" && chat !== "no-answer") || (isHeadless(c.claude) && c.claudeRun?.state !== "working")));
  // "Use a model on this computer": the best local tile, as the screen would choose it with no Claude.
  const local = (): void => { c.choose(chooseTile(tiles, "none")); document.getElementById("connect-local")?.scrollIntoView({ block: "nearest" }); };
  const start = (): void => {
    if (keeps) onClose?.();
    else if (chosen === "claude" && isHeadless(c.claude)) c.checkClaude(onClaude);
    else if (chosen === "claude") onClaude();
    else if (tile !== undefined) c.go({ name: tile.name, aim: tile.aim });
  };
  const byAddress = (key?: string): void => {
    const endpoint = addr.current?.value.trim() ?? "";
    if (endpoint !== "") c.go({ name: endpoint.replace(/^https?:\/\//, "").replace(/\/.*$/, ""), endpoint }, key);
  };
  const name = aimed?.name ?? "";
  const dots = markDots(tiles);
  return (
    <main className="mx-auto max-w-[640px] px-5 pt-[clamp(20px,5vh,56px)] pb-8" aria-labelledby="connect-title"
      onKeyDown={(e) => { if (e.key === "Enter" && !(e.target instanceof HTMLElement && e.target.closest("input,button,a,summary,textarea")) && !go.current?.disabled) go.current?.click(); }}>
      <div role="group" aria-label={t("cs.lang")} className="mb-2 flex justify-end gap-1.5 text-sm">
        {([["en", "English"], ["ar", "العربية"]] as const).map(([l, label]) => (
          <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => onLang(l)}
            className={`min-h-10 rounded-full border px-3 transition-transform active:scale-[0.97] ${lang === l ? "border-ink font-semibold" : "border-hairline text-stone"}`}>{label}</button>
        ))}
      </div>
      {onClose !== undefined && <button type="button" onClick={onClose} className="mb-2 min-h-10 text-sm text-stone underline underline-offset-4">{t("cs.back")}</button>}
      <BigMark dots={dots} seeking={seeking || (run !== undefined && !c.landing && run.fail === undefined)} on={c.landing} rtl={rtl} />
      <h1 id="connect-title" className="text-center text-[clamp(26px,5vw,34px)] leading-[1.3] font-semibold text-balance">{run !== undefined ? t("cs.title.run", { name }) : t("cs.title")}</h1>
      <p role="status" className={run !== undefined ? "sr-only" : "mt-1.5 mb-6 min-h-[26px] text-center text-stone"}>{run !== undefined ? t("cs.title.run", { name }) : t(lead.key, { name: lead.name })}</p>
      {run === undefined ? (
        <div>
          <div className="grid grid-cols-2 gap-3 max-sm:gap-2">
            <ClaudeTile t={t} seeking={c.claude === "seek"} chosen={chosen} onChoose={c.choose} state={c.claude} chat={chat} />
            <SoonTile t={t} />
          </div>
          <section aria-labelledby="connect-local" className="mt-3 overflow-hidden rounded-xl border border-hairline bg-raised">
            <header className="flex items-center justify-between gap-3 px-3.5 pt-3 pb-1">
              <h2 id="connect-local" className="text-base font-semibold">{t("cs.local")}</h2>
              <button type="button" onClick={() => c.search()} disabled={seeking} className="min-h-10 text-sm text-stone underline underline-offset-4 transition-transform active:scale-[0.97] disabled:opacity-50">{t("cs.again")}</button>
            </header>
            <div className="grid grid-cols-3 gap-2 px-3.5 pt-2 pb-3.5 max-sm:gap-1.5">
              {tiles.map((x) => <GatewayTile key={x.id} t={t} tile={x} seeking={c.looking(x.id)} chosen={chosen} onChoose={c.choose} />)}
            </div>
            {!seeking && <ConnectMore t={t} tile={tile} chosen={chosen} claude={c.claude} chat={chat} claudeRun={c.claudeRun} onLocal={local} plan={c.plan} onSearch={() => c.search()} onKey={(key) => tile !== undefined && c.go({ name: tile.name, aim: tile.aim }, key)} onClaude={() => onClaude()}
              starting={c.starting} onStart={c.startIt} onAppKey={() => tile !== undefined && c.go({ name: tile.name, aim: tile.aim }, undefined, tile.id)} />}
          </section>
          {(seeking || ready || chosen === "") && (
            <button ref={go} type="button" disabled={seeking || !ready} onClick={start}
              className="mt-[18px] block min-h-12 w-full rounded-xl bg-ink px-4 py-3.5 text-center text-lg font-semibold text-paper transition-transform duration-150 active:scale-[0.97] disabled:bg-sunken disabled:text-stone disabled:active:scale-100">
              {seeking ? t("cs.go.seek") : ready ? t(keeps ? "cs.go.keep" : "cs.go.start", { name: chosen === "claude" ? "Claude" : tile?.name ?? "" }) : t("cs.go.pick")}
            </button>
          )}
          <details className="mt-3 text-center text-sm text-stone" open={address} onToggle={(e) => { setAddress(e.currentTarget.open); if (e.currentTarget.open) addr.current?.focus({ preventScroll: true }); }}>
            <summary className="mx-auto flex min-h-10 w-fit cursor-pointer items-center underline underline-offset-4">{t("cs.addr")}</summary>
            <div className="mt-2 text-start">
              <div className="flex gap-2">
                <input ref={addr} dir="ltr" spellCheck={false} autoComplete="off" placeholder={t("cs.addr.ph")} aria-label={t("cs.addr.label")}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); byAddress(); } }} className="min-h-11 w-full min-w-0 rounded-lg border border-strong bg-paper px-3 py-2.5 text-ink" />
                <button type="button" onClick={() => byAddress()} className="min-h-11 shrink-0 rounded-lg border border-ink px-3 font-semibold text-ink transition-transform active:scale-[0.97]">{t("cs.addr.go")}</button>
              </div>
              <p className="mt-1.5">{t("cs.addr.note")}</p>
            </div>
          </details>
          <button type="button" onClick={onSkip} className="mx-auto mt-3 flex min-h-10 items-center text-sm text-stone underline underline-offset-4">{t("cs.skip")}</button>
        </div>
      ) : (
        <ConnectRun t={t} run={run} name={name} page={tile?.page ?? "http://127.0.0.1/"} kind={tile?.id} onApp={tile?.install?.keyFile === true ? () => c.go(aimed ?? { name }, undefined, tile.id) : undefined} onKey={(key) => c.go(aimed ?? { name }, key)} onSearch={() => c.search()} onChoose={c.back} onRetry={() => c.go(aimed ?? { name })} onSkip={onSkip} />
      )}
    </main>
  );
}
