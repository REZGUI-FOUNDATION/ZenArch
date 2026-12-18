# Problem codes (رموز الأخطاء)
<!-- Made by scripts/handbook.mjs from src/core/problems-table.ts. Do not edit by hand: change the code and run `node scripts/handbook.mjs`. -->

Every fault has a code like ZEN-CHAT-02, one plain sentence, what ZenArch does and one button. Give the code to whoever helps. The open ones are read with the tool zenarch_open_problems.

## ZEN-CORE-01: Something failed inside ZenArch and nothing caught it.
Level: broken. Arabic: حدث خطأ داخل ZenArch ولم يلتقطه أحد.
What ZenArch does: ZenArch wrote it in its log and goes on. If it comes back, restart ZenArch.
بالعربية: سجّله ZenArch وتابع العمل. إن عاد الخطأ فأعد تشغيل ZenArch.
Button: Restart ZenArch.

## ZEN-CORE-02: A page of ZenArch could not answer.
Level: weak. Arabic: لم تستطع إحدى صفحات ZenArch أن تردّ.
What ZenArch does: The cause is in the server log, under the reference shown. Try again.
بالعربية: السبب في سجل الخادم تحت المرجع الظاهر. حاول مرة أخرى.
Button: Try again.

## ZEN-CHAT-01: The gateway does not answer.
Level: weak. Arabic: البوابة لا تردّ.
What ZenArch does: ZenArch asked and got nothing. Start the gateway, then try again.
بالعربية: سأل ZenArch ولم يصله ردّ. شغّل البوابة ثم حاول مرة أخرى.
Button: Try again.

## ZEN-CHAT-02: The gateway refused the key.
Level: broken. Arabic: رفضت البوابة المفتاح.
What ZenArch does: Nothing is sent again until you check the key in Settings.
بالعربية: لن يُرسل شيء حتى تراجع المفتاح في الإعدادات.
Button: Open Settings.

## ZEN-CHAT-03: The gateway has no such model.
Level: weak. Arabic: لا يوجد هذا النموذج في البوابة.
What ZenArch does: Choose another model in Settings.
بالعربية: اختر نموذجاً آخر في الإعدادات.
Button: Open Settings.

## ZEN-CHAT-04: The gateway says its limit is reached.
Level: weak. Arabic: تقول البوابة إنك بلغت حدّها.
What ZenArch does: Wait a little, or choose another model, then try again.
بالعربية: انتظر قليلاً أو اختر نموذجاً آخر ثم حاول مرة أخرى.
Button: Try again.

## ZEN-CHAT-05: The model took too long to answer.
Level: weak. Arabic: تأخّر النموذج كثيراً في الردّ.
What ZenArch does: ZenArch stopped waiting. Try again, or choose a faster model.
بالعربية: توقف ZenArch عن الانتظار. حاول مرة أخرى أو اختر نموذجاً أسرع.
Button: Try again.

## ZEN-CHAT-06: The answer was cut off before its end.
Level: weak. Arabic: انقطع الردّ قبل أن ينتهي.
What ZenArch does: ZenArch kept what arrived. Try again for the whole answer.
بالعربية: احتفظ ZenArch بما وصل. حاول مرة أخرى لتحصل على الردّ كاملاً.
Button: Try again.

## ZEN-CHAT-07: The model sent an empty answer.
Level: weak. Arabic: أرسل النموذج ردّاً فارغاً.
What ZenArch does: Nothing was added to the chat. Try again.
بالعربية: لم يُضف شيء إلى المحادثة. حاول مرة أخرى.
Button: Try again.

## ZEN-CHAT-08: The answer was stopped.
Level: info. Arabic: أُوقف الردّ.
What ZenArch does: You asked for it, so nothing is wrong.
بالعربية: أنت طلبت ذلك، فلا يوجد خلل.
Button: none.

## ZEN-CHAT-09: The gateway answered with an error.
Level: weak. Arabic: ردّت البوابة بخطأ.
What ZenArch does: ZenArch kept no part of it. Try again, or look at the gateway.
بالعربية: لم يحتفظ ZenArch بأي جزء منه. حاول مرة أخرى أو افحص البوابة.
Button: Try again.

## ZEN-CHAT-10: The answer of the gateway could not be read.
Level: weak. Arabic: تعذّرت قراءة ردّ البوابة.
What ZenArch does: ZenArch dropped it. Try again, or check that the address is an OpenAI-compatible gateway.
بالعربية: تجاهله ZenArch. حاول مرة أخرى أو تأكد أن العنوان بوابة متوافقة مع OpenAI.
Button: Try again.

## ZEN-CHAT-11: The chat session could not be started.
Level: weak. Arabic: تعذّر بدء جلسة المحادثة.
What ZenArch does: Nothing was started. Try again.
بالعربية: لم يبدأ شيء. حاول مرة أخرى.
Button: Try again.

## ZEN-CLAUDE-01: Claude Code is not installed on this PC.
Level: broken. Arabic: Claude Code غير مثبّت على هذا الجهاز.
What ZenArch does: ZenArch runs your own Claude Code to chat with Claude. Install it, then try again.
بالعربية: يشغّل ZenArch نسختك من Claude Code للمحادثة مع Claude. ثبّته ثم حاول مرة أخرى.
Button: Help to connect.

## ZEN-CLAUDE-02: Claude Code is not signed in.
Level: broken. Arabic: Claude Code غير مسجَّل الدخول.
What ZenArch does: ZenArch never signs in for you. Sign in once in Claude Code with your own account, then try again.
بالعربية: لا يسجّل ZenArch الدخول نيابةً عنك. سجّل الدخول مرة واحدة في Claude Code بحسابك ثم حاول مرة أخرى.
Button: Help to connect.

## ZEN-CLAUDE-03: Your Claude plan is used up for now.
Level: weak. Arabic: نفد رصيد اشتراكك في Claude مؤقتًا.
What ZenArch does: Claude says when it resets. Wait until then, or use a local model meanwhile.
بالعربية: يقول Claude متى يُعاد الحدّ. انتظر حتى ذلك الوقت أو استعمل نموذجًا محليًا في الأثناء.
Button: none.

## ZEN-CLAUDE-04: Claude could not answer this time.
Level: weak. Arabic: لم يستطع Claude أن يردّ هذه المرة.
What ZenArch does: ZenArch kept your message. Try again; the details show Claude's own words.
بالعربية: احتفظ ZenArch برسالتك. حاول مرة أخرى؛ وفي التفاصيل كلمات Claude نفسه.
Button: Try again.

## ZEN-CLAUDE-05: Claude stopped answering, so ZenArch ended the reply.
Level: weak. Arabic: توقف Claude عن الكتابة، فأنهى ZenArch الردّ.
What ZenArch does: ZenArch ended it after 5 minutes with no output, or after an hour. What it wrote so far is in the chat, marked as cut off, with Continue.
بالعربية: أنهاه ZenArch بعد 5 دقائق دون أي كتابة، أو بعد ساعة. ما كتبه حتى الآن موجود في المحادثة بعلامة «انقطع» مع زر «أكمل».
Button: Try again.

## ZEN-UI-01: A part of this page stopped working.
Level: weak. Arabic: توقف جزء من هذه الصفحة عن العمل.
What ZenArch does: The rest of the page goes on. Reload that part, or reload the page.
بالعربية: تتابع بقية الصفحة عملها. أعد تحميل هذا الجزء أو الصفحة كلها.
Button: Try again.

## ZEN-CONN-01: ZenArch could not connect to Claude Code.
Level: broken. Arabic: تعذّر على ZenArch أن يتصل بـ Claude Code.
What ZenArch does: Nothing was changed in its settings. Try Connect again.
بالعربية: لم يتغيّر شيء في إعداداته. اضغط «اتصال» مرة أخرى.
Button: Connect.

## ZEN-CONN-02: The connection could not be undone.
Level: weak. Arabic: تعذّر التراجع عن الاتصال.
What ZenArch does: The settings are as they were. Try again, or remove the entries by hand.
بالعربية: الإعدادات كما كانت. حاول مرة أخرى أو احذف الإدخالات بيدك.
Button: Connect.

## ZEN-CONN-03: A tool was found but did not accept the connection.
Level: weak. Arabic: وُجدت أداة لكنها لم تقبل الاتصال.
What ZenArch does: ZenArch tells you what it needs from the tool. Check it, then connect again.
بالعربية: يقول لك ZenArch ما يحتاجه من الأداة. افحصها ثم اتصل مرة أخرى.
Button: Connect.

## ZEN-CONN-04: ZenArch could not find the tools on this PC.
Level: weak. Arabic: تعذّر على ZenArch أن يجد الأدوات في هذا الجهاز.
What ZenArch does: The search stopped. Add the address or the folder by hand.
بالعربية: توقف البحث. أضف العنوان أو المجلد بيدك.
Button: Help to connect.

## ZEN-CONN-05: A gateway could not be started.
Level: weak. Arabic: تعذّر تشغيل تطبيق البوابة.
What ZenArch does: ZenArch changed nothing. Start the gateway yourself, then search again.
بالعربية: لم يغيّر ZenArch شيئاً. افتح التطبيق بنفسك ثم ابحث مرة أخرى.
Button: Try again.

## ZEN-CONN-06: The key could not be taken from the gateway.
Level: weak. Arabic: تعذّر أخذ المفتاح من تطبيق البوابة.
What ZenArch does: ZenArch read nothing it could not check. Open the gateway, copy the key, and paste it.
بالعربية: لم يقرأ ZenArch ما لا يستطيع التحقق منه. افتح التطبيق وانسخ المفتاح والصقه.
Button: Help to connect.

## ZEN-SENS-01: ZenArch's entries are gone from the settings of Claude Code.
Level: broken. Arabic: اختفت إدخالات ZenArch من إعدادات Claude Code.
What ZenArch does: ZenArch can put them back after a copy, and asks you first.
بالعربية: يستطيع ZenArch إعادتها بعد أخذ نسخة، ويسألك أولاً.
Button: Repair.

## ZEN-SENS-02: Some of ZenArch's entries are missing from the settings of Claude Code.
Level: weak. Arabic: بعض إدخالات ZenArch ناقصة في إعدادات Claude Code.
What ZenArch does: ZenArch can write the missing ones after a copy, and asks you first.
بالعربية: يستطيع ZenArch كتابة الناقص بعد أخذ نسخة، ويسألك أولاً.
Button: Repair.

## ZEN-SENS-03: The entries in Claude Code point to a place where ZenArch is not any more.
Level: broken. Arabic: إدخالات Claude Code تشير إلى مكان لم يعد فيه ZenArch.
What ZenArch does: ZenArch can write the right place after a copy, and asks you first.
بالعربية: يستطيع ZenArch كتابة المكان الصحيح بعد أخذ نسخة، ويسألك أولاً.
Button: Repair.

## ZEN-SENS-04: The entries in Claude Code belong to another copy of ZenArch.
Level: weak. Arabic: إدخالات Claude Code تخص نسخة أخرى من ZenArch.
What ZenArch does: ZenArch changes nothing. You choose which copy keeps them.
بالعربية: لا يغيّر ZenArch شيئاً. أنت تختار أي نسخة تحتفظ بها.
Button: Open the Health page.

## ZEN-SENS-05: Claude Code works, but its sensors send nothing.
Level: weak. Arabic: Claude Code يعمل لكن حساساته لا ترسل شيئاً.
What ZenArch does: ZenArch tells you and changes nothing. Restart the session of Claude Code.
بالعربية: يخبرك ZenArch ولا يغيّر شيئاً. أعد تشغيل جلسة Claude Code.
Button: Open the Health page.

## ZEN-SENS-06: The settings file of Claude Code cannot be read.
Level: weak. Arabic: تعذّرت قراءة ملف إعدادات Claude Code.
What ZenArch does: ZenArch changes nothing in it. Check that the file is valid.
بالعربية: لا يغيّر ZenArch فيه شيئاً. تأكد أن الملف سليم.
Button: Open the Health page.

## ZEN-INDEX-01: The search index cannot be read.
Level: broken. Arabic: تعذّرت قراءة فهرس البحث.
What ZenArch does: ZenArch removes it and builds it again from the records. Nothing is lost.
بالعربية: يحذفه ZenArch ويبنيه من جديد من السجلات. لا يضيع شيء.
Button: Repair.

## ZEN-INDEX-02: The search index could not be built again.
Level: broken. Arabic: تعذّر بناء فهرس البحث من جديد.
What ZenArch does: The records are safe. Free some disk space, then repair again.
بالعربية: السجلات سليمة. حرّر بعض المساحة ثم أصلح مرة أخرى.
Button: Open the Health page.

## ZEN-AUDIT-01: The last line of the audit log is damaged.
Level: broken. Arabic: السطر الأخير من سجل التدقيق تالف.
What ZenArch does: ZenArch starts a new part after it. No line is deleted.
بالعربية: يبدأ ZenArch جزءاً جديداً بعده. لا يُحذف أي سطر.
Button: Repair.

## ZEN-AUDIT-02: The clock of this PC went back, so the audit log cannot go on.
Level: broken. Arabic: رجعت ساعة هذا الجهاز إلى الوراء، فلا يستطيع سجل التدقيق أن يتابع.
What ZenArch does: ZenArch starts a new part and says why. No line is deleted.
بالعربية: يبدأ ZenArch جزءاً جديداً ويذكر السبب. لا يُحذف أي سطر.
Button: Repair.

## ZEN-AUDIT-03: The audit log cannot take a line, so nothing was done.
Level: broken. Arabic: لا يستطيع سجل التدقيق أن يقبل سطراً، فلم يُنفَّذ شيء.
What ZenArch does: ZenArch does nothing that it cannot write down. Repair the audit log first.
بالعربية: لا ينفّذ ZenArch ما لا يستطيع تسجيله. أصلح سجل التدقيق أولاً.
Button: Open the Health page.

## ZEN-DOC-01: A settings file of ZenArch is damaged.
Level: broken. Arabic: ملف إعدادات من ZenArch تالف.
What ZenArch does: ZenArch keeps the damaged file and does not change it. A repair uses the last good copy.
بالعربية: يحتفظ ZenArch بالملف التالف ولا يغيّره. يستعمل الإصلاح آخر نسخة سليمة.
Button: Repair.

## ZEN-DOC-02: A setting could not be saved.
Level: weak. Arabic: تعذّر حفظ إعداد.
What ZenArch does: The old value is kept. Try again.
بالعربية: بقيت القيمة القديمة. حاول مرة أخرى.
Button: Try again.

## ZEN-DOC-03: A damaged settings file has no good copy.
Level: broken. Arabic: ملف الإعدادات التالف ليست له نسخة سليمة.
What ZenArch does: ZenArch changes nothing. Restore the file from a backup.
بالعربية: لا يغيّر ZenArch شيئاً. استرجع الملف من نسخة احتياطية.
Button: Open the Health page.

## ZEN-DISK-01: Little space is left on the disk.
Level: weak. Arabic: بقيت مساحة قليلة على القرص.
What ZenArch does: ZenArch deletes nothing. Free some space soon.
بالعربية: لا يحذف ZenArch شيئاً. حرّر بعض المساحة قريباً.
Button: Open the Health page.

## ZEN-DISK-02: The disk is almost full, so ZenArch cannot save safely.
Level: broken. Arabic: القرص شبه ممتلئ، فلا يستطيع ZenArch أن يحفظ بأمان.
What ZenArch does: ZenArch makes no change that needs a copy. Free some space now.
بالعربية: لا يجري ZenArch تغييراً يحتاج إلى نسخة. حرّر مساحة الآن.
Button: Open the Health page.

## ZEN-PLUG-01: A plugin stopped and does not stay up.
Level: weak. Arabic: توقفت إضافة ولا تبقى تعمل.
What ZenArch does: ZenArch can start it once more. The others go on.
بالعربية: يستطيع ZenArch أن يشغّلها مرة أخرى. وتتابع الأخريات.
Button: Repair.

## ZEN-PLUG-02: A plugin did not pass the check, so it was not started.
Level: weak. Arabic: لم تنجح إضافة في الفحص فلم تُشغَّل.
What ZenArch does: ZenArch keeps it off. The Health page says what the check found.
بالعربية: يبقيها ZenArch مطفأة. تقول صفحة الصحة ما وجده الفحص.
Button: Open the Health page.

## ZEN-PLUG-03: A plugin could not be started.
Level: weak. Arabic: تعذّر تشغيل إضافة.
What ZenArch does: Nothing else is affected. Try again.
بالعربية: لا يتأثر شيء آخر. حاول مرة أخرى.
Button: Try again.

## ZEN-ADAPT-01: A connected tool answered before and does not now.
Level: weak. Arabic: أداة متصلة كانت تردّ ولا تردّ الآن.
What ZenArch does: ZenArch asks it again, and asks less often while it is quiet.
بالعربية: يسألها ZenArch مرة أخرى، ويقلّل مرات السؤال ما دامت صامتة.
Button: Repair.

## ZEN-ADAPT-02: A connected tool could not be started.
Level: weak. Arabic: تعذّر تشغيل أداة متصلة.
What ZenArch does: The others go on. Check the tool, then restart ZenArch.
بالعربية: تتابع الأخريات. افحص الأداة ثم أعد تشغيل ZenArch.
Button: Open the Health page.

## ZEN-CHECK-01: A check of ZenArch failed, so the state of its part is not known.
Level: weak. Arabic: فشل فحص في ZenArch، فحالة الجزء غير معروفة.
What ZenArch does: ZenArch changes nothing for a part it cannot see.
بالعربية: لا يغيّر ZenArch شيئاً في جزء لا يستطيع رؤيته.
Button: Open the Health page.

## ZEN-CHECK-02: A check of ZenArch took too long, so the state of its part is not known.
Level: weak. Arabic: استغرق فحص في ZenArch وقتاً طويلاً، فحالة الجزء غير معروفة.
What ZenArch does: ZenArch changes nothing for a part it cannot see.
بالعربية: لا يغيّر ZenArch شيئاً في جزء لا يستطيع رؤيته.
Button: Open the Health page.

## ZEN-SERVE-01: The usual port is busy, so ZenArch uses another one.
Level: info. Arabic: المنفذ المعتاد مشغول، فيستعمل ZenArch منفذاً آخر.
What ZenArch does: Nothing to do. Open the address ZenArch printed.
بالعربية: لا شيء مطلوب. افتح العنوان الذي كتبه ZenArch.
Button: none.

## ZEN-SERVE-02: All the ports of ZenArch are busy.
Level: broken. Arabic: كل منافذ ZenArch مشغولة.
What ZenArch does: ZenArch did not start. Free one of the ports 3700 to 3719, or choose one with --port.
بالعربية: لم يبدأ ZenArch. حرّر أحد المنافذ من 3700 إلى 3719 أو اختر منفذاً بـ --port.
Button: none.

## ZEN-SERVE-03: The server of ZenArch did not start.
Level: broken. Arabic: لم يبدأ خادم ZenArch.
What ZenArch does: The reason is in the server log. Restart ZenArch.
بالعربية: السبب في سجل الخادم. أعد تشغيل ZenArch.
Button: Restart ZenArch.

## ZEN-SERVE-04: ZenArch cannot write in its data folder.
Level: broken. Arabic: لا يستطيع ZenArch أن يكتب في مجلد بياناته.
What ZenArch does: ZenArch did not start. Check that the folder exists and that you may write in it.
بالعربية: لم يبدأ ZenArch. تأكد أن المجلد موجود وأن لك حق الكتابة فيه.
Button: none.

## ZEN-GUARD-01: The server stopped by itself and was started again.
Level: info. Arabic: توقف الخادم من تلقاء نفسه وأُعيد تشغيله.
What ZenArch does: The guardian started it. The Health page shows the incident.
بالعربية: شغّله الحارس من جديد. تعرض صفحة الصحة الحادثة.
Button: Open the Health page.

## ZEN-GUARD-02: The server froze and was started again.
Level: info. Arabic: تجمّد الخادم وأُعيد تشغيله.
What ZenArch does: The guardian started it. The Health page shows the incident.
بالعربية: شغّله الحارس من جديد. تعرض صفحة الصحة الحادثة.
Button: Open the Health page.

## ZEN-GUARD-03: The server does not stay up, so ZenArch shows a safe page.
Level: broken. Arabic: الخادم لا يبقى يعمل، فيعرض ZenArch صفحة آمنة.
What ZenArch does: The guardian stopped trying. The safe page shows the end of the log and a Retry button.
بالعربية: كفّ الحارس عن المحاولة. تعرض الصفحة الآمنة آخر السجل وزر إعادة المحاولة.
Button: Restart ZenArch.

## ZEN-SERVE-05: ZenArch could not stop the server that is running.
Level: broken. Arabic: تعذّر على ZenArch إيقاف الخادم الذي يعمل.
What ZenArch does: Nothing was restarted. Stop it by hand, then start ZenArch again.
بالعربية: لم يُعد تشغيل شيء. أوقفه بيدك ثم شغّل ZenArch من جديد.
Button: none.

## ZEN-SERVE-06: Other accounts on this PC can read the data folder of ZenArch.
Level: weak. Arabic: حسابات أخرى في هذا الجهاز تستطيع قراءة مجلد بيانات ZenArch.
What ZenArch does: ZenArch changes nothing. Remove them in the Security tab of the folder, or choose a private folder with ZENARCH_HOME.
بالعربية: لا يغيّر ZenArch شيئاً. أزلها من تبويب الأمان في المجلد أو اختر مجلداً خاصاً بالمتغير ZENARCH_HOME.
Button: none.

## ZEN-SERVE-07: This PC lacks what ZenArch needs to start: Node.js 24 or newer, or the built screen.
Level: broken. Arabic: ينقص هذا الجهاز ما يحتاجه ZenArch ليبدأ: Node.js 24 أو أحدث، أو الشاشة المبنية.
What ZenArch does: Update Node.js or install ZenArch again, then run the check again.
بالعربية: حدّث Node.js أو ثبّت ZenArch من جديد ثم أعد الفحص.
Button: none.

## ZEN-UPD-01: ZenArch could not look for a new version.
Level: weak. Arabic: تعذّر على ZenArch أن يبحث عن نسخة جديدة.
What ZenArch does: The version you have goes on working. Try again later.
بالعربية: تتابع النسخة التي عندك عملها. حاول لاحقاً.
Button: Try again.

## ZEN-UPD-02: The update could not be installed.
Level: weak. Arabic: تعذّر تثبيت التحديث.
What ZenArch does: The version you have is kept. The command to go back is in update.log.
بالعربية: بقيت النسخة التي عندك. أمر الرجوع موجود في update.log.
Button: Try again.

## ZEN-UPD-03: ZenArch could not start again after the update.
Level: broken. Arabic: تعذّر أن يبدأ ZenArch بعد التحديث.
What ZenArch does: The guardian shows a safe page. Restart, or go back with the command in update.log.
بالعربية: يعرض الحارس صفحة آمنة. أعد التشغيل أو ارجع بالأمر الموجود في update.log.
Button: Restart ZenArch.

## ZEN-PHONE-01: The door for the phone could not be opened.
Level: weak. Arabic: تعذّر فتح الباب للهاتف.
What ZenArch does: The phone stays off. Check the address in Settings, Phone.
بالعربية: يبقى الهاتف مطفأً. راجع العنوان في الإعدادات، الهاتف.
Button: Open Settings.

## ZEN-PHONE-02: The phone could not be paired.
Level: weak. Arabic: تعذّر إقران الهاتف.
What ZenArch does: The code is not used up. Try again with a new code.
بالعربية: لم يُستهلك الرمز. حاول مرة أخرى برمز جديد.
Button: Try again.

## ZEN-PUSH-01: A notice could not be sent to the phone.
Level: weak. Arabic: تعذّر إرسال إشعار إلى الهاتف.
What ZenArch does: The notice stays in ZenArch. ZenArch tries again later.
بالعربية: يبقى الإشعار في ZenArch. يحاول مرة أخرى لاحقاً.
Button: Try again.

## ZEN-PUSH-02: A phone does not receive notices any more.
Level: weak. Arabic: لم يعد هاتف يستقبل الإشعارات.
What ZenArch does: ZenArch dropped its address. Turn notices on again on the phone.
بالعربية: حذف ZenArch عنوانه. شغّل الإشعارات من جديد على الهاتف.
Button: Open Settings.

## ZEN-TG-01: Telegram refused the bot token.
Level: broken. Arabic: رفض Telegram رمز البوت.
What ZenArch does: ZenArch stopped listening. Enter the token again in Settings.
بالعربية: توقف ZenArch عن الاستماع. أدخل الرمز مرة أخرى في الإعدادات.
Button: Open Settings.

## ZEN-TG-02: Telegram cannot be reached.
Level: weak. Arabic: لا يمكن الوصول إلى Telegram.
What ZenArch does: ZenArch tries again by itself.
بالعربية: يحاول ZenArch مرة أخرى من تلقاء نفسه.
Button: Try again.

## ZEN-TG-03: A message could not be sent to Telegram.
Level: weak. Arabic: تعذّر إرسال رسالة إلى Telegram.
What ZenArch does: The message was not sent. Try again.
بالعربية: لم تُرسل الرسالة. حاول مرة أخرى.
Button: Try again.

## ZEN-CAP-01: A capture could not be saved.
Level: weak. Arabic: تعذّر حفظ اللقطة.
What ZenArch does: Nothing was stored. Try again.
بالعربية: لم يُخزَّن شيء. حاول مرة أخرى.
Button: Try again.

## ZEN-CAP-02: The file was refused: it is too big or of a kind ZenArch does not take.
Level: weak. Arabic: رُفض الملف: إما أنه كبير جداً أو من نوع لا يقبله ZenArch.
What ZenArch does: Nothing was stored. Choose a smaller file or another kind.
بالعربية: لم يُخزَّن شيء. اختر ملفاً أصغر أو من نوع آخر.
Button: none.

## ZEN-CAP-03: A capture could not be sorted.
Level: weak. Arabic: تعذّر ترتيب اللقطة.
What ZenArch does: It stays in the inbox. Try again.
بالعربية: تبقى في الوارد. حاول مرة أخرى.
Button: Try again.

## ZEN-TASK-01: A task could not be saved.
Level: weak. Arabic: تعذّر حفظ المهمة.
What ZenArch does: The task is as it was. Try again.
بالعربية: المهمة كما كانت. حاول مرة أخرى.
Button: Try again.

## ZEN-TASK-02: A recurring task could not be created at its time.
Level: weak. Arabic: تعذّر إنشاء مهمة متكررة في وقتها.
What ZenArch does: ZenArch tries again at the next minute.
بالعربية: يحاول ZenArch مرة أخرى في الدقيقة التالية.
Button: Open the Health page.

## ZEN-RECIPE-01: A recipe could not be run.
Level: weak. Arabic: تعذّر تشغيل وصفة.
What ZenArch does: Nothing that it started is left half done. Try again.
بالعربية: لا يبقى شيء مما بدأته ناقصاً. حاول مرة أخرى.
Button: Try again.

## ZEN-RECIPE-02: A recipe file cannot be read.
Level: weak. Arabic: تعذّرت قراءة ملف وصفة.
What ZenArch does: ZenArch skips it. Check the file.
بالعربية: يتجاوزه ZenArch. افحص الملف.
Button: none.

## ZEN-BACKUP-01: The backup could not be made.
Level: weak. Arabic: تعذّر عمل النسخة الاحتياطية.
What ZenArch does: No partial file is left. Check the disk space and try again.
بالعربية: لا يبقى ملف ناقص. افحص مساحة القرص وحاول مرة أخرى.
Button: Try again.

## ZEN-BACKUP-02: The backup could not be restored.
Level: broken. Arabic: تعذّر استرجاع النسخة الاحتياطية.
What ZenArch does: Your data was not changed. Check the file and the folder.
بالعربية: لم تتغيّر بياناتك. افحص الملف والمجلد.
Button: none.

## ZEN-BACKUP-03: The backup file is damaged or not safe to open.
Level: broken. Arabic: ملف النسخة الاحتياطية تالف أو غير آمن للفتح.
What ZenArch does: ZenArch refused it and changed nothing. Use another backup.
بالعربية: رفضه ZenArch ولم يغيّر شيئاً. استعمل نسخة أخرى.
Button: none.

## ZEN-REPAIR-01: A part was repaired by ZenArch by itself.
Level: info. Arabic: أصلح ZenArch جزءاً من تلقاء نفسه.
What ZenArch does: Nothing to do. The Health page shows what was done.
بالعربية: لا شيء مطلوب. تعرض صفحة الصحة ما جرى.
Button: none.

## ZEN-REPAIR-02: A repair waits for your yes.
Level: weak. Arabic: إصلاح ينتظر موافقتك.
What ZenArch does: ZenArch changes nothing until you answer.
بالعربية: لا يغيّر ZenArch شيئاً حتى تجيب.
Button: Open the Health page.

## ZEN-REPAIR-03: ZenArch set a part aside after its repairs did not work.
Level: weak. Arabic: وضع ZenArch جزءاً جانباً بعد أن فشلت إصلاحاته.
What ZenArch does: It stops trying that part. Retry it on the Health page.
بالعربية: كفّ عن محاولة هذا الجزء. أعد المحاولة من صفحة الصحة.
Button: Open the Health page.

## ZEN-REPAIR-05: The repair could not be run through the server.
Level: weak. Arabic: تعذّر تشغيل الإصلاح عبر الخادم.
What ZenArch does: Nothing was repaired, so that no second engine runs beside the server. Restart ZenArch, then try again.
بالعربية: لم يُصلَح شيء كي لا يعمل محرك ثانٍ بجانب الخادم. أعد تشغيل ZenArch ثم حاول مرة أخرى.
Button: Restart ZenArch.

## ZEN-REPAIR-04: A repair failed and could not put everything back.
Level: broken. Arabic: فشل إصلاح ولم يستطع إعادة كل شيء كما كان.
What ZenArch does: ZenArch stopped. Look at the incident on the Health page.
بالعربية: توقف ZenArch. انظر إلى الحادثة في صفحة الصحة.
Button: Open the Health page.

## ZEN-MODEL-01: No model can answer yet.
Level: weak. Arabic: لا يوجد نموذج يستطيع الردّ بعد.
What ZenArch does: ZenArch needs one to chat and to write plans. Connect a model, or open a Claude chat and accept its warning in the terminal.
بالعربية: يحتاج ZenArch نموذجًا للمحادثة وكتابة الخطط. وصّل نموذجًا، أو افتح محادثة Claude واقبل تحذيرها في الطرفية.
Button: Connect.

## ZEN-PLAN-01: The model gave no usable plan.
Level: weak. Arabic: لم يعطِ النموذج خطة صالحة.
What ZenArch does: ZenArch asked twice and checked each answer. Nothing was started. Try again, or choose a recipe.
بالعربية: سأل ZenArch مرتين وفحص كل جواب. لم يبدأ شيء. حاول مرة أخرى أو اختر وصفة.
Button: Try again.

## ZEN-PLAN-02: A step of a plan failed its check twice.
Level: weak. Arabic: فشلت خطوة من خطة في فحصها مرتين.
What ZenArch does: The plan stopped at that step and waits for you: try another agent, change the step, or stop the plan.
بالعربية: توقفت الخطة عند هذه الخطوة وتنتظرك: جرّب وكيلاً آخر أو غيّر الخطوة أو أوقف الخطة.
Button: none.

## ZEN-PLAN-03: A plan reached its budget and paused.
Level: weak. Arabic: بلغت خطة ميزانيتها وتوقفت مؤقتاً.
What ZenArch does: Nothing more starts until you raise the budget in Settings and resume the plan, or stop it.
بالعربية: لن يبدأ شيء آخر حتى ترفع الميزانية في الإعدادات وتستأنف الخطة أو توقفها.
Button: Open Settings.
