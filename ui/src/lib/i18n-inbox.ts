// Words of the Needs-you tab (P2-041 to P2-044), in English and Arabic; split from i18n.ts to keep files small.

export const inboxEn = {
  "tab.needs": "Needs you",
  "inbox.list": "Waiting, oldest first",
  "inbox.pane": "The selected item",
  "inbox.risk": "Risk",
  "inbox.riskNone": "Not assessed yet: the policy engine brings it",
  "inbox.waitUnknown": "wait not recorded",
  "inbox.answerThere": "Answer this in the session or the orchestrator itself; ZenArch cannot answer it for you yet.",
} as const;

export const inboxAr: Record<keyof typeof inboxEn, string> = {
  "tab.needs": "يحتاجك",
  "inbox.list": "ما ينتظر، الأقدم أولًا",
  "inbox.pane": "العنصر المحدد",
  "inbox.risk": "الخطورة",
  "inbox.riskNone": "لم تُقيَّم بعد: يأتي بها محرك السياسات",
  "inbox.waitUnknown": "مدة الانتظار غير مسجلة",
  "inbox.answerThere": "أجب عن هذا في الجلسة أو في المنسِّق نفسه؛ لا يستطيع ZenArch الإجابة عنك بعد.",
};
