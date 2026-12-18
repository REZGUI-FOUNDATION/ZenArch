// The sign-in page (#166), one language at a time with a switch. The Content Security Policy allows no inline script
// and no inline style, so the page is plain server-rendered HTML: the language comes from `?lang=en|ar`, then from
// the `zenarch_lang` cookie, then from the browser's first language (the same first-run rule as the cockpit). A click
// on the switch sets the cookie. The open cockpit writes the same cookie when its language changes (ui usePrefs), so
// the two stay in step. The cookie holds only "en" or "ar".
import { readCookie } from "./guard.ts";

export type SignInLang = "en" | "ar";
export const LANG_COOKIE = "zenarch_lang";
const YEAR_S = 365 * 24 * 3600;

const WORDS: Record<SignInLang, { dir: "ltr" | "rtl"; body: string; switchTo: SignInLang; switchWord: string }> = {
  en: { dir: "ltr", body: "Type <code>zenarch</code> in a terminal. It opens this page signed in.", switchTo: "ar", switchWord: "العربية" },
  ar: { dir: "rtl", body: "اكتب <code>zenarch</code> في الطرفية، فتُفتح هذه الصفحة وأنت داخل.", switchTo: "en", switchWord: "English" },
};

const isLang = (v: string | null | undefined): v is SignInLang => v === "en" || v === "ar";

/** The language to show: the link, then the cookie, then the browser (Arabic when its first language is Arabic). */
export function signInLang(query: string | null, cookieHeader: string | undefined, acceptLanguage: string | undefined): SignInLang {
  if (isLang(query)) return query;
  const saved = readCookie(cookieHeader, LANG_COOKIE);
  if (isLang(saved)) return saved;
  return (acceptLanguage ?? "").trim().toLowerCase().startsWith("ar") ? "ar" : "en";
}

export function signInPage(lang: SignInLang): string {
  const w = WORDS[lang];
  return `<!doctype html><html lang="${lang}" dir="${w.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ZenArch</title></head>
<body>
<h1>ZenArch</h1><p>${w.body}</p>
<p><a href="?lang=${w.switchTo}" hreflang="${w.switchTo}" lang="${w.switchTo}">${w.switchWord}</a></p></body></html>\n`;
}

/** The cookie that remembers a language the link chose (not HttpOnly: the cockpit writes it too). */
export const langCookie = (lang: SignInLang): string => `${LANG_COOKIE}=${lang}; SameSite=Strict; Path=/; Max-Age=${YEAR_S}`;
