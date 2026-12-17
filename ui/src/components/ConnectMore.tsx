// What shows under the card for the tile that is chosen (P6-134): the key field, a plain sentence for a gateway with a problem,
// the way to get one that is not there, or the plan of Claude Code. One thing at a time.
import type { Plan } from "../lib/connect-claude.ts";
import { OLLAMA_SITE } from "../lib/connect-screen.ts";
import type { ClaudeState, Tile } from "../lib/connect-screen.ts";
import type { Key, T } from "../lib/i18n.ts";
import { ClaudePlan } from "./ClaudePlan.tsx";
import { ConnectKey } from "./ConnectKey.tsx";

const CHIP = "mt-2.5 inline-flex min-h-10 items-center rounded-full border border-strong px-3.5 text-sm transition-transform active:scale-[0.97]";

interface Props { t: T; tile: Tile | undefined; chosen: string; claude: ClaudeState; plan: Plan | undefined; onSearch: () => void; onKey: (key: string) => void; onClaude: () => void }

/** The word for a gateway that answers but cannot be used, from the code the server gave. */
export const badKey = (code: string | undefined): Key => (code === "no-model" ? "cs.bad.no-model" : code === "slow" ? "cs.bad.slow" : "cs.bad.other");

export function ConnectMore({ t, tile, chosen, claude, plan, onSearch, onKey, onClaude }: Props) {
  const wrap = "border-t border-hairline p-3.5";
  if (chosen === "claude") {
    if (claude === "connected") return null;
    return (
      <div className={wrap}>
        {claude === "plan" && plan !== undefined ? <ClaudePlan t={t} plan={plan} onConnected={onClaude} onRead={onSearch} /> : (
          <><p>{t("cs.off.claude")}</p><button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button></>
        )}
      </div>
    );
  }
  if (tile === undefined) return null;
  if (tile.dot === "ready") return null;
  if (tile.dot === "key") return <div className={wrap}><ConnectKey t={t} name={tile.name} page={tile.page} again={false} onKey={onKey} /></div>;
  if (tile.dot === "bad") {
    return <div className={wrap}><p>{t(badKey(tile.code), { name: tile.name })}</p><button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button></div>;
  }
  const ollama = tile.id === "ollama";
  return (
    <div className={wrap}>
      <p>{ollama ? t("cs.off.ollama") : t("cs.off.other", { name: tile.name })}</p>
      {ollama ? <a href={OLLAMA_SITE} target="_blank" rel="noreferrer" className={CHIP}>{t("cs.off.ollama.get")}</a> : <button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button>}
    </div>
  );
}
