// Words for the "may lead" mark of a session (P6-124), English and Arabic. What a lead may do comes from
// docs/agent-register.md and docs/lead.md.
export const leadEn = {
  "lead.word": "Lead",
  "lead.make": "Make lead",
  "lead.makeOf": "Make lead: {name}",
  "lead.stop": "Not lead",
  "lead.stopOf": "Not lead any more: {name}",
  "lead.where": "To mark a lead, press Make lead in the row of a live session.",
  "lead.whereNone": "There is no live session to mark as lead. Start one, then press Make lead in its row.",
  "lead.sure": "Make {name} a lead?",
  "lead.sure.may": "You can then hand it a task, wake it with a brief, or send it a fault of ZenArch. It can ask to hand a part of its task to another lead.",
  "lead.sure.not": "It gets no new permission: your rules and the deny list hold as before. It cannot mark a lead or change the limit.",
  "lead.sure.live": "Work reaches it only while it is connected to the chat.",
  "lead.sure.cap": "Leads that may work at the same time: {cap}. Working now: {running}. You change this in Settings.",
  "lead.sure.back": "One click takes it back. A task it already has goes on.",
  "lead.did.yes": "{name} is a lead now.",
  "lead.did.no": "{name} is not a lead any more.",
  "lead.sessions": "Sessions that are leads:",
} as const;

export const leadAr: Record<keyof typeof leadEn, string> = {
  "lead.word": "قائد",
  "lead.make": "اجعلها قائدًا",
  "lead.makeOf": "اجعلها قائدًا: {name}",
  "lead.stop": "ليست قائدًا",
  "lead.stopOf": "لم تعد قائدًا: {name}",
  "lead.where": "لتحديد قائد، اضغط «اجعلها قائدًا» في صف جلسة حيّة.",
  "lead.whereNone": "لا توجد جلسة حيّة تُحدَّد قائدًا. ابدأ واحدة، ثم اضغط «اجعلها قائدًا» في صفّها.",
  "lead.sure": "أتجعل {name} قائدًا؟",
  "lead.sure.may": "يمكنك بعدها أن تسلّمها مهمة، أو توقظها بموجز، أو ترسل إليها عطلًا في ZenArch. ويمكنها أن تطلب تسليم جزء من مهمتها إلى قائد آخر.",
  "lead.sure.not": "لا تنال أي إذن جديد: تبقى قواعدك وقائمة المنع كما هي. ولا تستطيع أن تحدّد قائدًا أو تغيّر الحد.",
  "lead.sure.live": "لا يصلها عمل إلا وهي متصلة بالمحادثة.",
  "lead.sure.cap": "القادة المسموح بعملهم في الوقت نفسه: {cap}. يعمل الآن: {running}. تغيّر هذا في الإعدادات.",
  "lead.sure.back": "ضغطة واحدة تسحب ذلك. المهمة التي عندها تستمر.",
  "lead.did.yes": "{name} قائد الآن.",
  "lead.did.no": "{name} لم تعد قائدًا.",
  "lead.sessions": "الجلسات التي هي قادة:",
};
