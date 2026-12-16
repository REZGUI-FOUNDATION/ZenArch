// Reading the parts of the cockpit that a paired phone may not have (P6-109). The phone listener answers 404 for them,
// and a phone has 60 requests a minute: a path that answered 404 once is not asked again until the page is opened anew.
const absent = new Set<string>();

/** `fetch` for a GET; after one 404 for this path the next calls answer 404 without a request. */
export async function readOffered(path: string, doFetch: typeof fetch = fetch): Promise<Response> {
  if (absent.has(path)) return new Response(null, { status: 404 });
  const res = await doFetch(path, { credentials: "same-origin", cache: "no-store" });
  if (res.status === 404) absent.add(path);
  return res;
}

/** How often the parts beside the report are read again on the phone layout. */
export const PHONE_PACE_MS = 30_000;

/** Milliseconds until a changed value may show, when the last change showed at `last`. Pure. */
export const paceWait = (last: number, now: number, everyMs: number): number => Math.max(0, last + everyMs - now);
