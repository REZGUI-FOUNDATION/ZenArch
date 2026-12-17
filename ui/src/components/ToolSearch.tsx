// "Search this computer" (P6-145): the moving mark while it looks, then one row per tool found, "Connect all that are ready",
// Hide. The server looks (POST /api/tools/search); nothing connects until a button is pressed.
import { useCallback, useEffect, useState } from "react";
import type { T } from "../lib/i18n.ts";
import { connectable, connectTool, searchTools, shown } from "../lib/tools.ts";
import type { Failure, ToolRow } from "../lib/tools.ts";
import { Fail, PLAN_FIRST, ToolItem } from "./ToolItem.tsx";
import { WaitingMark } from "./WaitingMark.tsx";

const btn = "min-h-9 rounded-md border border-strong px-3 text-sm transition-transform duration-150 ease-out hover:border-ink active:scale-[0.97] focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";

export function ToolSearch({ t, onAdd }: { t: T; onAdd: () => void }) {
  const [rows, setRows] = useState<ToolRow[]>();
  const [fail, setFail] = useState<Failure>();
  const [hidden, setHidden] = useState(false);
  const [all, setAll] = useState(false);
  const look = useCallback(async (): Promise<void> => {
    setRows(undefined);
    setFail(undefined);
    const a = await searchTools();
    if ("rows" in a) setRows(a.rows);
    else setFail(a);
  }, []);
  useEffect(() => { void look(); }, [look]);
  const change = (row: ToolRow): void => setRows((l) => l?.map((x) => (x.id === row.id ? row : x)));
  const ready = connectable(rows ?? [], PLAN_FIRST);
  const connectAll = async (): Promise<void> => {
    setAll(true);
    for (const r of ready) {
      const a = await connectTool(r.id);
      if ("row" in a) change(a.row);
    }
    setAll(false);
  };
  const list = shown(rows ?? [], hidden);
  const hiddenCount = (rows ?? []).filter((r) => r.hidden && r.found !== "absent").length;
  return (
    <div>
      <p className="text-xs text-stone">{t("tools.searchHelp")}</p>
      {rows === undefined && fail === undefined && <WaitingMark block size={48} label={t("tools.searching")} what={t("tools.searching.slow")} late={t("wait.late")} words />}
      {fail !== undefined && (
        <div className="mt-3 text-sm">
          <Fail f={fail} t={t} />
          <div className="mt-2 flex gap-2"><button type="button" className={btn} onClick={() => void look()}>{t("tools.again")}</button><button type="button" className={btn} onClick={onAdd}>{t("tools.addInstead")}</button></div>
        </div>
      )}
      {rows !== undefined && (
        <>
          {list.length === 0 ? <p className="mt-3 text-sm" role="status">{t("tools.none")}</p> : (
            <ul className="mt-2 max-h-[55vh] overflow-y-auto" aria-label={t("tools.searchTitle")}>
              {list.map((r) => <ToolItem key={r.id} r={r} t={t} onChange={change} busyAll={all} />)}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {ready.length > 0 && <button type="button" className={`${btn} bg-ink text-paper hover:border-strong`} disabled={all} aria-busy={all} onClick={() => void connectAll()}>{t("tools.connectAll", { n: ready.length })}</button>}
            <button type="button" className={btn} onClick={() => void look()}>{t("tools.again")}</button>
            <button type="button" className={btn} onClick={onAdd}>{t("tools.add")}</button>
            {hiddenCount > 0 && <button type="button" className={`${btn} ms-auto text-stone`} aria-pressed={hidden} onClick={() => setHidden((h) => !h)}>{t(hidden ? "tools.hideHidden" : "tools.showHidden", { n: hiddenCount })}</button>}
          </div>
        </>
      )}
    </div>
  );
}
