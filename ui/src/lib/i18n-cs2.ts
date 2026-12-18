// Words of the connect screen for a gateway that is installed but off, for "Use the key from the app", and for the key page of
// OmniRoute (docs/local-model.md). English and Arabic; "{name}" and "{folder}" mark a value.

export const cs2En = {
  "cs.dot.installed": "installed, off",
  "cs.lead.off": "We found {name}. It is installed, but off",
  "cs.inst.app": "{name} is installed on this computer, but it is not running.",
  "cs.inst.start": "Start it",
  "cs.inst.starting": "Starting {name}. This can take a little while.",
  "cs.inst.slow": "{name} started, but it does not answer yet. Give it a moment, then search again.",
  "cs.inst.failed": "ZenArch could not start {name}. Open the app yourself, then search again.",
  "cs.inst.folder": "ZenArch found the data folder of {name} ({folder}), but not the app to start. Open the app yourself, then search again.",
  "cs.key.app": "Use the key from {name}",
  "cs.key.app.note": "ZenArch reads the key from the app on this computer, tests it, and keeps it only in its own folder. It is never shown.",
  "cs.key.open.omniroute": "Open the API Manager page of OmniRoute",
  "cs.key.where.omniroute": "In OmniRoute, open API Manager, create a key and copy it. OmniRoute shows it only once. Then paste it here.",
} as const;

export const cs2Ar: Record<keyof typeof cs2En, string> = {
  "cs.dot.installed": "مثبّت لكنه متوقف",
  "cs.lead.off": "وجدنا {name}. هو مثبّت لكنه متوقف",
  "cs.inst.app": "{name} مثبّت على حاسوبك لكنه لا يعمل.",
  "cs.inst.start": "شغّله",
  "cs.inst.starting": "نشغّل {name}. قد يستغرق ذلك قليلًا.",
  "cs.inst.slow": "بدأ {name} لكنه لم يردّ بعد. أمهله قليلًا ثم ابحث مرة أخرى.",
  "cs.inst.failed": "تعذّر على ZenArch تشغيل {name}. افتح التطبيق بنفسك ثم ابحث مرة أخرى.",
  "cs.inst.folder": "وجد ZenArch مجلد بيانات {name} ({folder}) لكنه لم يجد التطبيق ليشغّله. افتح التطبيق بنفسك ثم ابحث مرة أخرى.",
  "cs.key.app": "استخدم المفتاح من {name}",
  "cs.key.app.note": "يقرأ ZenArch المفتاح من التطبيق على هذا الحاسوب ويختبره ويحفظه في مجلده فقط. لا يُعرض أبدًا.",
  "cs.key.open.omniroute": "افتح صفحة API Manager في OmniRoute",
  "cs.key.where.omniroute": "في OmniRoute افتح «API Manager» وأنشئ مفتاحًا وانسخه. يعرضه OmniRoute مرة واحدة فقط. ثم الصقه هنا.",
};
