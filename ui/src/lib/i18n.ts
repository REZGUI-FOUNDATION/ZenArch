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
  "top.quota": "Quota",
  "top.fiveHour": "5 hours",
  "top.sevenDay": "7 days",
  "top.resets": "resets {time}",
  "top.waiting": "Waiting for you",
  "top.ready": "Ready",
  "top.counts": "{s} sessions, {a} agents",
  "top.updated": "updated {time}",
  "needs.title": "Needs you",
  "needs.empty": "Nothing needs you.",
  "needs.emptyHint": "Asks appear here first, oldest at the top.",
  "needs.readOnly": "Answer in the session itself. Buttons to answer here arrive in phase 2.",
  "needs.tool": "for {tool}",
  "needs.waiting": "waiting {d}",
  "reason.permission": "Asks permission",
  "reason.elicitation": "Asks a question",
  "reason.input": "Waits for your input",
  "reason.idle-prompt": "Finished, waits for you",
  "reason.approval": "Approval waits",
  "reason.approvals": "{n} approvals wait",
  "report.title": "Situation report",
  "report.window": "Last 24 hours, to {time}",
  "report.summary": "{p} prompts, {c} tool calls ({f} failed), {files} files changed.",
  "report.session": "{p} prompts, {c} tool calls",
  "report.failed": "{n} failed",
  "report.blocker": "Blocker:",
  "report.quiet": "{n} idle sessions did nothing in this window.",
  "report.none": "No session did anything in the last 24 hours.",
  "report.companies": "Agent companies",
  "report.company": "{n} agents",
  "report.seen": "seen {time}",
  "nav.label": "Sections",
  "level.label": "View level",
  "settings.local": "Kept in this browser only. Nothing is sent anywhere.",
  "settings.language": "Language",
  "settings.browser": "Browser language",
  "settings.theme": "Theme",
  "settings.system": "Follow the system",
  "settings.light": "Light",
  "settings.dark": "Dark",
} as const;

export type Key = keyof typeof en;
export type T = (key: Key, vars?: Record<string, string | number>) => string;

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
  "top.quota": "الحصة",
  "top.fiveHour": "5 ساعات",
  "top.sevenDay": "7 أيام",
  "top.resets": "تتجدد {time}",
  "top.waiting": "ينتظرك",
  "top.ready": "الجاهزية",
  "top.counts": "{s} جلسة، {a} وكيل",
  "top.updated": "حُدّثت {time}",
  "needs.title": "يحتاجك",
  "needs.empty": "لا شيء يحتاجك.",
  "needs.emptyHint": "الطلبات تظهر هنا أولاً، والأقدم في الأعلى.",
  "needs.readOnly": "أجب في الجلسة نفسها. أزرار الجواب هنا تأتي في المرحلة 2.",
  "needs.tool": "لـ {tool}",
  "needs.waiting": "ينتظر منذ {d}",
  "reason.permission": "يطلب إذناً",
  "reason.elicitation": "يطرح سؤالاً",
  "reason.input": "ينتظر مدخلاتك",
  "reason.idle-prompt": "أنهى وينتظرك",
  "reason.approval": "موافقة تنتظر",
  "reason.approvals": "{n} موافقات تنتظر",
  "report.title": "تقرير الموقف",
  "report.window": "آخر 24 ساعة، حتى {time}",
  "report.summary": "{p} طلب، و{c} استدعاء أداة ({f} فشل)، و{files} ملف تغيّر.",
  "report.session": "{p} طلب، {c} استدعاء أداة",
  "report.failed": "{n} فشل",
  "report.blocker": "العائق:",
  "report.quiet": "{n} جلسة خاملة لم تفعل شيئاً في هذه المدة.",
  "report.none": "لم تعمل أي جلسة في آخر 24 ساعة.",
  "report.companies": "شركات الوكلاء",
  "report.company": "{n} وكيل",
  "report.seen": "شوهدت {time}",
  "nav.label": "الأقسام",
  "level.label": "مستوى العرض",
  "settings.local": "تُحفظ في هذا المتصفح فقط. لا يُرسل شيء إلى أي مكان.",
  "settings.language": "اللغة",
  "settings.browser": "لغة المتصفح",
  "settings.theme": "السمة",
  "settings.system": "تتبع النظام",
  "settings.light": "فاتحة",
  "settings.dark": "داكنة",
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
