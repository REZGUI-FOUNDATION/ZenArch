// Settings > Phone (P6-017): turn phone access on or off, pick the address, show a pairing code, list and revoke
// phones. Off by default; the words say plainly what opens. Everything shown is the server's answer: a failed
// request says so and changes nothing. No token or token hash is ever on the screen.
import { useEffect, useState } from "react";
import type { T } from "../lib/i18n.ts";
import { getPhone, hostPort, newPairCode, pairUrl, revokePhone, setPhoneAccess } from "../lib/phone.ts";
import type { PhoneResult, PhoneView } from "../lib/phone.ts";
import { whyWords } from "../lib/why.ts";
import { PhoneTls } from "./PhoneTls.tsx";
import { Reading } from "./WaitingMark.tsx";

const ltr = (text: string): string => `\u2066${text}\u2069`; // an address keeps its order inside Arabic words
const small = "min-h-9 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50";

export function PhoneCard({ t }: { t: T }) {
  const [view, setView] = useState<PhoneView>();
  const [why, setWhy] = useState<string>();
  const [address, setAddress] = useState("");
  const [code, setCode] = useState<string>();
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  const take = (r: PhoneResult<PhoneView>) => {
    if (r.ok) { setView(r.value); setWhy(undefined); setAddress((a) => a || r.value.settings.address || r.value.addresses.find((x) => !x.includes(":")) || r.value.addresses[0] || ""); }
    else setWhy(r.why);
  };
  const refresh = () => getPhone().then(take);
  useEffect(() => {
    let alive = true;
    void getPhone().then((r) => alive && take(r));
    return () => { alive = false; };
  }, []);
  const run = async (work: () => Promise<void>) => { setBusy(true); await work(); setBusy(false); };
  if (view === undefined) {
    return (
      <section aria-labelledby="phone-title" className="border-b border-hairline py-5">
        <h2 id="phone-title" className="font-semibold">{t("phone.title")}</h2>
        {why === undefined ? <Reading t={t} label={t("phone.loading")} className="mt-2" /> : <p className="mt-2 text-sm text-stone">{t("phone.failed", { why: whyWords(why, t) })}</p>}
      </section>
    );
  }
  const on = view.settings.on;
  const shown = view.settings.address ?? address;
  const toggle = () => run(async () => {
    const r = await setPhoneAccess(on ? { on: false } : { on: true, address });
    take(r);
    if (on) setCode(undefined);
  });
  const pair = () => run(async () => {
    const r = await newPairCode();
    if (r.ok) { setCode(r.value.code); setWhy(undefined); } else setWhy(r.why);
  });
  const revoke = (id: string) => run(async () => {
    const r = await revokePhone(id);
    setAsking(undefined);
    if (r.ok) await refresh(); else setWhy(r.why);
  });
  return (
    <section aria-labelledby="phone-title" className="border-b border-hairline py-5">
      <h2 id="phone-title" className="font-semibold">{t("phone.title")}</h2>
      <p className="mt-2 text-sm text-stone">{t("phone.what")}</p>
      <p role="status" className="mt-3 flex items-center gap-2 text-sm font-semibold">
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden className="shrink-0">{on ? <rect x="1.5" y="1.5" width="9" height="9" className="fill-ink" /> : <circle cx="6" cy="6" r="3.4" fill="none" className="stroke-stone" strokeWidth="1.4" />}</svg>
        {!on ? t("phone.state.off") : view.listening ? t("phone.state.on", { at: ltr(hostPort(shown, view.settings.port)) }) : t("phone.state.onNotListening")}
      </p>
      {on && view.listening && <p className="mt-1 text-sm">{view.secure ? t("phone.secure") : t("phone.plain")}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!on && (view.addresses.length === 0 ? <p className="text-sm">{t("phone.noAddress")}</p> : (
          <label className="flex items-center gap-2 text-sm">{t("phone.address")}
            <select value={address} onChange={(e) => setAddress(e.target.value)} className="min-h-9 rounded-md border border-strong bg-paper px-2 font-mono text-xs">
              {view.addresses.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </label>
        ))}
        <button type="button" className={small} disabled={busy || (!on && address === "")} onClick={() => void toggle()}>{on ? t("phone.turnOff") : t("phone.turnOn")}</button>
        <button type="button" className={small} disabled={busy || !on || !view.listening} onClick={() => void pair()}>{t("phone.pair")}</button>
        {!on && <span className="text-xs text-stone">{t("phone.pairOff")}</span>}
      </div>
      {code !== undefined && on && (
        <div role="status" className="mt-3 rounded-md border border-hairline bg-raised p-3">
          <p className="font-mono text-lg font-semibold tracking-widest" dir="ltr">{t("phone.code", { code })}</p>
          <p className="mt-1 text-sm" dir="auto">{t("phone.codeHow", { url: ltr(pairUrl(view.secure, shown, view.settings.port)) })}</p>
        </div>
      )}
      <PhoneTls view={view} onSaved={(v) => { setView(v); setCode(undefined); }} t={t} />
      <h3 className="mt-4 text-sm font-semibold">{t("phone.list")}</h3>
      {view.phones.length === 0 ? <p className="mt-1 text-sm text-stone">{t("phone.none")}</p> : (
        <ul className="mt-1 divide-y divide-hairline text-sm">
          {view.phones.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-semibold">{p.name}</span>
              <span className="text-stone">{p.revoked === undefined ? t("phone.paired", { when: p.paired.slice(0, 10) }) : t("phone.revoked")}</span>
              {p.revoked === undefined && (asking === p.id ? (
                <span className="ms-auto flex flex-wrap items-center gap-2">
                  <span>{t("phone.revokeSure", { name: p.name })}</span>
                  <button type="button" className={`${small} bg-ink text-paper`} disabled={busy} onClick={() => void revoke(p.id)}>{t("phone.revokeYes")}</button>
                  <button type="button" className="text-sm text-stone hover:text-ink" onClick={() => setAsking(undefined)}>{t("phone.back")}</button>
                </span>
              ) : <button type="button" className={`${small} ms-auto`} onClick={() => setAsking(p.id)}>{t("phone.revoke")}</button>)}
            </li>
          ))}
        </ul>
      )}
      {why !== undefined && <p role="alert" className="mt-2 text-sm text-torii">{t("phone.failed", { why: whyWords(why, t) })}</p>}
    </section>
  );
}
