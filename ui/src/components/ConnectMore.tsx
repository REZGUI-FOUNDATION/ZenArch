// What shows under the card for the tile that is chosen (P6-134): the key field, a plain sentence for a gateway with a problem,
// the way to get one that is not there, or the plan of Claude Code. One thing at a time.
import type { ClaudeChat } from "../lib/claude-chat.ts";
import type { Plan } from "../lib/connect-claude.ts";
import { OLLAMA_SITE } from "../lib/connect-screen.ts";
import type { ClaudeState, Tile } from "../lib/connect-screen.ts";
import type { Key, T } from "../lib/i18n.ts";
import { CLAUDE_SETUP } from "../lib/claude-headless.ts";
import { wordsOf } from "../lib/error-words.ts";
import { ClaudePlan } from "./ClaudePlan.tsx";
import { ConnectKey } from "./ConnectKey.tsx";
import { ConnectStart } from "./ConnectStart.tsx";

const CHIP = "mt-2.5 inline-flex min-h-10 items-center rounded-full border border-strong px-3.5 text-sm transition-transform active:scale-[0.97]";

interface Props { t: T; tile: Tile | undefined; chosen: string; claude: ClaudeState; chat?: ClaudeChat | undefined; claudeRun?: { state: "working" } | { state: "failed"; code: string; error: string } | undefined; onLocal?: () => void; plan: Plan | undefined; onSearch: () => void; onKey: (key: string) => void; onClaude: () => void;
  starting?: { id: string; state: "working" | "slow" | "failed" } | undefined; onStart?: (id: string) => void; onAppKey?: () => void }

/** The word for a gateway that answers but cannot be used, from the code the server gave. */
export const badKey = (code: string | undefined): Key => (code === "no-model" ? "cs.bad.no-model" : code === "slow" ? "cs.bad.slow" : "cs.bad.other");

export function ConnectMore({ t, tile, chosen, claude, chat, claudeRun, onLocal, plan, onSearch, onKey, onClaude, starting, onStart, onAppKey }: Props) {
  const wrap = "border-t border-hairline p-3.5";
  if (chosen === "claude" && claudeRun !== undefined) {
    // Headless Claude's one check (board amendment of rule 4, 18/12/2026): working, or Claude's own reason it failed.
    if (claudeRun.state === "working") return <div className={wrap}><p role="status">{t("cs.claude.checking")}</p></div>;
    const w = wordsOf(claudeRun.code);
    return (
      <div className={wrap} role="alert">
        <p>{t(w.sentence)}</p>
        {w.fix === "search" ? <a href={CLAUDE_SETUP} target="_blank" rel="noreferrer" className={CHIP}>{t("cs.fix.claude")}</a> : <button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button>}
        {claudeRun.error !== "" && <details className="mt-1 text-xs text-stone"><summary className="cursor-pointer py-1">{t("cs.details")}</summary><bdi dir="ltr" className="break-words">{claudeRun.error}</bdi></details>}
      </div>
    );
  }
  if (chosen === "claude") {
    if (claude === "connected" && chat === "no-answer" && onLocal !== undefined) {
      return (
        <div className={wrap}>
          <p role="status">{t("cs.claude.unavail")}</p>
          <button type="button" onClick={onLocal} className={`${CHIP} border-ink font-semibold`}>{t("cs.claude.unavail.go")}</button>
        </div>
      );
    }
    if (claude === "connected" || claude === "headless") return null;
    if (claude === "check" || claude === "signin") return <div className={wrap}><p>{t(claude === "signin" ? "cs.err.claude-signin" : "cs.claude.checkNote")}</p></div>;
    return (
      <div className={wrap}>
        {claude === "plan" && plan !== undefined ? <ClaudePlan t={t} plan={plan} onConnected={onClaude} onRead={onSearch} /> : (
          <><p>{t("cs.off.claude")}</p><a href={CLAUDE_SETUP} target="_blank" rel="noreferrer" className={`${CHIP} me-2`}>{t("cs.fix.claude")}</a><button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button></>
        )}
      </div>
    );
  }
  if (tile === undefined) return null;
  if (tile.dot === "ready") return null;
  if (tile.dot === "key") return <div className={wrap}><ConnectKey t={t} name={tile.name} page={tile.page} kind={tile.id} again={false} onKey={onKey} {...(tile.install?.keyFile === true && onAppKey !== undefined ? { onApp: onAppKey } : {})} /></div>;
  if (tile.dot === "bad") {
    return <div className={wrap}><p>{t(badKey(tile.code), { name: tile.name })}</p><button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button></div>;
  }
  if (tile.install !== undefined && onStart !== undefined) return <div className={wrap}><ConnectStart t={t} tile={tile} starting={starting} onStart={onStart} onSearch={onSearch} /></div>;
  const ollama = tile.id === "ollama";
  return (
    <div className={wrap}>
      <p>{ollama ? t("cs.off.ollama") : t("cs.off.other", { name: tile.name })}</p>
      {ollama ? <a href={OLLAMA_SITE} target="_blank" rel="noreferrer" className={CHIP}>{t("cs.off.ollama.get")}</a> : <button type="button" onClick={onSearch} className={CHIP}>{t("cs.again")}</button>}
    </div>
  );
}
