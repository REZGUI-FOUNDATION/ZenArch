// `zenarch setup --policy` (P2-116, contract docs/design/P2-030-policy-engine.md): add the policy hook on
// PreToolUse with onFailure "block", and plain permissions.deny rules for the file cases of D1 and D2, which
// hold if the hook is missing. Opt-in only until the live check P2-117; plain `zenarch setup` never adds them.
// Pure: settings in, new settings and the list of changes out. `--remove` takes them out again.
// Docs (read 15/12/2026):
//  - https://code.claude.com/docs/en/hooks , "Block the action when a hook fails": `"onFailure": "block"` on a
//    command hook, Claude Code v2.1.295 or later.
//  - https://code.claude.com/docs/en/permissions , "What Read and Edit rules cover" (`Edit` rules apply to all
//    built-in tools that edit files) and "How path patterns match" (`~/path` from home, `//path` absolute;
//    on Windows paths are normalized to POSIX form, `C:\Users\a` becomes `/c/Users/a`) [TO VERIFY on Windows].
//    "Rules are evaluated in order: deny, then ask, then allow."

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);

/** The hook entry's timeout in seconds: the hook's median is under 50 ms (scripts/bench-hook.mjs policy). */
export const POLICY_TIMEOUT_S = 5;
const POLICY_CMD = /^node "([^"]*)[\\/](?:src|dist)[\\/]sensors[\\/]policy\.mjs"$/;

/** True for our exact policy hook command. */
export const isPolicyCommand = (command: unknown): boolean => typeof command === "string" && POLICY_CMD.test(command.trim());

/** A data home as a permission rule path: POSIX form, then `//` for an absolute path. */
export function rulePath(dir: string): string {
  let p = dir.replace(/\\/g, "/").replace(/\/+$/, "");
  const drive = /^([a-zA-Z]):\//.exec(p);
  if (drive) p = `/${drive[1]!.toLowerCase()}${p.slice(2)}`;
  return `/${p}`;
}

/** The deny rules for the file cases of D1 (sign-in file) and D2 (control state, decisions, audit, policy inbox; reads of the answer key and the server token, P2-122). */
export function policyDenyRules(dataHome: string): string[] {
  const data = rulePath(dataHome);
  return [
    "Read(~/.claude/.credentials.json)",
    "Edit(~/.claude/.credentials.json)",
    ...["control", "decisions", "audit", "policy"].map((d) => `Edit(${data}/${d}/**)`),
    `Read(${data}/decisions/answer.key)`,
    `Read(${data}/auth-token)`,
  ];
}

function denyList(next: Json): unknown[] {
  const perms = next["permissions"];
  if (perms !== undefined && !isObject(perms)) throw new Error('settings "permissions" is not an object; fix it by hand first');
  const p: Json = isObject(perms) ? perms : {};
  const deny = p["deny"];
  if (deny !== undefined && !Array.isArray(deny)) throw new Error("settings permissions.deny is not a list; fix it by hand first");
  const list: unknown[] = Array.isArray(deny) ? deny : [];
  p["deny"] = list;
  next["permissions"] = p;
  return list;
}

/** Add the policy hook and the deny rules. Never mutates the input. */
export function planPolicy(settings: Json, policyScript: string, dataHome: string): { next: Json; changes: string[] } {
  const next = structuredClone(settings);
  const changes: string[] = [];
  if (next["hooks"] !== undefined && !isObject(next["hooks"])) throw new Error('settings "hooks" is not an object; fix it by hand first');
  const hooks: Json = isObject(next["hooks"]) ? next["hooks"] : {};
  const groups = hooks["PreToolUse"];
  if (groups !== undefined && !Array.isArray(groups)) throw new Error("settings hooks.PreToolUse is not a list; fix it by hand first");
  const list: unknown[] = Array.isArray(groups) ? groups : [];
  const command = `node "${policyScript.replace(/\\/g, "/")}"`;
  const ours = list.flatMap((g) => (isObject(g) && Array.isArray(g["hooks"]) ? g["hooks"].filter((h) => isObject(h) && isPolicyCommand(h["command"])) : [])) as Json[];
  if (ours.length === 0) {
    list.push({ matcher: "*", hooks: [{ type: "command", command, timeout: POLICY_TIMEOUT_S, onFailure: "block" }] });
    changes.push("add the PreToolUse policy hook (stops the action if the hook fails)");
  } else {
    for (const h of ours) {
      if (h["command"] !== command || h["onFailure"] !== "block") changes.push("update the PreToolUse policy hook");
      h["command"] = command;
      h["onFailure"] = "block";
    }
  }
  hooks["PreToolUse"] = list;
  next["hooks"] = hooks;
  const deny = denyList(next);
  const missing = policyDenyRules(dataHome).filter((r) => !deny.includes(r));
  if (missing.length > 0) {
    deny.push(...missing);
    changes.push(`deny ${missing.join(", ")}`);
  }
  return changes.length > 0 ? { next, changes } : { next: structuredClone(settings), changes };
}

/** Remove the policy hook and our deny rules for this data home. Never mutates the input. */
export function planPolicyRemove(settings: Json, dataHome: string): { next: Json; changes: string[] } {
  const next = structuredClone(settings);
  const changes: string[] = [];
  const hooks = next["hooks"];
  if (isObject(hooks) && Array.isArray(hooks["PreToolUse"])) {
    const kept: unknown[] = [];
    for (const g of hooks["PreToolUse"]) {
      const handlers = isObject(g) && Array.isArray(g["hooks"]) ? g["hooks"] : undefined;
      if (!handlers || !handlers.some((h) => isObject(h) && isPolicyCommand(h["command"]))) {
        kept.push(g);
        continue;
      }
      changes.push("remove the PreToolUse policy hook");
      const rest = handlers.filter((h) => !(isObject(h) && isPolicyCommand(h["command"])));
      if (rest.length > 0) kept.push({ ...(g as Json), hooks: rest });
    }
    if (kept.length > 0) hooks["PreToolUse"] = kept;
    else delete hooks["PreToolUse"];
    if (Object.keys(hooks).length === 0) delete next["hooks"];
  }
  const perms = next["permissions"];
  if (isObject(perms) && Array.isArray(perms["deny"])) {
    const ours = new Set(policyDenyRules(dataHome));
    const rest = perms["deny"].filter((r) => !ours.has(r as string));
    if (rest.length !== perms["deny"].length) changes.push("remove the ZenArch deny rules");
    if (rest.length > 0) perms["deny"] = rest;
    else delete perms["deny"];
    if (Object.keys(perms).length === 0) delete next["permissions"];
  }
  return { next, changes };
}
