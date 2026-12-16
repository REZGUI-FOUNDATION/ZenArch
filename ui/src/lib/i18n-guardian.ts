// Words of the guardian row in Settings (P6-093), in English and Arabic; split from i18n.ts to keep files small.

export const guardianEn = {
  "guardian.title": "Start again after a crash",
  "guardian.hint": "A small process watches ZenArch and starts it again when it crashes or freezes, up to 3 times in 10 minutes. It never touches your agents. Each restart is recorded, and each change here goes to the audit log.",
  "guardian.on": "On.",
  "guardian.off": "Off: after a crash you start ZenArch yourself.",
  "guardian.next": "On from the next start of ZenArch.",
  "guardian.noPlugins": "ZenArch was started without plugins: it reads no agent tool and no channel. To bring them back: zenarch stop, then zenarch.",
  "guardian.enable": "Turn on",
  "guardian.disable": "Turn off",
  "guardian.working": "Working...",
  "guardian.failed": "Not changed: {why}",
  "guardian.offline": "the server did not answer",
} as const;

export const guardianAr: Record<keyof typeof guardianEn, string> = {
  "guardian.title": "التشغيل من جديد بعد العطل",
  "guardian.hint": "عملية صغيرة تراقب ZenArch وتشغّله من جديد إذا تعطّل أو تجمّد، حتى 3 مرات في 10 دقائق. لا تمس وكلاءك أبداً. كل تشغيل يُسجَّل، وكل تغيير هنا يُكتب في سجل التدقيق.",
  "guardian.on": "مفعّل.",
  "guardian.off": "مُطفأ: بعد أي عطل تشغّل ZenArch بنفسك.",
  "guardian.next": "مفعّل ابتداءً من التشغيل القادم لـ ZenArch.",
  "guardian.noPlugins": "بدأ ZenArch بدون إضافات: لا يقرأ أي أداة وكلاء ولا أي قناة. لإعادتها: zenarch stop ثم zenarch.",
  "guardian.enable": "تشغيل",
  "guardian.disable": "إيقاف",
  "guardian.working": "جارٍ العمل...",
  "guardian.failed": "لم يتغيّر شيء: {why}",
  "guardian.offline": "الخادم لم يرد",
};
