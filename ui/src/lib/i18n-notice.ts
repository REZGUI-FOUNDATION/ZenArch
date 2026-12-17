// Words of the problem notice and of the panel boundary (P6-141), English and Arabic. The sentence of a problem itself comes
// from the server's table (src/core/problems-table.ts); here are the buttons and the frame. `pn.panel` is the sentence of
// ZEN-UI-01, and a test holds it equal to the table.
export const noticeEn = {
  "pn.label": "Something needs a look",
  "pn.act.seen": "Got it",
  "pn.act.health": "Open Health",
  "pn.act.settings": "Open Settings",
  "pn.act.tools": "Find tools",
  "pn.act.connect": "Connect",
  "pn.seen": "Got it",
  "pn.seen.one": "Got it: {code}",
  "pn.times": "{n} times",
  "pn.more": "{n} more on the Health page",
  "pn.panel": "A part of this page stopped working.",
  "pn.panel.rest": "The rest of the page goes on.",
  "pn.reload": "Reload this panel",
  "pn.fault": "ZenArch hit a fault on the PC",
  "pn.fault.ref": "reference {ref}",
} as const;

export const noticeAr: Record<keyof typeof noticeEn, string> = {
  "pn.label": "هناك ما يحتاج نظرة",
  "pn.act.seen": "فهمت",
  "pn.act.health": "افتح الصحة",
  "pn.act.settings": "افتح الإعدادات",
  "pn.act.tools": "ابحث عن الأدوات",
  "pn.act.connect": "اتصال",
  "pn.seen": "فهمت",
  "pn.seen.one": "فهمت: {code}",
  "pn.times": "{n} مرات",
  "pn.more": "{n} أخرى في صفحة الصحة",
  "pn.panel": "توقف جزء من هذه الصفحة عن العمل.",
  "pn.panel.rest": "تتابع بقية الصفحة عملها.",
  "pn.reload": "أعد تحميل هذا الجزء",
  "pn.fault": "واجه ZenArch عطلاً في الحاسوب",
  "pn.fault.ref": "المرجع {ref}",
};
