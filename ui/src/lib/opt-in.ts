// What stays hidden until used (P5-076). The agents repo and gateway parts are opt-in: a user who named no repo and runs
// no gateway sees one small line each on the Agents page, never empty boxes. Pure but for the one flag.
import type { RepoView } from "./agents-repo.ts";
import type { Tile } from "./connect-screen.ts";

/** The "connect your agents repo" line: only once the server answered that no repo is named (a phone gets no answer). */
export const showRepoLine = (repos: readonly RepoView[] | undefined): boolean => repos !== undefined && repos.length === 0;

/** The gateway panel collapses to one line when nothing was found and nothing is saved. */
export const gatewayCollapsed = (tiles: readonly Tile[]): boolean => tiles.every((t) => t.dot === "off" && !t.saved);

let wanted = false;
/** The line in the Agents page opens the Settings tab that holds the Agents repos card. */
export const wantAgentsTab = (): void => void (wanted = true);
export const peekAgentsTab = (): boolean => wanted;
