// The gateway panel in the Agents tab (P5-071): OmniRoute and FreeLLMAPI up or down with their models, and what else was found.
// Gateway models are helpers: nothing here makes one the lead. Shown on the PC only.
import { RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { detect, openConnect } from "../lib/connect-call.ts";
import { DOT_WORD } from "../lib/connect-screen.ts";
import type { Found } from "../lib/connect-screen.ts";
import { panelTiles } from "../lib/gateway-panel.ts";
import type { T } from "../lib/i18n.ts";
import { DotWord } from "./ConnectTiles.tsx";

const button = "inline-flex min-h-9 items-center gap-2 rounded-md border border-strong px-3 py-1.5 text-sm transition-transform duration-150 ease-out hover:border-ink active:scale-[0.97] disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100 max-sm:min-h-11";

export function GatewayPanel({ t }: { t: T }) {
  const [rows, setRows] = useState<Found[] | undefined>();
  const [seeking, setSeeking] = useState(true);
  const look = useCallback(async () => {
    setSeeking(true);
    const found = await detect();
    if (found !== undefined) setRows(found);
    setSeeking(false);
  }, []);
  useEffect(() => { void look(); }, [look]);

  const tiles = panelTiles(rows);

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
            {(x.id === "omniroute" || x.id === "freellmapi") && <span className="text-stone">{t(x.id === "omniroute" ? "gw.primary" : "gw.backup")}</span>}
            <DotWord dot={seeking && rows === undefined ? "seek" : x.dot} word={t(seeking && rows === undefined ? "cs.dot.seek" : DOT_WORD[x.dot])} />
            {x.dot === "ready" && x.models !== undefined && <span className="tabular-nums text-stone">{t("gw.models", { n: x.models })}</span>}
            {x.dot !== "off" && !x.saved && <span className="flex flex-wrap items-center gap-2 text-stone">{t("gw.connectFirst")}<button type="button" onClick={openConnect} className="underline underline-offset-2 hover:text-torii max-sm:min-h-11">{t("gw.connect")}</button></span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
