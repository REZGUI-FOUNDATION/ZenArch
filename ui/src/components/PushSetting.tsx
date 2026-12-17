// Settings card on a paired phone: notifications that say only "ZenArch needs you" (P6-007, board Q2 A). It shows only
// where the cockpit offers a push key (the phone listener does, the 127.0.0.1 cockpit does not). Opt-in, per phone.
// The browser calls need a secure page and a real push service: tried on a real phone in P6-010.
import { useEffect, useState } from "react";
import type { Key, T } from "../lib/i18n.ts";
import { fetchPushKey, keyBytes, tellCockpit } from "../lib/push.ts";
import type { PushState } from "../lib/push.ts";
import { whyWords } from "../lib/why.ts";

const btn = "min-h-10 rounded-md border border-strong px-3 py-1.5 text-sm hover:border-ink focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";
const supported = (): boolean => typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function PushSetting({ t }: { t: T }) {
  const [key, setKey] = useState<string>();
  const [state, setState] = useState<PushState>("off");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ key: Key; vars?: Record<string, string> }>();
  useEffect(() => {
    let alive = true;
    void (async () => {
      const k = await fetchPushKey();
      if (!alive || k === undefined) return;
      setKey(k);
      if (!supported()) return setState("unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      // silent: no readable subscription is the same as notices off
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription().catch(() => null);
      if (alive) setState(sub === null ? "off" : "on");
    })();
    return () => { alive = false; };
  }, []);
  if (key === undefined) return null;
  const fail = (why: string): void => setNote({ key: "push.failed", vars: { why: why === "" ? t("push.offline") : whyWords(why, t) } });
  const turnOn = async (): Promise<void> => {
    setBusy(true);
    setNote(undefined);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("blocked");
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) as BufferSource });
      const told = await tellCockpit({ endpoint: sub.endpoint });
      if (told.ok) setState("on");
      else {
        await sub.unsubscribe().catch(() => false);
        fail(told.why);
      }
    } catch (e) {
      fail((e as Error).message.slice(0, 120));
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async (): Promise<void> => {
    setBusy(true);
    setNote(undefined);
    const told = await tellCockpit({ off: true });
    if (told.ok) {
      // silent: the PC has already turned notices off; clearing the browser's own subscription is best effort
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription().catch(() => null);
      await sub?.unsubscribe().catch(() => false);
      setState("off");
    } else fail(told.why);
    setBusy(false);
  };
  return (
    <section aria-labelledby="push-title" className="border-b border-hairline py-5">
      <h2 id="push-title" className="font-semibold">{t("push.title")}</h2>
      <p className="mt-2 text-sm text-stone">{t("push.intro")}</p>
      {state === "unsupported" && <p className="mt-2 text-sm">{t("push.unsupported")}</p>}
      {state === "blocked" && <p role="status" className="mt-2 text-sm">{t("push.blocked")}</p>}
      {(state === "on" || state === "off") && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm font-semibold">{t(state === "on" ? "push.on" : "push.off")}</p>
          <button type="button" className={btn} disabled={busy} onClick={() => void (state === "on" ? turnOff() : turnOn())}>
            {busy ? t("push.working") : t(state === "on" ? "push.disable" : "push.enable")}
          </button>
        </div>
      )}
      {note !== undefined && <p role="alert" className="mt-2 text-sm text-torii">{t(note.key, note.vars)}</p>}
    </section>
  );
}
