// zenarch help [question] (P6-137): with no words the command list; with words the best passages of the handbook, the
// same text that the tool `zenarch_help` returns to an assistant or an interactive session. It reads the handbook files
// of the package only: no server, no data home, no network. This is the file-free form that any other agent can use:
// it runs `zenarch help <question>` in a shell and reads the answer.
import { helpAnswer } from "../core/handbook.ts";
import { usage, type Io } from "./main.ts";

export function runHelp(args: string[], io: Io): number {
  const question = args.join(" ").trim();
  if (question === "") return (io.out(usage()), 0);
  if (question.length > 300) {
    io.err("Usage: zenarch help [question] (a short question, at most 300 characters)");
    return 2;
  }
  const a = helpAnswer(question);
  if (a.found) return (io.out(a.text), 0);
  io.err(`Nothing in the handbook matches. Pages: ${a.pages.join(", ")}`);
  return 1;
}
