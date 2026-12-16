// Words of the push switch on a paired phone (P6-007), in English and Arabic; split from i18n.ts to keep files small.

export const pushEn = {
  "push.title": "Notifications on this phone",
  "push.intro": "When something needs you, this phone gets one notification that says only \"ZenArch needs you\". It carries no content: the number is read from your own PC when you see it. It goes through your browser maker's push service, so it leaves your PC. Off until you turn it on, for this phone only.",
  "push.on": "On: this phone is told when something needs you.",
  "push.off": "Off.",
  "push.enable": "Turn on",
  "push.disable": "Turn off",
  "push.working": "Working...",
  "push.blocked": "Notifications are blocked for this site in the browser. Allow them in the browser's site settings, then turn this on.",
  "push.unsupported": "This browser cannot receive notifications here. It needs a secure page (HTTPS) and a browser with push.",
  "push.failed": "Not changed: {why}",
  "push.offline": "the cockpit did not answer",
} as const;

export const pushAr: Record<keyof typeof pushEn, string> = {
  "push.title": "الإشعارات على هذا الهاتف",
  "push.intro": "حين يحتاجك شيء يصل هذا الهاتف إشعار واحد يقول فقط «ZenArch يحتاجك». لا يحمل أي محتوى: الرقم يُقرأ من حاسوبك أنت عند رؤيته. يمر عبر خدمة الدفع لشركة متصفحك، فهو يغادر حاسوبك. مُطفأ حتى تشغّله، لهذا الهاتف وحده.",
  "push.on": "مفعّل: يُبلَّغ هذا الهاتف حين يحتاجك شيء.",
  "push.off": "مُطفأ.",
  "push.enable": "تشغيل",
  "push.disable": "إيقاف",
  "push.working": "جارٍ العمل...",
  "push.blocked": "الإشعارات محجوبة لهذا الموقع في المتصفح. اسمح بها من إعدادات المتصفح للموقع ثم شغّل هذا.",
  "push.unsupported": "لا يستطيع هذا المتصفح استقبال الإشعارات هنا. يلزم صفحة آمنة (HTTPS) ومتصفح يدعم الدفع.",
  "push.failed": "لم يتغيّر شيء: {why}",
  "push.offline": "لم تجب لوحة القيادة",
};
