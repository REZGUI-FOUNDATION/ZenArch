// Words of the attention manager (P2-091 to P2-094), in English and Arabic; split from i18n.ts to keep files small.

export const attentionEn = {
  "quiet.title": "Quiet hours",
  "quiet.on": "Hold alerts during these hours",
  "quiet.from": "From",
  "quiet.to": "To",
  "quiet.passes": "Still alert for",
  "quiet.level.critical": "Critical only",
  "quiet.level.decision": "Critical and decisions",
  "quiet.level.important": "Critical, decisions and important",
  "quiet.save": "Save hours",
  "quiet.hint": "Off until you set them. Critical alerts (a refused dangerous action, a secret written to a file) always pass. The rest waits and comes as one notification when the hours end. Each change goes to the audit log.",
  "quiet.digest": "{n} alerts waited during the quiet hours.",
} as const;

export const attentionAr: Record<keyof typeof attentionEn, string> = {
  "quiet.title": "ساعات الهدوء",
  "quiet.on": "أمسِك التنبيهات خلال هذه الساعات",
  "quiet.from": "من",
  "quiet.to": "إلى",
  "quiet.passes": "نبّهني مع ذلك لـ",
  "quiet.level.critical": "الحرج فقط",
  "quiet.level.decision": "الحرج والقرارات",
  "quiet.level.important": "الحرج والقرارات والمهم",
  "quiet.save": "احفظ الساعات",
  "quiet.hint": "معطّلة حتى تضبطها. التنبيهات الحرجة (عمل خطير مرفوض، سرّ كُتب في ملف) تمرّ دائماً. الباقي ينتظر ويصل في إشعار واحد عند انتهاء الساعات. كل تغيير يُكتب في سجل التدقيق.",
  "quiet.digest": "{n} تنبيهات انتظرت خلال ساعات الهدوء.",
};
