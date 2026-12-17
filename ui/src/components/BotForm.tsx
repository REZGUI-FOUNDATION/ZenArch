// Add or change a bot profile in the Agents tab (P6-073, design docs/design/P6-060-bot-profile.md): name, channel,
// what it may do, when it asks and its highest level. The id is made from the name and cannot change later.
// A problem shows under its field; "saved" shows only after the server said so.
import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { BOT_KINDS, CEILINGS, EMPTY, PLUGIN, draftOf, fetchHooks, idFrom, problems, saveBot } from "../lib/bot-form.ts";
import type { Draft, Field, HookChoice } from "../lib/bot-form.ts";
import type { Bot } from "../lib/bots.ts";
import type { T } from "../lib/i18n.ts";
import { whyWords } from "../lib/why.ts";

const input = "min-h-10 w-full rounded-md border border-strong bg-paper px-2 text-sm disabled:opacity-60";
const FIELDS: Field[] = ["name", "id", "plugin"];

function Choices<V extends string>({ legend, hint, value, options, onPick }: { legend: string; hint?: string; value: V; options: [V, ReactNode][]; onPick: (v: V) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="text-sm font-semibold">{legend}</legend>
      {hint !== undefined && <p className="mt-1 text-xs text-stone">{hint}</p>}
      <div className="mt-1 flex flex-col">
        {options.map(([v, label]) => (
          <label key={v} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <input type="radio" name={name} className="size-4 shrink-0 accent-ink" checked={v === value} onChange={() => onPick(v)} /><span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function BotForm({ t, bot, taken, onSaved, onCancel }: { t: T; bot?: Bot | undefined; taken: string[]; onSaved: (b: Bot) => void; onCancel: () => void }) {
  const change = bot !== undefined;
  const [d, setD] = useState<Draft>(bot === undefined ? EMPTY : draftOf(bot));
  const [ownId, setOwnId] = useState(change);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState<string>();
  const [hooks, setHooks] = useState<HookChoice[]>([]);
  const form = useRef<HTMLFormElement>(null);
  const uid = useId();
  useEffect(() => {
    let alive = true;
    void fetchHooks().then((h) => { if (alive) setHooks(h); });
    return () => { alive = false; };
  }, []);
  const set = (part: Partial<Draft>) => setD((x) => ({ ...x, ...part }));
  const bad = problems(d, change ? undefined : taken);
  const save = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setTried(true);
    const first = FIELDS.find((f) => bad[f] !== undefined);
    if (first !== undefined) { form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); return; }
    setBusy(true);
    setWhy(undefined);
    const r = await saveBot(change, d);
    setBusy(false);
    if (r.ok) onSaved(r.bot); else setWhy(r.why === undefined ? t("bots.offline") : whyWords(r.why, t));
  };
  // The props that tie a field to its problem, and the problem itself once the human tried to save.
  const tie = (f: Field) => (tried && bad[f] !== undefined ? { name: f, "aria-invalid": true, "aria-describedby": `${uid}-${f}` } : { name: f });
  const problem = (f: Field) => tried && bad[f] !== undefined && <span id={`${uid}-${f}`} className="text-xs text-torii">{t(bad[f])}</span>;
  const gone = d.pick.startsWith("hook:") && !hooks.some((h) => h.channel === d.pick);
  return (
    <form ref={form} noValidate onSubmit={(e) => void save(e)} aria-labelledby={`${uid}-title`} className="mt-3 flex max-w-xl flex-col gap-5 rounded-lg border border-hairline p-4">
      <h3 id={`${uid}-title`} className="font-semibold">{change ? <>{t("bots.form.change")} <bdi>{bot.name}</bdi></> : t("bots.form.add")}</h3>
      <p className="-mt-3 text-sm text-stone">{t("bots.form.waits")}</p>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t("bots.form.name")}</span>
          <input autoFocus dir="auto" value={d.name} maxLength={80} autoComplete="off" {...tie("name")} className={input}
            onChange={(e) => set({ name: e.target.value, ...(ownId ? {} : { id: idFrom(e.target.value) }) })} />
          {problem("name")}
        </label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t("bots.form.id")}</span>
          <input dir="ltr" value={d.id} maxLength={40} disabled={change} autoComplete="off" spellCheck={false} {...tie("id")} className={`${input} font-mono`}
            onChange={(e) => { setOwnId(e.target.value !== ""); set({ id: e.target.value }); }} />
          {problem("id") || <span className="text-xs text-stone">{t(change ? "bots.form.idFixed" : "bots.form.idHint")}</span>}
        </label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t("bots.form.channel")}</span>
          <select value={d.pick} onChange={(e) => set({ pick: e.target.value })} className={input}>
            <option value="none">{t("bots.noChannel")}</option>
            <option value={PLUGIN}>{t("bots.form.plugin")}</option>
            {hooks.map((h) => <option key={h.channel} value={h.channel}>{t("bots.form.hook", { name: h.name })}</option>)}
            {gone && <option value={d.pick}>{d.pick}</option>}
          </select>
        </label>
        {d.pick === PLUGIN && (
          <label className="flex flex-col gap-1 text-sm"><span className="font-semibold">{t("bots.form.pluginName")}</span>
            <input dir="ltr" value={d.plugin} maxLength={64} placeholder="telegram" autoComplete="off" spellCheck={false} {...tie("plugin")} className={`${input} font-mono`} onChange={(e) => set({ plugin: e.target.value })} />
            {problem("plugin")}
          </label>
        )}
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">{t("bots.form.can")}</legend>
        <p className="mt-1 text-xs text-stone">{t("bots.form.canHint")}</p>
        <div className="mt-1 grid sm:grid-cols-2 sm:gap-x-4">
          {BOT_KINDS.map((k) => (
            <label key={k} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 shrink-0 accent-ink" checked={d.capabilities.includes(k)}
                onChange={(e) => set({ capabilities: e.target.checked ? [...d.capabilities, k] : d.capabilities.filter((x) => x !== k) })} />
              {t(`bots.kind.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <Choices legend={t("bots.form.autonomy")} value={d.autonomy} onPick={(autonomy) => set({ autonomy })}
        options={[["ask", t("bots.ask")], ["rules", t("bots.rules")]]} />
      <Choices legend={t("bots.form.ceiling")} hint={t("bots.form.ceilingHint")} value={d.ceiling} onPick={(ceiling) => set({ ceiling })}
        options={CEILINGS.map((c): [Draft["ceiling"], ReactNode] => [c, <><span className="font-mono text-xs">{c}</span> {t(`risk.${c}`)}</>])} />
      {why !== undefined && <p role="alert" className="text-sm break-words text-torii">{t("bots.form.failed", { why })}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={busy} className="min-h-10 rounded-md border border-ink bg-ink px-4 py-1.5 text-sm text-paper disabled:opacity-50">{t(change ? "bots.form.save" : "bots.form.addYes")}</button>
        <button type="button" disabled={busy} onClick={onCancel} className="min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:opacity-50">{t("bots.cancel")}</button>
      </div>
    </form>
  );
}
