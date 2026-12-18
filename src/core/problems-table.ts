// The table of problem codes (P6-140, design docs/design/P6-139-nothing-silent.md part 1). One row per fault that can
// really happen today: [code, level, button, sentence en, sentence ar, what ZenArch does en, what ZenArch does ar].
// The sentence is one plain sentence with no jargon. `doing` says what ZenArch does about it, or what it needs.
// A code is never reused: a retired code moves to RETIRED in problems.ts and its row is removed, never renamed.
// docs/problems.md is made from this table by scripts/problems-doc.mjs.
export type Level = "broken" | "weak" | "info";
export const ACTIONS = ["none", "retry", "open-health", "repair", "restart", "open-settings", "connect", "open-link-help"] as const;
export type Action = (typeof ACTIONS)[number];
export type Row = readonly [code: string, level: Level, action: Action, en: string, ar: string, doingEn: string, doingAr: string];

export const ROWS: readonly Row[] = [
  // The core: an error nobody caught, a page that failed.
  ["ZEN-CORE-01", "broken", "restart", "Something failed inside ZenArch and nothing caught it.", "حدث خطأ داخل ZenArch ولم يلتقطه أحد.", "ZenArch wrote it in its log and goes on. If it comes back, restart ZenArch.", "سجّله ZenArch وتابع العمل. إن عاد الخطأ فأعد تشغيل ZenArch."],
  ["ZEN-CORE-02", "weak", "retry", "A page of ZenArch could not answer.", "لم تستطع إحدى صفحات ZenArch أن تردّ.", "The cause is in the server log, under the reference shown. Try again.", "السبب في سجل الخادم تحت المرجع الظاهر. حاول مرة أخرى."],
  // The chat and the gateway: one code for each reason a call can fail.
  ["ZEN-CHAT-01", "weak", "retry", "The gateway does not answer.", "البوابة لا تردّ.", "ZenArch asked and got nothing. Start the gateway, then try again.", "سأل ZenArch ولم يصله ردّ. شغّل البوابة ثم حاول مرة أخرى."],
  ["ZEN-CHAT-02", "broken", "open-settings", "The gateway refused the key.", "رفضت البوابة المفتاح.", "Nothing is sent again until you check the key in Settings.", "لن يُرسل شيء حتى تراجع المفتاح في الإعدادات."],
  ["ZEN-CHAT-03", "weak", "open-settings", "The gateway has no such model.", "لا يوجد هذا النموذج في البوابة.", "Choose another model in Settings.", "اختر نموذجاً آخر في الإعدادات."],
  ["ZEN-CHAT-04", "weak", "retry", "The gateway says its limit is reached.", "تقول البوابة إنك بلغت حدّها.", "Wait a little, or choose another model, then try again.", "انتظر قليلاً أو اختر نموذجاً آخر ثم حاول مرة أخرى."],
  ["ZEN-CHAT-05", "weak", "retry", "The model took too long to answer.", "تأخّر النموذج كثيراً في الردّ.", "ZenArch stopped waiting. Try again, or choose a faster model.", "توقف ZenArch عن الانتظار. حاول مرة أخرى أو اختر نموذجاً أسرع."],
  ["ZEN-CHAT-06", "weak", "retry", "The answer was cut off before its end.", "انقطع الردّ قبل أن ينتهي.", "ZenArch kept what arrived. Try again for the whole answer.", "احتفظ ZenArch بما وصل. حاول مرة أخرى لتحصل على الردّ كاملاً."],
  ["ZEN-CHAT-07", "weak", "retry", "The model sent an empty answer.", "أرسل النموذج ردّاً فارغاً.", "Nothing was added to the chat. Try again.", "لم يُضف شيء إلى المحادثة. حاول مرة أخرى."],
  ["ZEN-CHAT-08", "info", "none", "The answer was stopped.", "أُوقف الردّ.", "You asked for it, so nothing is wrong.", "أنت طلبت ذلك، فلا يوجد خلل."],
  ["ZEN-CHAT-09", "weak", "retry", "The gateway answered with an error.", "ردّت البوابة بخطأ.", "ZenArch kept no part of it. Try again, or look at the gateway.", "لم يحتفظ ZenArch بأي جزء منه. حاول مرة أخرى أو افحص البوابة."],
  ["ZEN-CHAT-10", "weak", "retry", "The answer of the gateway could not be read.", "تعذّرت قراءة ردّ البوابة.", "ZenArch dropped it. Try again, or check that the address is an OpenAI-compatible gateway.", "تجاهله ZenArch. حاول مرة أخرى أو تأكد أن العنوان بوابة متوافقة مع OpenAI."],
  ["ZEN-CHAT-11", "weak", "retry", "The chat session could not be started.", "تعذّر بدء جلسة المحادثة.", "Nothing was started. Try again.", "لم يبدأ شيء. حاول مرة أخرى."],
  // The page: a panel that threw.
  ["ZEN-UI-01", "weak", "retry", "A part of this page stopped working.", "توقف جزء من هذه الصفحة عن العمل.", "The rest of the page goes on. Reload that part, or reload the page.", "تتابع بقية الصفحة عملها. أعد تحميل هذا الجزء أو الصفحة كلها."],
  // Connecting tools.
  ["ZEN-CONN-01", "broken", "connect", "ZenArch could not connect to Claude Code.", "تعذّر على ZenArch أن يتصل بـ Claude Code.", "Nothing was changed in its settings. Try Connect again.", "لم يتغيّر شيء في إعداداته. اضغط «اتصال» مرة أخرى."],
  ["ZEN-CONN-02", "weak", "connect", "The connection could not be undone.", "تعذّر التراجع عن الاتصال.", "The settings are as they were. Try again, or remove the entries by hand.", "الإعدادات كما كانت. حاول مرة أخرى أو احذف الإدخالات بيدك."],
  ["ZEN-CONN-03", "weak", "connect", "A tool was found but did not accept the connection.", "وُجدت أداة لكنها لم تقبل الاتصال.", "ZenArch tells you what it needs from the tool. Check it, then connect again.", "يقول لك ZenArch ما يحتاجه من الأداة. افحصها ثم اتصل مرة أخرى."],
  ["ZEN-CONN-04", "weak", "open-link-help", "ZenArch could not find the tools on this PC.", "تعذّر على ZenArch أن يجد الأدوات في هذا الجهاز.", "The search stopped. Add the address or the folder by hand.", "توقف البحث. أضف العنوان أو المجلد بيدك."],
  ["ZEN-CONN-05", "weak", "retry", "A gateway could not be started.", "تعذّر تشغيل تطبيق البوابة.", "ZenArch changed nothing. Start the gateway yourself, then search again.", "لم يغيّر ZenArch شيئاً. افتح التطبيق بنفسك ثم ابحث مرة أخرى."],
  ["ZEN-CONN-06", "weak", "open-link-help", "The key could not be taken from the gateway.", "تعذّر أخذ المفتاح من تطبيق البوابة.", "ZenArch read nothing it could not check. Open the gateway, copy the key, and paste it.", "لم يقرأ ZenArch ما لا يستطيع التحقق منه. افتح التطبيق وانسخ المفتاح والصقه."],
  // Sensors (hooks in the settings of the agent tool).
  ["ZEN-SENS-01", "broken", "repair", "ZenArch's entries are gone from the settings of Claude Code.", "اختفت إدخالات ZenArch من إعدادات Claude Code.", "ZenArch can put them back after a copy, and asks you first.", "يستطيع ZenArch إعادتها بعد أخذ نسخة، ويسألك أولاً."],
  ["ZEN-SENS-02", "weak", "repair", "Some of ZenArch's entries are missing from the settings of Claude Code.", "بعض إدخالات ZenArch ناقصة في إعدادات Claude Code.", "ZenArch can write the missing ones after a copy, and asks you first.", "يستطيع ZenArch كتابة الناقص بعد أخذ نسخة، ويسألك أولاً."],
  ["ZEN-SENS-03", "broken", "repair", "The entries in Claude Code point to a place where ZenArch is not any more.", "إدخالات Claude Code تشير إلى مكان لم يعد فيه ZenArch.", "ZenArch can write the right place after a copy, and asks you first.", "يستطيع ZenArch كتابة المكان الصحيح بعد أخذ نسخة، ويسألك أولاً."],
  ["ZEN-SENS-04", "weak", "open-health", "The entries in Claude Code belong to another copy of ZenArch.", "إدخالات Claude Code تخص نسخة أخرى من ZenArch.", "ZenArch changes nothing. You choose which copy keeps them.", "لا يغيّر ZenArch شيئاً. أنت تختار أي نسخة تحتفظ بها."],
  ["ZEN-SENS-05", "weak", "open-health", "Claude Code works, but its sensors send nothing.", "Claude Code يعمل لكن حساساته لا ترسل شيئاً.", "ZenArch tells you and changes nothing. Restart the session of Claude Code.", "يخبرك ZenArch ولا يغيّر شيئاً. أعد تشغيل جلسة Claude Code."],
  ["ZEN-SENS-06", "weak", "open-health", "The settings file of Claude Code cannot be read.", "تعذّرت قراءة ملف إعدادات Claude Code.", "ZenArch changes nothing in it. Check that the file is valid.", "لا يغيّر ZenArch فيه شيئاً. تأكد أن الملف سليم."],
  // The index, the audit log, the control documents, the disk.
  ["ZEN-INDEX-01", "broken", "repair", "The search index cannot be read.", "تعذّرت قراءة فهرس البحث.", "ZenArch removes it and builds it again from the records. Nothing is lost.", "يحذفه ZenArch ويبنيه من جديد من السجلات. لا يضيع شيء."],
  ["ZEN-INDEX-02", "broken", "open-health", "The search index could not be built again.", "تعذّر بناء فهرس البحث من جديد.", "The records are safe. Free some disk space, then repair again.", "السجلات سليمة. حرّر بعض المساحة ثم أصلح مرة أخرى."],
  ["ZEN-AUDIT-01", "broken", "repair", "The last line of the audit log is damaged.", "السطر الأخير من سجل التدقيق تالف.", "ZenArch starts a new part after it. No line is deleted.", "يبدأ ZenArch جزءاً جديداً بعده. لا يُحذف أي سطر."],
  ["ZEN-AUDIT-02", "broken", "repair", "The clock of this PC went back, so the audit log cannot go on.", "رجعت ساعة هذا الجهاز إلى الوراء، فلا يستطيع سجل التدقيق أن يتابع.", "ZenArch starts a new part and says why. No line is deleted.", "يبدأ ZenArch جزءاً جديداً ويذكر السبب. لا يُحذف أي سطر."],
  ["ZEN-AUDIT-03", "broken", "open-health", "The audit log cannot take a line, so nothing was done.", "لا يستطيع سجل التدقيق أن يقبل سطراً، فلم يُنفَّذ شيء.", "ZenArch does nothing that it cannot write down. Repair the audit log first.", "لا ينفّذ ZenArch ما لا يستطيع تسجيله. أصلح سجل التدقيق أولاً."],
  ["ZEN-DOC-01", "broken", "repair", "A settings file of ZenArch is damaged.", "ملف إعدادات من ZenArch تالف.", "ZenArch keeps the damaged file and does not change it. A repair uses the last good copy.", "يحتفظ ZenArch بالملف التالف ولا يغيّره. يستعمل الإصلاح آخر نسخة سليمة."],
  ["ZEN-DOC-02", "weak", "retry", "A setting could not be saved.", "تعذّر حفظ إعداد.", "The old value is kept. Try again.", "بقيت القيمة القديمة. حاول مرة أخرى."],
  ["ZEN-DOC-03", "broken", "open-health", "A damaged settings file has no good copy.", "ملف الإعدادات التالف ليست له نسخة سليمة.", "ZenArch changes nothing. Restore the file from a backup.", "لا يغيّر ZenArch شيئاً. استرجع الملف من نسخة احتياطية."],
  ["ZEN-DISK-01", "weak", "open-health", "Little space is left on the disk.", "بقيت مساحة قليلة على القرص.", "ZenArch deletes nothing. Free some space soon.", "لا يحذف ZenArch شيئاً. حرّر بعض المساحة قريباً."],
  ["ZEN-DISK-02", "broken", "open-health", "The disk is almost full, so ZenArch cannot save safely.", "القرص شبه ممتلئ، فلا يستطيع ZenArch أن يحفظ بأمان.", "ZenArch makes no change that needs a copy. Free some space now.", "لا يجري ZenArch تغييراً يحتاج إلى نسخة. حرّر مساحة الآن."],
  // Plugins and adapters.
  ["ZEN-PLUG-01", "weak", "repair", "A plugin stopped and does not stay up.", "توقفت إضافة ولا تبقى تعمل.", "ZenArch can start it once more. The others go on.", "يستطيع ZenArch أن يشغّلها مرة أخرى. وتتابع الأخريات."],
  ["ZEN-PLUG-02", "weak", "open-health", "A plugin did not pass the check, so it was not started.", "لم تنجح إضافة في الفحص فلم تُشغَّل.", "ZenArch keeps it off. The Health page says what the check found.", "يبقيها ZenArch مطفأة. تقول صفحة الصحة ما وجده الفحص."],
  ["ZEN-PLUG-03", "weak", "retry", "A plugin could not be started.", "تعذّر تشغيل إضافة.", "Nothing else is affected. Try again.", "لا يتأثر شيء آخر. حاول مرة أخرى."],
  ["ZEN-ADAPT-01", "weak", "repair", "A connected tool answered before and does not now.", "أداة متصلة كانت تردّ ولا تردّ الآن.", "ZenArch asks it again, and asks less often while it is quiet.", "يسألها ZenArch مرة أخرى، ويقلّل مرات السؤال ما دامت صامتة."],
  ["ZEN-ADAPT-02", "weak", "open-health", "A connected tool could not be started.", "تعذّر تشغيل أداة متصلة.", "The others go on. Check the tool, then restart ZenArch.", "تتابع الأخريات. افحص الأداة ثم أعد تشغيل ZenArch."],
  ["ZEN-CHECK-01", "weak", "open-health", "A check of ZenArch failed, so the state of its part is not known.", "فشل فحص في ZenArch، فحالة الجزء غير معروفة.", "ZenArch changes nothing for a part it cannot see.", "لا يغيّر ZenArch شيئاً في جزء لا يستطيع رؤيته."],
  ["ZEN-CHECK-02", "weak", "open-health", "A check of ZenArch took too long, so the state of its part is not known.", "استغرق فحص في ZenArch وقتاً طويلاً، فحالة الجزء غير معروفة.", "ZenArch changes nothing for a part it cannot see.", "لا يغيّر ZenArch شيئاً في جزء لا يستطيع رؤيته."],
  // The server and its guardian.
  ["ZEN-SERVE-01", "info", "none", "The usual port is busy, so ZenArch uses another one.", "المنفذ المعتاد مشغول، فيستعمل ZenArch منفذاً آخر.", "Nothing to do. Open the address ZenArch printed.", "لا شيء مطلوب. افتح العنوان الذي كتبه ZenArch."],
  ["ZEN-SERVE-02", "broken", "none", "All the ports of ZenArch are busy.", "كل منافذ ZenArch مشغولة.", "ZenArch did not start. Free one of the ports 3700 to 3719, or choose one with --port.", "لم يبدأ ZenArch. حرّر أحد المنافذ من 3700 إلى 3719 أو اختر منفذاً بـ --port."],
  ["ZEN-SERVE-03", "broken", "restart", "The server of ZenArch did not start.", "لم يبدأ خادم ZenArch.", "The reason is in the server log. Restart ZenArch.", "السبب في سجل الخادم. أعد تشغيل ZenArch."],
  ["ZEN-SERVE-04", "broken", "none", "ZenArch cannot write in its data folder.", "لا يستطيع ZenArch أن يكتب في مجلد بياناته.", "ZenArch did not start. Check that the folder exists and that you may write in it.", "لم يبدأ ZenArch. تأكد أن المجلد موجود وأن لك حق الكتابة فيه."],
  ["ZEN-GUARD-01", "info", "open-health", "The server stopped by itself and was started again.", "توقف الخادم من تلقاء نفسه وأُعيد تشغيله.", "The guardian started it. The Health page shows the incident.", "شغّله الحارس من جديد. تعرض صفحة الصحة الحادثة."],
  ["ZEN-GUARD-02", "info", "open-health", "The server froze and was started again.", "تجمّد الخادم وأُعيد تشغيله.", "The guardian started it. The Health page shows the incident.", "شغّله الحارس من جديد. تعرض صفحة الصحة الحادثة."],
  ["ZEN-GUARD-03", "broken", "restart", "The server does not stay up, so ZenArch shows a safe page.", "الخادم لا يبقى يعمل، فيعرض ZenArch صفحة آمنة.", "The guardian stopped trying. The safe page shows the end of the log and a Retry button.", "كفّ الحارس عن المحاولة. تعرض الصفحة الآمنة آخر السجل وزر إعادة المحاولة."],
  ["ZEN-SERVE-05", "broken", "none", "ZenArch could not stop the server that is running.", "تعذّر على ZenArch إيقاف الخادم الذي يعمل.", "Nothing was restarted. Stop it by hand, then start ZenArch again.", "لم يُعد تشغيل شيء. أوقفه بيدك ثم شغّل ZenArch من جديد."],
  ["ZEN-SERVE-06", "weak", "none", "Other accounts on this PC can read the data folder of ZenArch.", "حسابات أخرى في هذا الجهاز تستطيع قراءة مجلد بيانات ZenArch.", "ZenArch changes nothing. Remove them in the Security tab of the folder, or choose a private folder with ZENARCH_HOME.", "لا يغيّر ZenArch شيئاً. أزلها من تبويب الأمان في المجلد أو اختر مجلداً خاصاً بالمتغير ZENARCH_HOME."],
  ["ZEN-SERVE-07", "broken", "none", "This PC lacks what ZenArch needs to start: Node.js 24 or newer, or the built screen.", "ينقص هذا الجهاز ما يحتاجه ZenArch ليبدأ: Node.js 24 أو أحدث، أو الشاشة المبنية.", "Update Node.js or install ZenArch again, then run the check again.", "حدّث Node.js أو ثبّت ZenArch من جديد ثم أعد الفحص."],
  // Updates.
  ["ZEN-UPD-01", "weak", "retry", "ZenArch could not look for a new version.", "تعذّر على ZenArch أن يبحث عن نسخة جديدة.", "The version you have goes on working. Try again later.", "تتابع النسخة التي عندك عملها. حاول لاحقاً."],
  ["ZEN-UPD-02", "weak", "retry", "The update could not be installed.", "تعذّر تثبيت التحديث.", "The version you have is kept. The command to go back is in update.log.", "بقيت النسخة التي عندك. أمر الرجوع موجود في update.log."],
  ["ZEN-UPD-03", "broken", "restart", "ZenArch could not start again after the update.", "تعذّر أن يبدأ ZenArch بعد التحديث.", "The guardian shows a safe page. Restart, or go back with the command in update.log.", "يعرض الحارس صفحة آمنة. أعد التشغيل أو ارجع بالأمر الموجود في update.log."],
  // The phone, push and chat channels.
  ["ZEN-PHONE-01", "weak", "open-settings", "The door for the phone could not be opened.", "تعذّر فتح الباب للهاتف.", "The phone stays off. Check the address in Settings, Phone.", "يبقى الهاتف مطفأً. راجع العنوان في الإعدادات، الهاتف."],
  ["ZEN-PHONE-02", "weak", "retry", "The phone could not be paired.", "تعذّر إقران الهاتف.", "The code is not used up. Try again with a new code.", "لم يُستهلك الرمز. حاول مرة أخرى برمز جديد."],
  ["ZEN-PUSH-01", "weak", "retry", "A notice could not be sent to the phone.", "تعذّر إرسال إشعار إلى الهاتف.", "The notice stays in ZenArch. ZenArch tries again later.", "يبقى الإشعار في ZenArch. يحاول مرة أخرى لاحقاً."],
  ["ZEN-PUSH-02", "weak", "open-settings", "A phone does not receive notices any more.", "لم يعد هاتف يستقبل الإشعارات.", "ZenArch dropped its address. Turn notices on again on the phone.", "حذف ZenArch عنوانه. شغّل الإشعارات من جديد على الهاتف."],
  ["ZEN-TG-01", "broken", "open-settings", "Telegram refused the bot token.", "رفض Telegram رمز البوت.", "ZenArch stopped listening. Enter the token again in Settings.", "توقف ZenArch عن الاستماع. أدخل الرمز مرة أخرى في الإعدادات."],
  ["ZEN-TG-02", "weak", "retry", "Telegram cannot be reached.", "لا يمكن الوصول إلى Telegram.", "ZenArch tries again by itself.", "يحاول ZenArch مرة أخرى من تلقاء نفسه."],
  ["ZEN-TG-03", "weak", "retry", "A message could not be sent to Telegram.", "تعذّر إرسال رسالة إلى Telegram.", "The message was not sent. Try again.", "لم تُرسل الرسالة. حاول مرة أخرى."],
  // Captures, uploads, tasks, recipes.
  ["ZEN-CAP-01", "weak", "retry", "A capture could not be saved.", "تعذّر حفظ اللقطة.", "Nothing was stored. Try again.", "لم يُخزَّن شيء. حاول مرة أخرى."],
  ["ZEN-CAP-02", "weak", "none", "The file was refused: it is too big or of a kind ZenArch does not take.", "رُفض الملف: إما أنه كبير جداً أو من نوع لا يقبله ZenArch.", "Nothing was stored. Choose a smaller file or another kind.", "لم يُخزَّن شيء. اختر ملفاً أصغر أو من نوع آخر."],
  ["ZEN-CAP-03", "weak", "retry", "A capture could not be sorted.", "تعذّر ترتيب اللقطة.", "It stays in the inbox. Try again.", "تبقى في الوارد. حاول مرة أخرى."],
  ["ZEN-TASK-01", "weak", "retry", "A task could not be saved.", "تعذّر حفظ المهمة.", "The task is as it was. Try again.", "المهمة كما كانت. حاول مرة أخرى."],
  ["ZEN-TASK-02", "weak", "open-health", "A recurring task could not be created at its time.", "تعذّر إنشاء مهمة متكررة في وقتها.", "ZenArch tries again at the next minute.", "يحاول ZenArch مرة أخرى في الدقيقة التالية."],
  ["ZEN-RECIPE-01", "weak", "retry", "A recipe could not be run.", "تعذّر تشغيل وصفة.", "Nothing that it started is left half done. Try again.", "لا يبقى شيء مما بدأته ناقصاً. حاول مرة أخرى."],
  ["ZEN-RECIPE-02", "weak", "none", "A recipe file cannot be read.", "تعذّرت قراءة ملف وصفة.", "ZenArch skips it. Check the file.", "يتجاوزه ZenArch. افحص الملف."],
  // Backup and restore.
  ["ZEN-BACKUP-01", "weak", "retry", "The backup could not be made.", "تعذّر عمل النسخة الاحتياطية.", "No partial file is left. Check the disk space and try again.", "لا يبقى ملف ناقص. افحص مساحة القرص وحاول مرة أخرى."],
  ["ZEN-BACKUP-02", "broken", "none", "The backup could not be restored.", "تعذّر استرجاع النسخة الاحتياطية.", "Your data was not changed. Check the file and the folder.", "لم تتغيّر بياناتك. افحص الملف والمجلد."],
  ["ZEN-BACKUP-03", "broken", "none", "The backup file is damaged or not safe to open.", "ملف النسخة الاحتياطية تالف أو غير آمن للفتح.", "ZenArch refused it and changed nothing. Use another backup.", "رفضه ZenArch ولم يغيّر شيئاً. استعمل نسخة أخرى."],
  // What a repair did.
  ["ZEN-REPAIR-01", "info", "none", "A part was repaired by ZenArch by itself.", "أصلح ZenArch جزءاً من تلقاء نفسه.", "Nothing to do. The Health page shows what was done.", "لا شيء مطلوب. تعرض صفحة الصحة ما جرى."],
  ["ZEN-REPAIR-02", "weak", "open-health", "A repair waits for your yes.", "إصلاح ينتظر موافقتك.", "ZenArch changes nothing until you answer.", "لا يغيّر ZenArch شيئاً حتى تجيب."],
  ["ZEN-REPAIR-03", "weak", "open-health", "ZenArch set a part aside after its repairs did not work.", "وضع ZenArch جزءاً جانباً بعد أن فشلت إصلاحاته.", "It stops trying that part. Retry it on the Health page.", "كفّ عن محاولة هذا الجزء. أعد المحاولة من صفحة الصحة."],
  ["ZEN-REPAIR-05", "weak", "restart", "The repair could not be run through the server.", "تعذّر تشغيل الإصلاح عبر الخادم.", "Nothing was repaired, so that no second engine runs beside the server. Restart ZenArch, then try again.", "لم يُصلَح شيء كي لا يعمل محرك ثانٍ بجانب الخادم. أعد تشغيل ZenArch ثم حاول مرة أخرى."],
  ["ZEN-REPAIR-04", "broken", "open-health", "A repair failed and could not put everything back.", "فشل إصلاح ولم يستطع إعادة كل شيء كما كان.", "ZenArch stopped. Look at the incident on the Health page.", "توقف ZenArch. انظر إلى الحادثة في صفحة الصحة."],
  // The assistant: no model can answer (board trial 18/12/2026: the top bar was green while no chat answered).
  ["ZEN-MODEL-01", "weak", "connect", "No model can answer yet.", "لا يوجد نموذج يستطيع الردّ بعد.", "ZenArch needs one to chat and to write plans. Connect a model, or open a Claude chat and accept its warning in the terminal.", "يحتاج ZenArch نموذجًا للمحادثة وكتابة الخطط. وصّل نموذجًا، أو افتح محادثة Claude واقبل تحذيرها في الطرفية."],
  // Plans (P7-097): the model's plan, a step that failed twice, a plan that reached its budget.
  ["ZEN-PLAN-01", "weak", "retry", "The model gave no usable plan.", "لم يعطِ النموذج خطة صالحة.", "ZenArch asked twice and checked each answer. Nothing was started. Try again, or choose a recipe.", "سأل ZenArch مرتين وفحص كل جواب. لم يبدأ شيء. حاول مرة أخرى أو اختر وصفة."],
  ["ZEN-PLAN-02", "weak", "none", "A step of a plan failed its check twice.", "فشلت خطوة من خطة في فحصها مرتين.", "The plan stopped at that step and waits for you: try another agent, change the step, or stop the plan.", "توقفت الخطة عند هذه الخطوة وتنتظرك: جرّب وكيلاً آخر أو غيّر الخطوة أو أوقف الخطة."],
  ["ZEN-PLAN-03", "weak", "open-settings", "A plan reached its budget and paused.", "بلغت خطة ميزانيتها وتوقفت مؤقتاً.", "Nothing more starts until you raise the budget in Settings and resume the plan, or stop it.", "لن يبدأ شيء آخر حتى ترفع الميزانية في الإعدادات وتستأنف الخطة أو توقفها."],
];
