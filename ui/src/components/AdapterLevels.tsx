// Settings list of the adapters ZenArch ships and the level each has earned (P6-154): a word and a date, never a colour alone.
import { useEffect, useState } from "react";
import { adapterName } from "../lib/agent-words.ts";
import { parseAdapters } from "../lib/adapter-levels.ts";
import type { AdapterLevel } from "../lib/adapter-levels.ts";
import type { T } from "../lib/i18n.ts";

export function AdapterLevels({ t }: { t: T }) {
  const [list, setList] = useState<AdapterLevel[]>([]);
  useEffect(() => {
    let alive = true;
    fetch("/api/adapters", { cache: "no-store", credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((v: unknown) => alive && setList(parseAdapters(v)), () => undefined);
    return () => { alive = false; };
  }, []);
  if (list.length === 0) return null;
  return (
    <div className="border-b border-hairline py-5">
      <h2 id="adapter-levels" className="font-semibold">{t("alevel.title")}</h2>
      <div>
        <ul aria-labelledby="adapter-levels" className="mt-2 space-y-1 text-sm">
          {list.map((a) => (
            <li key={a.id} className="flex flex-wrap items-baseline gap-x-3">
              <bdi className="font-medium" title={a.id}>{adapterName(a.id, t)}</bdi>
              <span>{a.level === null ? t("alevel.none") : t("alevel.label", { level: t(`alevel.${a.level}`) })}</span>
              {a.live !== undefined && <span className="text-xs text-stone tabular-nums">{t("alevel.live", { date: a.live.date })}</span>}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-stone">{t("alevel.hint")}</p>
      </div>
    </div>
  );
}
