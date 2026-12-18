// Words for "unknown" (P6-152, docs/design/P6-150-honest-status.md section 2), English and Arabic. Silence is not an end:
// a row with no end signal that went quiet is unknown, never gone. After 3 hours with no signal a session is
// "probably closed" (board 18/12/2026, audit 2.5): not working, not stuck, not waiting for you.
export const beatEn = {
  "beat.unknown": "Unknown",
  "beat.unknownSince": "Unknown, last signal {d} ago",
  "beat.unknownNone": "Unknown, no signal yet",
  "beat.unknownWhy": "No end signal came, so ZenArch does not say it is gone.",
  "map.unknown": "Unknown (dashed)",
  "beat.probably-closed": "Probably closed",
  "beat.probablyClosedWhy": "No signal for 3 hours or more and no end signal: the session was most likely closed.",
} as const;

export const beatAr: Record<keyof typeof beatEn, string> = {
  "beat.unknown": "لا نعرف",
  "beat.unknownSince": "لا نعرف، آخر إشارة قبل {d}",
  "beat.unknownNone": "لا نعرف، لم تصل إشارة بعد",
  "beat.unknownWhy": "لم تصل إشارة نهاية، فلا يقول ZenArch إنها انتهت.",
  "map.unknown": "غير معروفة (متقطعة)",
  "beat.probably-closed": "مغلقة على الأرجح",
  "beat.probablyClosedWhy": "لا إشارة منذ 3 ساعات أو أكثر ولا إشارة نهاية: الجلسة أُغلقت على الأرجح.",
};
