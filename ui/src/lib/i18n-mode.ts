// Words of the mode switch (P2-038), English and Arabic.
export const modeEn = {
  "gm.label": "Mode",
  "gm.normal": "Normal",
  "gm.god": "Godmode",
  "gm.stopped": "Stopped",
  "gm.stoppedNote": "Everything is stopped, so the mode cannot change. Godmode stays off after you resume.",
  "gm.turnOn": "Turn on godmode",
  "gm.turnOff": "Turn off",
  "gm.title": "Turn on godmode?",
  "gm.intro": "Sessions that run in bypass permissions get the godmode rules: most actions run without asking.",
  "gm.asks": "Still asks you: spending money, changes to permissions or hooks, and changes to autonomy.",
  "gm.refused": "Always refused, in every mode: reading the sign-in file, changing ZenArch's own state or answers, answering in your place, turning protection off, wiping a disk or your home folder.",
  "gm.confirm": "Turn on godmode",
  "gm.cancel": "Cancel",
  "gm.failed": "Not changed: {why}. The mode is as before.",
} as const;

export const modeAr: Record<keyof typeof modeEn, string> = {
  "gm.label": "الوضع",
  "gm.normal": "عادي",
  "gm.god": "الوضع المطلق",
  "gm.stopped": "متوقف",
  "gm.stoppedNote": "كل شيء متوقف، فلا يمكن تغيير الوضع. يبقى الوضع المطلق مغلقًا بعد الاستئناف.",
  "gm.turnOn": "تشغيل الوضع المطلق",
  "gm.turnOff": "إيقاف",
  "gm.title": "تشغيل الوضع المطلق؟",
  "gm.intro": "الجلسات التي تعمل بتجاوز الأذونات تأخذ قواعد الوضع المطلق: معظم الإجراءات تُنفَّذ دون سؤال.",
  "gm.asks": "ما زال يسألك: إنفاق المال، وتغيير الأذونات أو الخطّافات، وتغيير الاستقلالية.",
  "gm.refused": "مرفوض دائمًا في كل وضع: قراءة ملف تسجيل الدخول، وتغيير حالة ZenArch أو إجاباتها، والإجابة بدلًا منك، وإيقاف الحماية، ومسح قرص أو مجلد منزلك.",
  "gm.confirm": "تشغيل الوضع المطلق",
  "gm.cancel": "إلغاء",
  "gm.failed": "لم يتغير شيء: {why}. الوضع كما كان.",
};
