// The "Report a problem" link: a prefilled GitHub issue form with ONLY the ZenArch version, the OS and the
// Node version (ids `version` and `env` of .github/ISSUE_TEMPLATE/bug_report.yml). No session data, no paths.
// Nothing is sent: the person sees GitHub's form and decides. Pure.
export interface About { version: string; os: string; node: string }

const NEW_ISSUE = "https://github.com/REZGUI-FOUNDATION/ZenArch/issues/new";

export function issueUrl(a: About): string {
  const q = new URLSearchParams({
    template: "bug_report.yml",
    title: "[Bug] ",
    version: a.version,
    env: `ZenArch ${a.version}\nOS: ${a.os}\nNode.js: ${a.node}`,
  });
  return `${NEW_ISSUE}?${q.toString()}`;
}

/** The server's answer when it has the three fields, else undefined. */
export function parseAbout(value: unknown): About | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const v = value as Record<string, unknown>;
  return typeof v["version"] === "string" && typeof v["os"] === "string" && typeof v["node"] === "string"
    ? { version: v["version"], os: v["os"], node: v["node"] }
    : undefined;
}
