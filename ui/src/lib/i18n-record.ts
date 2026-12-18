// Words of the track record in the Agents tab (P6-153), English and Arabic.
// The record is facts with counts, from receipts and proof; it is never a grade. Split from i18n.ts to keep files small.

export const recordEn = {
  "record.col": "Track record",
  "record.new": "New, no score yet: {n} of {min} finished tasks",
  "record.finished": "Finished: {n}",
  "record.verified": "Verified with proof: {n}",
  "record.claimed": "Claimed done, no proof: {n}",
  "record.sentBack": "Sent back: {n}",
  "record.stops": "Stopped, no report: {n}",
  "record.avg": "Average time: {n} min",
  "record.roles": "By role",
  "record.rolesHint": "The same facts for every agent that has the role. The plan uses them to pick an agent.",
  "record.agents": "Agents: {n}",
} as const;

export const recordAr: Record<keyof typeof recordEn, string> = {
  "record.col": "سجل الأداء",
  "record.new": "جديد، لا تقييم بعد: {n} من {min} مهام منجزة",
  "record.finished": "المنجز: {n}",
  "record.verified": "مؤكَّد بدليل: {n}",
  "record.claimed": "مُعلَن إنجازها دون دليل: {n}",
  "record.sentBack": "أُعيدت: {n}",
  "record.stops": "توقف دون تقرير: {n}",
  "record.avg": "متوسط الوقت: {n} د",
  "record.roles": "حسب الدور",
  "record.rolesHint": "الوقائع نفسها لكل وكيل له هذا الدور. تستعملها الخطة لاختيار وكيل.",
  "record.agents": "الوكلاء: {n}",
};
