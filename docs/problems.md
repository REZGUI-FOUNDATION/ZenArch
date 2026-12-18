# Problem codes

<!-- Made by scripts/problems-doc.mjs from src/core/problems-table.ts. Do not edit by hand: change the table and run `node scripts/problems-doc.mjs`. -->

Every fault of ZenArch has a code like `ZEN-CHAT-03`, one plain sentence, what ZenArch does about it, and one button. The same code is on the page, in the terminal, in the server log and here. Give the code (and the `ref` of a failed page, when there is one) to whoever helps you. A code is never reused.

- **Level.** `broken`: a part does not work. `weak`: it works less well, or one action failed. `info`: nothing is wrong now; it tells you what happened.
- **What ZenArch does.** What it did by itself, or what it needs from you.
- **Button.** The one action the page offers.

In a terminal, a command that fails ends with its code and what to type next. The assistant can read the open problems with the tool `zenarch_open_problems`. See also [self-repair.md](self-repair.md) and [PRIVACY.md](../PRIVACY.md) for what is kept (codes, counts and times only).

| Code | Level | What ZenArch says | What ZenArch does, or needs | Button |
| --- | --- | --- | --- | --- |
| `ZEN-CORE-01` | broken | Something failed inside ZenArch and nothing caught it. | ZenArch wrote it in its log and goes on. If it comes back, restart ZenArch. | Restart ZenArch |
| `ZEN-CORE-02` | weak | A page of ZenArch could not answer. | The cause is in the server log, under the reference shown. Try again. | Try again |
| `ZEN-CHAT-01` | weak | The gateway does not answer. | ZenArch asked and got nothing. Start the gateway, then try again. | Try again |
| `ZEN-CHAT-02` | broken | The gateway refused the key. | Nothing is sent again until you check the key in Settings. | Open Settings |
| `ZEN-CHAT-03` | weak | The gateway has no such model. | Choose another model in Settings. | Open Settings |
| `ZEN-CHAT-04` | weak | The gateway says its limit is reached. | Wait a little, or choose another model, then try again. | Try again |
| `ZEN-CHAT-05` | weak | The model took too long to answer. | ZenArch stopped waiting. Try again, or choose a faster model. | Try again |
| `ZEN-CHAT-06` | weak | The answer was cut off before its end. | ZenArch kept what arrived. Try again for the whole answer. | Try again |
| `ZEN-CHAT-07` | weak | The model sent an empty answer. | Nothing was added to the chat. Try again. | Try again |
| `ZEN-CHAT-08` | info | The answer was stopped. | You asked for it, so nothing is wrong. | none |
| `ZEN-CHAT-09` | weak | The gateway answered with an error. | ZenArch kept no part of it. Try again, or look at the gateway. | Try again |
| `ZEN-CHAT-10` | weak | The answer of the gateway could not be read. | ZenArch dropped it. Try again, or check that the address is an OpenAI-compatible gateway. | Try again |
| `ZEN-CHAT-11` | weak | The chat session could not be started. | Nothing was started. Try again. | Try again |
| `ZEN-CLAUDE-01` | broken | Claude Code is not installed on this PC. | ZenArch runs your own Claude Code to chat with Claude. Install it, then try again. | Help to connect |
| `ZEN-CLAUDE-02` | broken | Claude Code is not signed in. | ZenArch never signs in for you. Sign in once in Claude Code with your own account, then try again. | Help to connect |
| `ZEN-CLAUDE-03` | weak | Your Claude plan is used up for now. | Claude says when it resets. Wait until then, or use a local model meanwhile. | none |
| `ZEN-CLAUDE-04` | weak | Claude could not answer this time. | ZenArch kept your message. Try again; the details show Claude's own words. | Try again |
| `ZEN-CLAUDE-05` | weak | Claude stopped answering, so ZenArch ended the reply. | ZenArch ended it after 5 minutes with no output, or after an hour. What it wrote so far is in the chat, marked as cut off, with Continue. | Try again |
| `ZEN-UI-01` | weak | A part of this page stopped working. | The rest of the page goes on. Reload that part, or reload the page. | Try again |
| `ZEN-CONN-01` | broken | ZenArch could not connect to Claude Code. | Nothing was changed in its settings. Try Connect again. | Connect |
| `ZEN-CONN-02` | weak | The connection could not be undone. | The settings are as they were. Try again, or remove the entries by hand. | Connect |
| `ZEN-CONN-03` | weak | A tool was found but did not accept the connection. | ZenArch tells you what it needs from the tool. Check it, then connect again. | Connect |
| `ZEN-CONN-04` | weak | ZenArch could not find the tools on this PC. | The search stopped. Add the address or the folder by hand. | Help to connect |
| `ZEN-CONN-05` | weak | A gateway could not be started. | ZenArch changed nothing. Start the gateway yourself, then search again. | Try again |
| `ZEN-CONN-06` | weak | The key could not be taken from the gateway. | ZenArch read nothing it could not check. Open the gateway, copy the key, and paste it. | Help to connect |
| `ZEN-SENS-01` | broken | ZenArch's entries are gone from the settings of Claude Code. | ZenArch can put them back after a copy, and asks you first. | Repair |
| `ZEN-SENS-02` | weak | Some of ZenArch's entries are missing from the settings of Claude Code. | ZenArch can write the missing ones after a copy, and asks you first. | Repair |
| `ZEN-SENS-03` | broken | The entries in Claude Code point to a place where ZenArch is not any more. | ZenArch can write the right place after a copy, and asks you first. | Repair |
| `ZEN-SENS-04` | weak | The entries in Claude Code belong to another copy of ZenArch. | ZenArch changes nothing. You choose which copy keeps them. | Open the Health page |
| `ZEN-SENS-05` | weak | Claude Code works, but its sensors send nothing. | ZenArch tells you and changes nothing. Restart the session of Claude Code. | Open the Health page |
| `ZEN-SENS-06` | weak | The settings file of Claude Code cannot be read. | ZenArch changes nothing in it. Check that the file is valid. | Open the Health page |
| `ZEN-INDEX-01` | broken | The search index cannot be read. | ZenArch removes it and builds it again from the records. Nothing is lost. | Repair |
| `ZEN-INDEX-02` | broken | The search index could not be built again. | The records are safe. Free some disk space, then repair again. | Open the Health page |
| `ZEN-AUDIT-01` | broken | The last line of the audit log is damaged. | ZenArch starts a new part after it. No line is deleted. | Repair |
| `ZEN-AUDIT-02` | broken | The clock of this PC went back, so the audit log cannot go on. | ZenArch starts a new part and says why. No line is deleted. | Repair |
| `ZEN-AUDIT-03` | broken | The audit log cannot take a line, so nothing was done. | ZenArch does nothing that it cannot write down. Repair the audit log first. | Open the Health page |
| `ZEN-DOC-01` | broken | A settings file of ZenArch is damaged. | ZenArch keeps the damaged file and does not change it. A repair uses the last good copy. | Repair |
| `ZEN-DOC-02` | weak | A setting could not be saved. | The old value is kept. Try again. | Try again |
| `ZEN-DOC-03` | broken | A damaged settings file has no good copy. | ZenArch changes nothing. Restore the file from a backup. | Open the Health page |
| `ZEN-DISK-01` | weak | Little space is left on the disk. | ZenArch deletes nothing. Free some space soon. | Open the Health page |
| `ZEN-DISK-02` | broken | The disk is almost full, so ZenArch cannot save safely. | ZenArch makes no change that needs a copy. Free some space now. | Open the Health page |
| `ZEN-PLUG-01` | weak | A plugin stopped and does not stay up. | ZenArch can start it once more. The others go on. | Repair |
| `ZEN-PLUG-02` | weak | A plugin did not pass the check, so it was not started. | ZenArch keeps it off. The Health page says what the check found. | Open the Health page |
| `ZEN-PLUG-03` | weak | A plugin could not be started. | Nothing else is affected. Try again. | Try again |
| `ZEN-ADAPT-01` | weak | A connected tool answered before and does not now. | ZenArch asks it again, and asks less often while it is quiet. | Repair |
| `ZEN-ADAPT-02` | weak | A connected tool could not be started. | The others go on. Check the tool, then restart ZenArch. | Open the Health page |
| `ZEN-CHECK-01` | weak | A check of ZenArch failed, so the state of its part is not known. | ZenArch changes nothing for a part it cannot see. | Open the Health page |
| `ZEN-CHECK-02` | weak | A check of ZenArch took too long, so the state of its part is not known. | ZenArch changes nothing for a part it cannot see. | Open the Health page |
| `ZEN-SERVE-01` | info | The usual port is busy, so ZenArch uses another one. | Nothing to do. Open the address ZenArch printed. | none |
| `ZEN-SERVE-02` | broken | All the ports of ZenArch are busy. | ZenArch did not start. Free one of the ports 3700 to 3719, or choose one with --port. | none |
| `ZEN-SERVE-03` | broken | The server of ZenArch did not start. | The reason is in the server log. Restart ZenArch. | Restart ZenArch |
| `ZEN-SERVE-04` | broken | ZenArch cannot write in its data folder. | ZenArch did not start. Check that the folder exists and that you may write in it. | none |
| `ZEN-GUARD-01` | info | The server stopped by itself and was started again. | The guardian started it. The Health page shows the incident. | Open the Health page |
| `ZEN-GUARD-02` | info | The server froze and was started again. | The guardian started it. The Health page shows the incident. | Open the Health page |
| `ZEN-GUARD-03` | broken | The server does not stay up, so ZenArch shows a safe page. | The guardian stopped trying. The safe page shows the end of the log and a Retry button. | Restart ZenArch |
| `ZEN-SERVE-05` | broken | ZenArch could not stop the server that is running. | Nothing was restarted. Stop it by hand, then start ZenArch again. | none |
| `ZEN-SERVE-06` | weak | Other accounts on this PC can read the data folder of ZenArch. | ZenArch changes nothing. Remove them in the Security tab of the folder, or choose a private folder with ZENARCH_HOME. | none |
| `ZEN-SERVE-07` | broken | This PC lacks what ZenArch needs to start: Node.js 24 or newer, or the built screen. | Update Node.js or install ZenArch again, then run the check again. | none |
| `ZEN-UPD-01` | weak | ZenArch could not look for a new version. | The version you have goes on working. Try again later. | Try again |
| `ZEN-UPD-02` | weak | The update could not be installed. | The version you have is kept. The command to go back is in update.log. | Try again |
| `ZEN-UPD-03` | broken | ZenArch could not start again after the update. | The guardian shows a safe page. Restart, or go back with the command in update.log. | Restart ZenArch |
| `ZEN-PHONE-01` | weak | The door for the phone could not be opened. | The phone stays off. Check the address in Settings, Phone. | Open Settings |
| `ZEN-PHONE-02` | weak | The phone could not be paired. | The code is not used up. Try again with a new code. | Try again |
| `ZEN-PUSH-01` | weak | A notice could not be sent to the phone. | The notice stays in ZenArch. ZenArch tries again later. | Try again |
| `ZEN-PUSH-02` | weak | A phone does not receive notices any more. | ZenArch dropped its address. Turn notices on again on the phone. | Open Settings |
| `ZEN-TG-01` | broken | Telegram refused the bot token. | ZenArch stopped listening. Enter the token again in Settings. | Open Settings |
| `ZEN-TG-02` | weak | Telegram cannot be reached. | ZenArch tries again by itself. | Try again |
| `ZEN-TG-03` | weak | A message could not be sent to Telegram. | The message was not sent. Try again. | Try again |
| `ZEN-CAP-01` | weak | A capture could not be saved. | Nothing was stored. Try again. | Try again |
| `ZEN-CAP-02` | weak | The file was refused: it is too big or of a kind ZenArch does not take. | Nothing was stored. Choose a smaller file or another kind. | none |
| `ZEN-CAP-03` | weak | A capture could not be sorted. | It stays in the inbox. Try again. | Try again |
| `ZEN-TASK-01` | weak | A task could not be saved. | The task is as it was. Try again. | Try again |
| `ZEN-TASK-02` | weak | A recurring task could not be created at its time. | ZenArch tries again at the next minute. | Open the Health page |
| `ZEN-RECIPE-01` | weak | A recipe could not be run. | Nothing that it started is left half done. Try again. | Try again |
| `ZEN-RECIPE-02` | weak | A recipe file cannot be read. | ZenArch skips it. Check the file. | none |
| `ZEN-BACKUP-01` | weak | The backup could not be made. | No partial file is left. Check the disk space and try again. | Try again |
| `ZEN-BACKUP-02` | broken | The backup could not be restored. | Your data was not changed. Check the file and the folder. | none |
| `ZEN-BACKUP-03` | broken | The backup file is damaged or not safe to open. | ZenArch refused it and changed nothing. Use another backup. | none |
| `ZEN-REPAIR-01` | info | A part was repaired by ZenArch by itself. | Nothing to do. The Health page shows what was done. | none |
| `ZEN-REPAIR-02` | weak | A repair waits for your yes. | ZenArch changes nothing until you answer. | Open the Health page |
| `ZEN-REPAIR-03` | weak | ZenArch set a part aside after its repairs did not work. | It stops trying that part. Retry it on the Health page. | Open the Health page |
| `ZEN-REPAIR-05` | weak | The repair could not be run through the server. | Nothing was repaired, so that no second engine runs beside the server. Restart ZenArch, then try again. | Restart ZenArch |
| `ZEN-REPAIR-04` | broken | A repair failed and could not put everything back. | ZenArch stopped. Look at the incident on the Health page. | Open the Health page |
| `ZEN-MODEL-01` | weak | No model can answer yet. | ZenArch needs one to chat and to write plans. Connect a model, or open a Claude chat and accept its warning in the terminal. | Connect |
| `ZEN-PLAN-01` | weak | The model gave no usable plan. | ZenArch asked twice and checked each answer. Nothing was started. Try again, or choose a recipe. | Try again |
| `ZEN-PLAN-02` | weak | A step of a plan failed its check twice. | The plan stopped at that step and waits for you: try another agent, change the step, or stop the plan. | none |
| `ZEN-PLAN-03` | weak | A plan reached its budget and paused. | Nothing more starts until you raise the budget in Settings and resume the plan, or stop it. | Open Settings |
