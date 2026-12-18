// The write controls on a shared agents repo (P5-069): answer or assign a needs-board Issue, and a new ready task.
// Local UI only, hidden on the phone. What the board types goes only to the server; nothing is kept here.
import { useState } from "react";
import { useAgentsRepo } from "../hooks/useAgentsRepo.ts";
import type { Key, T } from "../lib/i18n.ts";
import { LOGIN, actErrorKey, repoAct } from "../lib/repo-act.ts";
import type { Act } from "../lib/repo-act.ts";

const field = "rounded border border-strong bg-paper px-2 py-1 text-sm text-ink";
const button = "rounded-md border border-strong px-3 py-1 text-sm transition-transform duration-150 ease-out active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100";

function useAct(repo: string) {
  const { refresh } = useAgentsRepo();
  const [state, setState] = useState<{ busy: boolean; error?: number; done?: { url?: string } }>({ busy: false });
  const run = async (act: Act): Promise<boolean> => {
    setState({ busy: true });
    const r = await repoAct(repo, act);
    setState(r.ok ? { busy: false, done: r.url === undefined ? {} : { url: r.url } } : { busy: false, error: r.status });
    if (r.ok) void refresh();
    return r.ok;
  };
  return { state, run };
}

function Note({ state, t }: { state: ReturnType<typeof useAct>["state"]; t: T }) {
  if (state.error !== undefined) return <p role="alert" className="text-xs text-torii">{t(actErrorKey(state.error))}</p>;
  if (state.done === undefined) return null;
  return (
    <p role="status" className="text-xs text-stone">
      {t("act.done")}
      {state.done.url !== undefined && <> <a href={state.done.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-torii"><bdi>{state.done.url.replace("https://github.com/", "")}</bdi></a></>}
    </p>
  );
}

/** On a needs-board ask: Answer (a comment) and Assign. The link to GitHub stays on the card. */
export function BoardAct({ repo, number, t, words = ["act.answer", "act.assign"] }: { repo: string; number: number; t: T; words?: readonly [Key, Key] }) {
  const [open, setOpen] = useState<"answer" | "assign" | undefined>();
  const [text, setText] = useState(""), { state, run } = useAct(repo);
  const ok = open === "answer" ? text.trim() !== "" : LOGIN.test(text.trim());
  const send = async () => {
    if (await run(open === "answer" ? { verb: "comment", number, body: text } : { verb: "assign", number, login: text.trim() })) { setText(""); setOpen(undefined); }
  };
  const pick = (v: "answer" | "assign") => { setOpen(open === v ? undefined : v); setText(""); };
  return (
    <div className="mt-3 flex flex-col gap-2 max-sm:hidden">
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-expanded={open === "answer"} onClick={() => pick("answer")} className={button}>{t(words[0])}</button>
        <button type="button" aria-expanded={open === "assign"} onClick={() => pick("assign")} className={button}>{t(words[1])}</button>
      </div>
      {open !== undefined && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-xs text-stone">
            {t(open === "answer" ? "act.answerLabel" : "act.loginLabel")}
            {open === "answer"
              ? <textarea value={text} maxLength={4000} rows={3} onChange={(e) => setText(e.target.value)} className={field} />
              : <input value={text} maxLength={39} dir="ltr" autoComplete="off" spellCheck={false} onChange={(e) => setText(e.target.value)} className={`${field} font-mono`} />}
          </label>
          <button type="button" disabled={state.busy || !ok} onClick={() => void send()} className={`${button} self-start bg-ink text-paper`}>{t("act.send")}</button>
        </div>
      )}
      <Note state={state} t={t} />
    </div>
  );
}

/** A new Issue with the label `ready` in one of the named repos. */
export function NewReadyTask({ repos, t }: { repos: readonly string[]; t: T }) {
  const [picked, setRepo] = useState(repos[0] ?? "");
  // A repo removed from Settings meanwhile is not kept: the form shows and sends the first one left.
  const repo = repos.includes(picked) ? picked : repos[0] ?? "";
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const { state, run } = useAct(repo);
  const send = async () => { if (await run({ verb: "create", title, body })) { setTitle(""); setBody(""); } };
  return (
    <details className="mt-3 max-sm:hidden">
      <summary className="cursor-pointer text-sm underline underline-offset-2 hover:text-torii">{t("act.newTask")}</summary>
      <div className="mt-2 grid max-w-xl gap-2">
        <label className="flex flex-col gap-1 text-xs text-stone">{t("act.repo")}
          <select value={repo} onChange={(e) => setRepo(e.target.value)} dir="ltr" className={field}>{repos.map((r) => <option key={r} value={r}>{r}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-stone">{t("act.title")}
          <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-stone">{t("act.body")}
          <textarea value={body} maxLength={4000} rows={4} onChange={(e) => setBody(e.target.value)} className={field} />
        </label>
        <button type="button" disabled={state.busy || title.trim() === ""} onClick={() => void send()} className={`${button} self-start bg-ink text-paper`}>{t("act.create")}</button>
        <Note state={state} t={t} />
      </div>
    </details>
  );
}
