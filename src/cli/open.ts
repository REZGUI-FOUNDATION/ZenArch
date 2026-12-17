// Opens a URL in the default browser (#111). Best effort: a failure only means the user opens it by hand.
import { spawn } from "node:child_process";

export function openBrowser(url: string): void {
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", '""', `"${url}"`]]
    : process.platform === "darwin" ? ["open", [url]]
    : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, args as string[], { stdio: "ignore", detached: true, windowsHide: true, windowsVerbatimArguments: process.platform === "win32" });
    child.on("error", () => undefined);
    child.unref();
  } catch {
    // silent: no browser opener on this system: the URL is printed anyway.
  }
}
