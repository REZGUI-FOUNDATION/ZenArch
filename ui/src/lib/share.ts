// "Help develop ZenArch" (P6-103): the object of GET /api/policy/share, also `share` in the health of the live stream,
// and the human's answers. Pure, but for `postShare`.
export type ShareMode = "ask" | "always" | "never";
export type Waits = "no-gh" | "not-signed-in" | "limit" | "rule" | null;
export interface Offer { id: string; path: string; title: string; reason: string; text: string }
export interface Sent { id: string; at: string; how: "browser" | "gh"; state: "opened" | "sending" | "sent" | "found" | "unknown" | "failed"; link: string | null; text: string; seen: boolean }
export interface ShareView { mode: ShareMode; damaged: boolean; asking: boolean; waits: Waits; maxAWeek: number; ready: Offer[]; never: string[]; sent: Sent[] }

export const SHARE = "/api/policy/share";
export const MAX_LINE = 200;

/** The one repair the human is asked about now. The others wait behind it: never two cards. */
export const offerOf = (s: ShareView): Offer | undefined => (s.asking && !s.damaged ? s.ready[0] : undefined);

/** Something to look at in Settings: an offer, or a sending made by the standing choice that the human has not seen. */
export const hasNews = (s: ShareView | undefined): boolean => s !== undefined && (offerOf(s) !== undefined || s.sent.some((x) => !x.seen));

/** The symptom inside an id: the same repair has the same id on every PC, the symptom and eight hex digits. */
export const symptomOf = (id: string): string => id.replace(/-[0-9a-f]{8}$/, "");

/** The exact file with the human's own title and reason, written as the server writes it, so what is shown is what goes out. */
export function editedText(offer: Offer, title: string, reason: string): string {
  try {
    return `${JSON.stringify({ ...(JSON.parse(offer.text) as object), title, reason }, null, 2)}\n`;
  } catch {
    return offer.text;
  }
}

/** Only the project's own form is opened, whatever the answer says. */
export const isForm = (url: unknown): url is string => typeof url === "string" && url.startsWith("https://github.com/REZGUI-FOUNDATION/ZenArch/issues/new?");

let wanted = false;
/** The link on the Health page: Settings opens with "Help develop ZenArch" in view. */
export const wantShare = (): void => void (wanted = true);
export const peekWanted = (): boolean => wanted;
export const takeWanted = (): boolean => [wanted, (wanted = false)][0]!;

export interface Opened { url: string; prefilled: boolean; text: string }
export type ShareDone = { ok: true; share?: ShareView; opened?: Opened } | { ok: false; why: string; share?: ShareView };

const viewOf = (v: unknown): { share?: ShareView } => (typeof v === "object" && v !== null && Array.isArray((v as ShareView).ready) && Array.isArray((v as ShareView).sent) ? { share: v as ShareView } : {});

/** One answer of the human. `why` is the server's sentence, or "" when it did not answer. Never throws. */
export async function postShare(body: object, doFetch: typeof fetch = fetch): Promise<ShareDone> {
  try {
    const res = await doFetch(SHARE, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const got = (await res.json().catch(() => ({}))) as { share?: unknown; error?: unknown; url?: unknown; prefilled?: unknown; text?: unknown };
    if (!res.ok) return { ok: false, why: typeof got.error === "string" ? got.error.slice(0, 400) : `HTTP ${res.status}`, ...viewOf(got.share) };
    return { ok: true, ...viewOf(got.share), ...(isForm(got.url) && typeof got.text === "string" ? { opened: { url: got.url, prefilled: got.prefilled === true, text: got.text } } : {}) };
  } catch {
    return { ok: false, why: "" };
  }
}
