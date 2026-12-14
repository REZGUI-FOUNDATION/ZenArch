// Short terminal lines in the user's language (#169): Arabic when the system locale is Arabic, else English.
// ZENARCH_LANG=ar|en overrides the system. One line each; details only with --verbose.
export type Lang = "ar" | "en";

type Line = (...a: string[]) => string;
const LINES = {
  open: { en: () => "ZenArch is open in your browser.", ar: () => "ZenArch مفتوح في متصفحك." },
  running: { en: (p) => `ZenArch is running on port ${p}.`, ar: (p) => `ZenArch يعمل على المنفذ ${p}.` },
  notStarted: { en: (log) => `ZenArch did not start. Details: ${log}`, ar: (log) => `تعذّر تشغيل ZenArch. التفاصيل: ${log}` },
  stopped: { en: () => "ZenArch stopped.", ar: () => "أُوقف ZenArch." },
  notRunning: { en: () => "ZenArch is not running.", ar: () => "ZenArch لا يعمل الآن." },
  cantStop: { en: (pid, m) => `Cannot stop ZenArch (pid ${pid}): ${m}`, ar: (pid, m) => `تعذّر إيقاف ZenArch (pid ${pid}): ${m}` },
  portsBusy: { en: () => "Ports 3700-3719 are all busy. Free one, or run: zenarch --port <n>", ar: () => "المنافذ 3700-3719 كلها مشغولة. حرّر واحداً، أو شغّل: zenarch --port <n>" },
  portBusy: { en: (p) => `Port ${p} is busy. Run zenarch without --port to pick a free one.`, ar: (p) => `المنفذ ${p} مشغول. شغّل zenarch بدون --port ليختار منفذاً حراً.` },
  iconAdded: { en: () => "Added a ZenArch icon to your desktop; ZenArch now also starts when you log in (zenarch autostart off --yes to stop).", ar: () => "أضفنا أيقونة ZenArch إلى سطح المكتب، وصار ZenArch يعمل عند الدخول إلى الجهاز (للإيقاف: zenarch autostart off --yes)." },
  iconOn: { en: () => "The ZenArch icon is on your desktop and in your apps menu.", ar: () => "أيقونة ZenArch على سطح المكتب وفي قائمة التطبيقات." },
  iconOff: { en: () => "The ZenArch icon is removed.", ar: () => "حُذفت أيقونة ZenArch." },
} satisfies Record<string, Record<Lang, Line>>;
export type LineKey = keyof typeof LINES;

/** The language from ZENARCH_LANG, then LC_ALL, LC_MESSAGES, LANG, then the Intl locale. Pure with parameters. */
export function systemLang(env: Record<string, string | undefined> = process.env, locale = Intl.DateTimeFormat().resolvedOptions().locale): Lang {
  const forced = env["ZENARCH_LANG"]?.toLowerCase();
  if (forced === "ar" || forced === "en") return forced;
  const tag = env["LC_ALL"] || env["LC_MESSAGES"] || env["LANG"] || locale;
  return /^ar([-_.]|$)/i.test(tag) ? "ar" : "en";
}

export function say(key: LineKey, ...args: string[]): string {
  return (LINES[key][systemLang()] as Line)(...args);
}
