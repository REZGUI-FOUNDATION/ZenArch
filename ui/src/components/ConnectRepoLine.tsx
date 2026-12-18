// One small line in the Agents page while no agents repo is named (P5-076): the boxes of a repo appear after it is added.
import { useAgentsRepo } from "../hooks/useAgentsRepo.ts";
import type { T } from "../lib/i18n.ts";
import { showRepoLine, wantAgentsTab } from "../lib/opt-in.ts";

export function ConnectRepoLine({ t }: { t: T }) {
  const { repos } = useAgentsRepo();
  if (!showRepoLine(repos)) return null;
  return (
    <p className="mt-8 text-sm text-stone">
      <a href="#settings" onClick={wantAgentsTab} className="underline underline-offset-2 hover:text-torii max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">{t("agentsRepos.connect")}</a>
    </p>
  );
}
