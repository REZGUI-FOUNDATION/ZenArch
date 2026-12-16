// Words of the bots registry in the Agents tab (P6-063), in English and Arabic; split from i18n.ts to keep files small.

export const botsEn = {
  "bots.title": "Bots",
  "bots.none": "No bot is registered. A bot profile says which channel it uses, what it may do and how far it may go.",
  "bots.col.channel": "Channel",
  "bots.col.can": "May do",
  "bots.col.autonomy": "Asks",
  "bots.col.ceiling": "Highest level",
  "bots.ask": "Every action",
  "bots.rules": "By the autonomy rules",
  "bots.noChannel": "None",
  "bots.remove": "Remove",
  "bots.removeConfirm": "Remove {name}? Its actions will no longer be allowed.",
  "bots.removeYes": "Yes, remove",
  "bots.cancel": "Cancel",
  "bots.removed": "{name} removed.",
  "bots.failed": "Not removed: {why}",
  "bots.offline": "the server did not answer",
} as const;

export const botsAr: Record<keyof typeof botsEn, string> = {
  "bots.title": "الروبوتات",
  "bots.none": "لا روبوت مسجّل. ملف الروبوت يحدد قناته وما يحق له فعله وإلى أي مستوى.",
  "bots.col.channel": "القناة",
  "bots.col.can": "يحق له",
  "bots.col.autonomy": "يسأل",
  "bots.col.ceiling": "أعلى مستوى",
  "bots.ask": "عن كل فعل",
  "bots.rules": "حسب قواعد الاستقلالية",
  "bots.noChannel": "لا شيء",
  "bots.remove": "إزالة",
  "bots.removeConfirm": "إزالة {name}؟ لن يُسمح بأفعاله بعد الآن.",
  "bots.removeYes": "نعم، أزل",
  "bots.cancel": "إلغاء",
  "bots.removed": "أُزيل {name}.",
  "bots.failed": "لم يُزل: {why}",
  "bots.offline": "لم يجب الخادم",
};
