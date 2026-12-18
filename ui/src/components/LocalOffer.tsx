// "Claude chat is not answering. Use {name} for the chat?" (board trial 18/12/2026): one card with Yes and a small "always". The
// assistant switches only on the person's Yes, or on the "always" they saved before.
import { useEffect, useRef, useState } from "react";
import { readAlways, saveAlways } from "../lib/claude-fallback.ts";
import type { T } from "../lib/i18n.ts";

export function LocalOffer({ t, name, onYes }: { t: T; name: string; onYes: () => void }) {
  const [always, setAlways] = useState(false);
  const auto = readAlways();
  const yes = useRef(onYes);
  yes.current = onYes;
  useEffect(() => { if (auto) yes.current(); }, [auto]);
  if (auto) return null;
  return (
    <section aria-label={t("cs.offer.ask", { name })} className="arrive mt-3 rounded-[10px] border border-strong bg-raised p-3 text-sm text-ink">
      <p role="status" className="font-semibold">{t("cs.offer.ask", { name })}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" onClick={() => { saveAlways(always); onYes(); }}
          className="inline-flex min-h-10 items-center rounded-full border border-ink bg-ink px-3.5 text-sm text-paper transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100">{t("cs.offer.yes")}</button>
        <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-stone">
          <input type="checkbox" className="size-4 accent-ink" checked={always} onChange={(e) => setAlways(e.target.checked)} />{t("cs.offer.always")}
        </label>
      </div>
    </section>
  );
}
