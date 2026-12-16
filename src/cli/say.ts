// Short terminal lines (#169). English always, whatever the system language (board, 14/12/2026);
// ZENARCH_LANG=ar chooses Arabic. One line each; details only with --verbose.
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
  upgrading: { en: (from: string, to: string) => `ZenArch ${from} was still running; it is replaced by ${to}.`, ar: (from: string, to: string) => `كانت النسخة ${from} ما تزال تعمل، وحلّت محلها ${to}.` },
  iconAdded: { en: () => "Added a ZenArch icon to your desktop; ZenArch now also starts when you log in (zenarch autostart off --yes to stop).", ar: () => "أضفنا أيقونة ZenArch إلى سطح المكتب، وصار ZenArch يعمل عند الدخول إلى الجهاز (للإيقاف: zenarch autostart off --yes)." },
  iconOn: { en: () => "The ZenArch icon is on your desktop and in your apps menu.", ar: () => "أيقونة ZenArch على سطح المكتب وفي قائمة التطبيقات." },
  iconOff: { en: () => "The ZenArch icon is removed.", ar: () => "حُذفت أيقونة ZenArch." },
} satisfies Record<string, Record<Lang, Line>>;
export type LineKey = keyof typeof LINES;

/** English unless ZENARCH_LANG=ar. The system locale is not read. Pure with a parameter. */
export function systemLang(env: Record<string, string | undefined> = process.env): Lang {
  return env["ZENARCH_LANG"]?.toLowerCase() === "ar" ? "ar" : "en";
}

export function say(key: LineKey, ...args: string[]): string {
  return (LINES[key][systemLang()] as Line)(...args);
}
