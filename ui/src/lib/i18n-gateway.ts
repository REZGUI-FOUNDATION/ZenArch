// Words for the gateway panel in the Agents tab (P5-071), English and Arabic. The dot words are the connect screen's (cs.dot.*).
export const gwEn = {
  "gw.title": "Gateway models",
  "gw.hint": "Helpers only. They write drafts for you to check; they never lead. ZenArch keeps no answer.",
  "gw.check": "Check again",
  "gw.checking": "Looking",
  "gw.primary": "primary",
  "gw.backup": "backup",
  "gw.models": "{n} models",
  "gw.connectFirst": "Connect it first",
  "gw.connect": "Open the connect screen",
} as const;

export const gwAr: Record<keyof typeof gwEn, string> = {
  "gw.title": "نماذج البوابات",
  "gw.hint": "مساعدة فقط. تكتب مسوّدات لتراجعها أنت، ولا تقود أبدًا. لا يحتفظ ZenArch بأي إجابة.",
  "gw.check": "افحص من جديد",
  "gw.checking": "نبحث",
  "gw.primary": "الأساسية",
  "gw.backup": "الاحتياطية",
  "gw.models": "{n} نموذجًا",
  "gw.connectFirst": "اربطها أولًا",
  "gw.connect": "افتح شاشة الربط",
};
