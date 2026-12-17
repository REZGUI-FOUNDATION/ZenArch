// "X stopped. Go on with Y?" (P6-132, P6-136): one card in the chat with Yes and a small "always do this". Another gateway never
// takes over silently: only the person's Yes switches, or the "always" they saved. After an automatic switch the card says so
// and lets them turn it off.
import { useState } from "react";
import { call, post } from "../lib/assistant.ts";
import { ASSISTANT_SAVED } from "../lib/assistant.ts";
import type { T } from "../lib/i18n.ts";
import type { WatchView } from "../lib/gateway-view.ts";

const BTN = "inline-flex min-h-10 items-center rounded-full border border-strong px-3.5 text-sm transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100";

/** `from` is the name of the gateway that stopped (its saved name). */
export function GatewayOffer({ t, view, from }: { t: T; view: WatchView; from: string }) {
  const [always, setAlways] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  const w = view.watch;
  const send = async (body: object): Promise<void> => {
    setBusy(true);
    setBad(false);
    const r = await call("/api/assistant/switch", post(body), (v) => v, fetch);
    setBusy(false);
    if (r.ok) window.dispatchEvent(new Event(ASSISTANT_SAVED));
    else setBad(true);
  };
  if (w?.state === "down" && w.offer !== undefined) {
    const offer = w.offer;
    return (
      <section aria-label={t("ch.offer.ask", { from, to: offer.name })} className="arrive w-full rounded-[10px] border border-strong bg-raised p-3 text-sm">
        <p role="status" className="font-semibold">{t("ch.offer.ask", { from, to: offer.name })}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <button type="button" disabled={busy} onClick={() => void send({ gatewayId: offer.gatewayId, ...(always ? { always: true } : {}) })} className={`${BTN} border-ink bg-ink text-paper`}>{t("ch.offer.yes")}</button>
          <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-stone">
            <input type="checkbox" className="size-4 accent-ink" checked={always} onChange={(e) => setAlways(e.target.checked)} />{t("ch.offer.always")}
          </label>
        </div>
        {bad && <p role="alert" className="mt-1 text-torii">{t("ch.offer.failed")}</p>}
      </section>
    );
  }
  if (w?.switched !== undefined && view.always) {
    return (
      <section className="w-full rounded-[10px] border border-hairline p-3 text-sm">
        <p role="status">{t("ch.offer.switched", { from: w.switched.from, to: w.switched.name })}</p>
        <button type="button" disabled={busy} onClick={() => void send({ always: false })} className="mt-1 min-h-10 text-xs text-stone underline underline-offset-4">{t("ch.offer.off")}</button>
      </section>
    );
  }
  return null;
}
