// The Telegram Bot API calls the channel plugin needs, and no more (task P6-023). Docs read 16/12/2026:
// https://core.telegram.org/bots/api , "Making requests" (https://api.telegram.org/bot<token>/METHOD),
// "getUpdates" (long polling: offset, timeout, allowed_updates; the next offset is update_id + 1) and
// "sendMessage" (chat_id, text up to 4096 characters). The only host is api.telegram.org over https; a loopback
// http address is accepted only so a test can use a fake server. Redirects are refused. An error never carries
// the URL, because the URL holds the token.
export const API = "https://api.telegram.org";
const MAX_TEXT = 4096;

/** The API base: api.telegram.org over https, or a loopback http address (tests). Throws for anything else. */
export function apiBase(url: string = API): string {
  const u = new URL(url);
  const loop = u.protocol === "http:" && ["127.0.0.1", "[::1]", "localhost"].includes(u.hostname);
  if (!(u.origin === API || loop)) throw new Error("Telegram is reached at https://api.telegram.org only");
  return u.origin;
}

export interface TelegramMessage { chat: number | string; from: number | string; text: string; date: number }
export interface Update { id: number; message?: TelegramMessage }

async function call(base: string, token: string, method: string, init: RequestInit & { json?: unknown }, signal?: AbortSignal): Promise<unknown> {
  const { json, ...rest } = init;
  const res = await fetch(`${base}/bot${token}/${method}`, {
    ...rest, redirect: "error", ...(signal === undefined ? {} : { signal }),
    ...(json === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(json) }),
  }).catch(() => { throw new Error(`Telegram ${method}: no answer`); });
  // silent: a body that cannot be read counts as a failed call on the next line, which throws
  const body = (await res.json().catch(() => undefined)) as { ok?: unknown; result?: unknown } | undefined;
  if (!res.ok || body?.ok !== true) throw new Error(`Telegram ${method}: HTTP ${res.status}`);
  return body.result;
}

/** One long poll. `offset` confirms the updates before it. Only text messages of a private chat are returned: a group has
 *  one chat id for all its members, so pairing one would let any member answer a decision. */
export async function getUpdates(base: string, token: string, offset: number, timeoutS: number, signal?: AbortSignal): Promise<Update[]> {
  const q = new URLSearchParams({ offset: String(offset), timeout: String(timeoutS), allowed_updates: '["message"]' });
  const result = await call(base, token, `getUpdates?${q}`, {}, signal);
  if (!Array.isArray(result)) throw new Error("Telegram getUpdates: unexpected answer");
  return result.flatMap((u): Update[] => {
    const id = (u as { update_id?: unknown }).update_id;
    if (typeof id !== "number") return [];
    const m = (u as { message?: { chat?: { id?: unknown; type?: unknown }; from?: { id?: unknown }; text?: unknown; date?: unknown } }).message;
    const ok = m !== undefined && m.chat?.type === "private" && (typeof m.chat?.id === "number" || typeof m.chat?.id === "string") && (typeof m.from?.id === "number" || typeof m.from?.id === "string") && typeof m.text === "string" && typeof m.date === "number";
    return [ok ? { id, message: { chat: m.chat!.id as number | string, from: m.from!.id as number | string, text: m.text as string, date: m.date as number } } : { id }];
  });
}

/** Send one text to a chat. */
export async function sendMessage(base: string, token: string, chat: string | number, text: string, signal?: AbortSignal): Promise<void> {
  await call(base, token, "sendMessage", { json: { chat_id: chat, text: text.slice(0, MAX_TEXT) } }, signal);
}
