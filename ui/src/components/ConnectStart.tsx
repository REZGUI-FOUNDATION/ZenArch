// What shows under the card for a gateway that is installed but off (docs/local-model.md): a "Start it" button when ZenArch
// found the app, or the data folder it found and a hint to open the app by hand when it did not find the app to start.
// The server starts the app and waits for its port; this page only shows the wait and the way it ended.
import type { Tile } from "../lib/connect-screen.ts";
import type { T } from "../lib/i18n.ts";

const CHIP = "mt-2.5 inline-flex min-h-10 items-center rounded-full border border-strong px-3.5 text-sm transition-transform active:scale-[0.97]";

interface Props { t: T; tile: Tile; starting: { id: string; state: "working" | "slow" | "failed" } | undefined; onStart: (id: string) => void; onSearch: () => void }

export function ConnectStart({ t, tile, starting, onStart, onSearch }: Props) {
  const mine = starting?.id === tile.id ? starting.state : undefined;
  const install = tile.install;
  if (install === undefined) return null;
  if (!install.app) return <><p>{t("cs.inst.folder", { name: tile.name, folder: install.folder ?? "" })}</p><button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button></>;
  return (
    <>
      <p role={mine === undefined ? undefined : "status"}>{mine === "working" ? t("cs.inst.starting", { name: tile.name }) : mine === "slow" ? t("cs.inst.slow", { name: tile.name }) : mine === "failed" ? t("cs.inst.failed", { name: tile.name }) : t("cs.inst.app", { name: tile.name })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={mine === "working"} onClick={() => onStart(tile.id)} className="mt-2.5 min-h-11 rounded-xl bg-ink px-4 text-base font-semibold text-paper transition-transform duration-150 active:scale-[0.97] disabled:bg-sunken disabled:text-stone disabled:active:scale-100">{t("cs.inst.start")}</button>
        {mine !== undefined && mine !== "working" && <button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button>}
      </div>
    </>
  );
}
