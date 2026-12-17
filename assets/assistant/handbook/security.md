# Security and audit (الأمن والتدقيق)

The tab **Security & audit** (الأمن والتدقيق), in the Operations room and Headquarters views.
Also asked: what did zenarch do, the log, who changed what, سجل التدقيق، ايش صار.

## This server
Facts of the code, not settings: it listens on 127.0.0.1 only; a change is accepted only on the cockpit's write routes and needs the token and a same-origin request; access needs the start URL's token (kept as an HttpOnly cookie); a strict content security policy; no telemetry.

## Audit log
Every change the person makes, and every action ZenArch takes, is written to a log whose lines are chained by a hash. The page says **Chain intact** (السلسلة سليمة) with the number of entries, or where it is broken. A table shows number, time, who, action and target. In a terminal, `zenarch audit verify` checks the chain. A damaged last line is repaired by starting a new part (codes ZEN-AUDIT-01 to 03).
