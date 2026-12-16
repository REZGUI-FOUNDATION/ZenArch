// Words of the emergency stop button (P2-053), English and Arabic.
export const haltEn = {
  "halt.button": "Stop everything",
  "halt.short": "Stop",
  "halt.title": "Stop everything?",
  "halt.body": "Every waiting request is denied and every new action is denied in both modes, until you resume. Sessions stay open and commands that already started go on.",
  "halt.confirm": "Stop everything",
  "halt.cancel": "Cancel",
  "halt.failed": "Not stopped: {why}. Try again.",
  "halt.stopped": "Stopped",
  "halt.stoppedNote": "Everything is stopped. Godmode stays off after you resume.",
  "halt.resume": "Resume",
  "halt.resumeOnPc": "Resume on the PC",
  "halt.resumeFailed": "Not resumed: {why}. Still stopped.",
} as const;

export const haltAr: Record<keyof typeof haltEn, string> = {
  "halt.button": "أوقف كل شيء",
  "halt.short": "أوقف",
  "halt.title": "أتوقف كل شيء؟",
  "halt.body": "يُرفض كل طلب ينتظر ويُرفض كل إجراء جديد في الوضعين حتى تستأنف. تبقى الجلسات مفتوحة وتستمر الأوامر التي بدأت.",
  "halt.confirm": "أوقف كل شيء",
  "halt.cancel": "إلغاء",
  "halt.failed": "لم يتوقف شيء: {why}. حاول مرة أخرى.",
  "halt.stopped": "متوقف",
  "halt.stoppedNote": "كل شيء متوقف. يبقى الوضع المطلق مغلقًا بعد الاستئناف.",
  "halt.resume": "استئناف",
  "halt.resumeOnPc": "استأنف من الحاسوب",
  "halt.resumeFailed": "لم يُستأنف: {why}. ما زال متوقفًا.",
};
