// "Report a problem": opens GitHub's bug form in a new tab, prefilled with the version, OS and Node version only.
import { useEffect, useState } from "react";
import { issueUrl, parseAbout } from "../lib/issue.ts";
import type { About } from "../lib/issue.ts";
import type { T } from "../lib/i18n.ts";

export function ReportProblem({ t, className }: { t: T; className?: string }) {
  const [about, setAbout] = useState<About>();
  useEffect(() => {
    let live = true;
    fetch("/api/about", { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : undefined))
      .then((v: unknown) => live && setAbout(parseAbout(v)))
      // silent: the version line is extra; the report works without it
      .catch(() => undefined);
    return () => { live = false; };
  }, []);
  const href = issueUrl(about ?? { version: "", os: "", node: "" });
  return <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{t("problem.link")}</a>;
}
