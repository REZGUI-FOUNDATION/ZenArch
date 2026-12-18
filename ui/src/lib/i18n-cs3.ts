// Words of the second trial fixes (18/12/2026): the Claude chat state on the connect screen, "Claude is not available" and the way
// to a model on this computer, the offer to use it for the chat, and the language switch. English and Arabic. No terminal words in
// the normal sentences: the technical details stay behind "Details" or "Advanced".

export const cs3En = {
  "chat.cut": "Claude stopped here, before the end of its reply.",
  "chat.continue": "Continue",
  "chat.continue.prompt": "Please continue where you stopped.",
  "cs.claude.chat.ready": "chat ready",
  "cs.claude.chat.checking": "starting",
  "cs.claude.chat.none": "no chat yet",
  "cs.claude.chat.no": "not answering",
  "cs.lead.claude.no": "Claude is not answering here",
  "cs.claude.unavail": "Claude chat is not available on this computer right now. Use a model on your computer.",
  "cs.claude.unavail.go": "Use a model on this computer",
  "cs.offer.ask": "Claude chat is not answering. Use {name} for the chat?",
  "cs.offer.yes": "Yes, use it",
  "cs.offer.always": "Always do this",
  "cs.offer.failed": "That did not work. Try again from Settings.",
  "cs.lang": "Language",
  "launch.adv": "Advanced: Claude in a terminal",
  "launch.adv.note": "For people who know a terminal. It may ask you to accept a warning there.",
  "launch.adv.go": "Open the terminal",
  "launch.details": "Why it may not answer: the channel of Claude Code is a research preview, and an account can be refused it. Claude Code then prints that the channel is ignored or not available.",
} as const;

export const cs3Ar: Record<keyof typeof cs3En, string> = {
  "chat.cut": "توقف Claude هنا قبل أن ينهي ردّه.",
  "chat.continue": "أكمل",
  "chat.continue.prompt": "تابع من حيث توقفت من فضلك.",
  "cs.claude.chat.ready": "المحادثة جاهزة",
  "cs.claude.chat.checking": "تبدأ",
  "cs.claude.chat.none": "لا محادثة بعد",
  "cs.claude.chat.no": "لا يجيب",
  "cs.lead.claude.no": "Claude لا يجيب هنا",
  "cs.claude.unavail": "محادثة Claude غير متاحة على هذا الحاسوب الآن. استخدم نموذجًا على حاسوبك.",
  "cs.claude.unavail.go": "استخدم نموذجًا على هذا الحاسوب",
  "cs.offer.ask": "محادثة Claude لا تجيب. نستخدم {name} للمحادثة؟",
  "cs.offer.yes": "نعم، استخدمه",
  "cs.offer.always": "افعل هذا دائمًا",
  "cs.offer.failed": "لم ينجح ذلك. حاول من الإعدادات.",
  "cs.lang": "اللغة",
  "launch.adv": "متقدم: Claude في الطرفية",
  "launch.adv.note": "لمن يعرف الطرفية. قد يطلب منك قبول تحذير هناك.",
  "launch.adv.go": "افتح الطرفية",
  "launch.details": "لماذا قد لا يجيب: قناة Claude Code نسخة تجريبية للبحث، وقد يُرفض حسابٌ منها. عندها يكتب Claude Code أن القناة متجاهَلة أو غير متاحة.",
};
