// "ZenArch's numbers" on the Health page (P6-155): six numbers with the count of cases each is made of. Plain text and
// a divider list like the parts above it; nothing moves, because a count is read, not watched. A number with too few
// cases says so in words instead of a figure. Brand tokens only.
import { useEffect, useState } from "react";
import type { T } from "../lib/i18n.ts";
import { casesWords, readMetrics, valueWords } from "../lib/metrics.ts";
import type { Metrics } from "../lib/metrics.ts";
import { Section } from "./HealthParts.tsx";

export function HealthNumbers({ t }: { t: T }) {
  const [m, setM] = useState<Metrics | "none">();
  useEffect(() => {
    let alive = true;
    void readMetrics().then((v) => { if (alive) setM(v ?? "none"); });
    return () => { alive = false; };
  }, []);
  return (
    <Section id="numbers" title={t("metrics.title")} {...(m === undefined || m === "none" ? {} : { hint: t("metrics.hint", { min: m.min }) })}>
      {m === "none" && <p className="mt-3 text-sm text-stone">{t("metrics.none")}</p>}
      {m !== undefined && m !== "none" && (
        <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
          {m.metrics.map((x) => {
            const shown = x.state === "ok";
            return (
              <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-semibold">{t(`metrics.${x.id}`)}</p>
                  <p className="text-sm text-stone">{t(`metrics.${x.id}.of`)}</p>
                </div>
                <div className="text-end">
                  <p className={shown ? "text-xl font-semibold tabular-nums" : "text-sm text-stone"}><bdi>{valueWords(x, t)}</bdi></p>
                  <p className="text-sm text-stone tabular-nums"><bdi>{casesWords(x, t)}</bdi></p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
