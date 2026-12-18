// Kit case: the Telegram chat channel. The repository holds no recorded Bot API reply (the bot has never been tried
// on a real Telegram account, see README "Not tried live yet"), so no check has a fixture to run on.
import { CHECKS, noFixture } from "./common.ts";
import type { AdapterCase } from "./common.ts";

export const telegram: AdapterCase = {
  id: "telegram",
  run: async () => CHECKS.map((c) => noFixture(c, "no recorded Bot API reply in the repository; test/telegram-plugin.test.ts uses a fake server")),
};
