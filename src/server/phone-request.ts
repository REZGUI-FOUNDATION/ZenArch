// The paired phone behind a request on the phone listener (P6-003, P6-013). The listener sets it after the
// cookie check; the shared write checks (write.ts) and the answer routes read it. A request on the
// 127.0.0.1 listener never has one.
import type { IncomingMessage } from "node:http";

import type { Phone } from "../core/phones.ts";

export const phoneOf = new WeakMap<IncomingMessage, Phone>();
