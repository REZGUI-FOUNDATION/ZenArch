// Words of the UI in English and Arabic (docs/ui.md: phase 1 ships both, Arabic right to left).
// Every Arabic key must exist: the type check fails when one is missing. "{name}" marks a value.

export type Lang = "en" | "ar";

const en = {
  "tab.command": "Command",
  "tab.sessions": "Sessions",
  "tab.agents": "Agents",
  "tab.quota": "Cost & quota",
  "tab.security": "Security & audit",
  "tab.settings": "Settings",
  "state.working": "Working",
  "state.idle": "Idle",
  "state.stuck": "Stuck",
  "state.done": "Done",
  "state.needs": "Needs you",
  "state.paused": "Paused",
  "link.connecting": "Connecting",
  "link.live": "Live",
  "link.lost": "Link lost at {time}. This is the last picture.",
  "link.denied": "This browser has no access yet. Open the start URL that npm run serve printed.",
  "level.seat": "Commander's seat",
  "level.ops": "Operations room",
  "level.hq": "Headquarters",
  "time.underMinute": "under a minute",
  "time.minutes": "{n} min",
  "time.hours": "{h} h {m} min",
  "time.days": "{n} d",
  "time.atLeast": "at least {d}",
  "notRecorded": "Not recorded",
  "rows.empty": "No live session or agent yet. Start a Claude Code session and it appears here.",
  "rows.idleMore": "{n} idle, show them",
  "rows.fold": "Fold the idle rows",
} as const;

export type Key = keyof typeof en;

const ar: Record<Key, string> = {
  "tab.command": "القيادة",
  "tab.sessions": "الجلسات",
  "tab.agents": "الوكلاء",
  "tab.quota": "الكلفة والحصة",
  "tab.security": "الأمن والتدقيق",
  "tab.settings": "الإعدادات",
  "state.working": "يعمل",
  "state.idle": "خامل",
  "state.stuck": "متعثر",
  "state.done": "انتهى",
  "state.needs": "يحتاجك",
  "state.paused": "موقوف",
  "link.connecting": "جارٍ الاتصال",
  "link.live": "مباشر",
  "link.lost": "انقطع الاتصال عند {time}. هذه آخر صورة.",
  "link.denied": "هذا المتصفح بلا إذن بعد. افتح رابط البدء الذي طبعه npm run serve.",
  "level.seat": "مقعد القائد",
  "level.ops": "غرفة العمليات",
  "level.hq": "مقر القيادة",
  "time.underMinute": "أقل من دقيقة",
  "time.minutes": "{n} د",
  "time.hours": "{h} س {m} د",
  "time.days": "{n} ي",
  "time.atLeast": "على الأقل {d}",
  "notRecorded": "غير مسجَّل",
  "rows.empty": "لا جلسة ولا وكيل حيّ بعد. ابدأ جلسة Claude Code وستظهر هنا.",
  "rows.idleMore": "{n} خاملة، اعرضها",
  "rows.fold": "اطوِ الصفوف الخاملة",
};

const WORDS: Record<Lang, Record<Key, string>> = { en, ar };

/** The word for a key, with "{name}" replaced by the given values. */
export function translate(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  return WORDS[lang][key].replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all));
}

export function dirOf(lang: Lang): "ltr" | "rtl" {
  return lang === "ar" ? "rtl" : "ltr";
}

/** First run follows the browser (R-40 question 4): Arabic if the first language is Arabic. */
export function browserLang(languages: readonly string[]): Lang {
  return languages[0]?.toLowerCase().startsWith("ar") ? "ar" : "en";
}

/** Locale for Intl formats. Arabic keeps Latin digits, so numbers read the same in both languages. */
export function localeOf(lang: Lang): string {
  return lang === "ar" ? "ar-u-nu-latn" : "en-GB";
}
