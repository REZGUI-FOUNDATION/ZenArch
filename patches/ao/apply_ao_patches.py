#!/usr/bin/env python3
"""ZenArch patches for OrchestratorInc/agent-orchestrator (AO, Apache-2.0).

Run with:  python -I apply_ao_patches.py <path-to-agent-orchestrator-checkout>
           python -I apply_ao_patches.py <path> --check   (report only, change nothing)

Idempotent: a patch already applied (its marker text present) is skipped.
Fails loudly (exit 2, nothing written) if an anchor is missing or not unique,
so an AO update that moves code is caught instead of silently unpatched.

Patched behaviour (see ZENARCH_AO_PATCH_REPORT_AR.md):
  a  AO never reads ~/.claude/.credentials.json or the keychain, never sends a
     subscription OAuth token, never probes api.anthropic.com for Claude auth.
     Login state comes from `claude auth status` only (AO's own rung 3).
  b  No setup-token storage or injection; no AO Cloud control plane.
  c  Remote telemetry (PostHog) and Sentry forced off.
  d  Only the `default` permission mode can launch Claude; auto/bypass refused;
     skipDangerousModePermissionPrompt never written.
  e  Connect Mobile LAN listener (0.0.0.0) refused; daemon stays on 127.0.0.1.
  f  Claude "Chat" driver (claude-agent-acp = Agent SDK) not registered; only
     interactive terminal `claude` workers remain for Claude.
"""
import sys
from pathlib import Path

M = "ZENARCH-PATCH"

# (id, relative file, old text, new text). new text must contain f"{M} <id>".
PATCHES = [
    ("a1", "backend/pkg/agentcreds/resolve.go",
     "\tif opts.DisableStoredCredentials {\n\t\treturn Credential{}, false\n\t}",
     f"\t// {M} a1: never read the stored subscription login (file or keychain).\n"
     "\tif true || opts.DisableStoredCredentials {\n\t\treturn Credential{}, false\n\t}"),
    ("a2", "backend/pkg/agentcreds/resolve.go",
     "func loadOAuth(ctx context.Context, opts ResolveOptions) (stored storedOAuth, source string, ok bool) {\n",
     "func loadOAuth(ctx context.Context, opts ResolveOptions) (stored storedOAuth, source string, ok bool) {\n"
     f"\treturn storedOAuth{{}}, \"\", false // {M} a2: no .credentials.json / keychain read\n"),
    ("a3", "backend/pkg/agentcreds/providers.go",
     "\tcase KindOAuthToken:\n\t\trequest.Header.Set(\"authorization\", \"Bearer \"+secret)\n"
     "\t\trequest.Header.Set(\"anthropic-beta\", \"claude-code-20250219,oauth-2025-04-20\")\n"
     "\t\trequest.Header.Set(\"x-app\", \"cli\")\n"
     "\t\trequest.Header.Set(\"user-agent\", \"claude-code/2.1.220\")\n",
     "\tcase KindOAuthToken:\n"
     f"\t\t// {M} a3: a subscription token is never sent by AO, and AO never poses as Claude Code.\n"
     "\t\treturn errors.Errorf(\"agentcreds: zenarch patch refuses to send a subscription OAuth token\")\n"),
    ("a4", "backend/pkg/agentcreds/agentcreds.go",
     "func (v *Validator) Validate(ctx context.Context, cred Credential) Result {\n",
     "func (v *Validator) Validate(ctx context.Context, cred Credential) Result {\n"
     f"\tif cred.Kind == KindOAuthToken {{ // {M} a4\n"
     "\t\treturn Result{Provider: cred.Provider, Source: cred.Source, State: StateUnknown, CheckedAt: time.Now(),\n"
     "\t\t\tDetail: \"zenarch patch: subscription token probe disabled\"}\n\t}\n"),
    ("a5", "backend/internal/adapters/agent/claudecode/auth.go",
     "\tif !resolved.providerOK || !agentcreds.ValidatesProvider(resolved.provider) {\n"
     "\t\treturn ports.AgentAuthStatusUnknown, false, diagnostic(\"provider_unsupported\")\n\t}",
     f"\t// {M} a5: no network auth probe; the verdict falls through to `claude auth status`.\n"
     "\tif true {\n\t\treturn ports.AgentAuthStatusUnknown, false, diagnostic(\"zenarch_probe_disabled\")\n\t}\n"
     "\tif !resolved.providerOK || !agentcreds.ValidatesProvider(resolved.provider) {\n"
     "\t\treturn ports.AgentAuthStatusUnknown, false, diagnostic(\"provider_unsupported\")\n\t}"),
    ("b1", "backend/internal/adapters/agent/claudecode/local_credential.go",
     "func (p *Plugin) augmentCredential(env map[string]string, dataDir string) {\n",
     "func (p *Plugin) augmentCredential(env map[string]string, dataDir string) {\n"
     f"\tif true {{ // {M} b1: never inject CLAUDE_CODE_OAUTH_TOKEN into a session\n\t\treturn\n\t}}\n"),
    ("b2", "backend/internal/adapters/agent/claudecode/local_credential.go",
     "func SaveLocalOAuthToken(dataDir string, token []byte) (err error) {\n",
     "func SaveLocalOAuthToken(dataDir string, token []byte) (err error) {\n"
     f"\tif true {{ // {M} b2\n\t\treturn errors.Errorf(\"zenarch patch: AO never stores a Claude setup-token\")\n\t}}\n"),
    ("b3", "backend/internal/service/agentauth/login.go",
     "\tsetupToken := agentID == \"claude-code\" && method == claudeSetupTokenMethod\n",
     "\tsetupToken := agentID == \"claude-code\" && method == claudeSetupTokenMethod\n"
     f"\tif setupToken {{ // {M} b3\n"
     "\t\treturn LoginSnapshot{}, apierr.Unavailable(\"AGENT_AUTH_UNAVAILABLE\", \"ZenArch patch: setup-token login is disabled. Sign in with claude /login.\")\n\t}\n"),
    ("b4", "backend/internal/adapters/agentaccount/claude.go",
     "func (*Claude) SaveSetupToken(home, token string) error {\n",
     "func (*Claude) SaveSetupToken(home, token string) error {\n"
     f"\tif true {{ // {M} b4\n\t\treturn ports.ErrAgentAccountKeyRejected\n\t}}\n"),
    ("c1", "backend/internal/config/config.go",
     "\tcfg.StateDir, cfg.DataDir, cfg.RunFilePath = stateDir, dataDir, runFile\n\n\treturn cfg, nil",
     "\tcfg.StateDir, cfg.DataDir, cfg.RunFilePath = stateDir, dataDir, runFile\n\n"
     f"\t// {M} c1/b5/e2: telemetry, Sentry, AO Cloud and self-updates off whatever the env says.\n"
     "\tcfg.Telemetry.Remote = TelemetryRemoteOff\n\tcfg.Telemetry.PostHogKey = \"\"\n\tcfg.Telemetry.SentryDSN = \"\"\n"
     "\tcfg.CloudOffering = false\n\tcfg.CloudControlPlaneURL = \"\"\n"
     "\tcfg.HarnessUpdateChecks = false\n\tcfg.ManagedHarnessInstalls = false\n"
     "\tcfg.UpdateWhileRunning = false\n\tcfg.UpdateWhenIdle = false\n"
     "\tcfg.Host = LoopbackHost\n\n\treturn cfg, nil"),
    ("c2", "backend/internal/cli/serve.go",
     "\tif optedOut || doNotTrack(env[\"DO_NOT_TRACK\"]) || version == \"\"",
     f"\tif true /* {M} c2 */ || optedOut || doNotTrack(env[\"DO_NOT_TRACK\"]) || version == \"\""),
    ("d1", "backend/internal/adapters/agent/claudecode/claudecode.go",
     "\tnativeSessionID, err := p.freshLaunchNativeSessionID(ctx, cfg)\n",
     f"\tif agentruntime.NormalizePermissionPolicy(agentruntime.PermissionPolicy(permissions)) != agentruntime.PermissionDefault {{ // {M} d1\n"
     "\t\treturn nil, errors.Errorf(\"claude-code: zenarch patch allows only the default permission mode, got %q\", permissions)\n\t}\n"
     "\tnativeSessionID, err := p.freshLaunchNativeSessionID(ctx, cfg)\n"),
    ("d2", "backend/internal/adapters/agent/claudecode/claudecode.go",
     "\t\tsettings[\"skipDangerousModePermissionPrompt\"] = true\n",
     f"\t\t// {M} d2: skipDangerousModePermissionPrompt is never written.\n"),
    ("d3", "backend/pkg/agentruntime/command.go",
     "\tcase PermissionAuto:\n\t\treturn []string{\"--permission-mode\", \"auto\"}\n"
     "\tcase PermissionBypassPermissions:\n\t\treturn []string{\"--permission-mode\", \"bypassPermissions\"}\n",
     f"\tcase PermissionAuto, PermissionBypassPermissions: // {M} d3: never emitted for Claude\n\t\treturn nil\n"),
    ("f1", "backend/internal/adapters/chatdriver/registry/registry.go",
     "\tadd(claudeacp.New(claudePlugin, log, onClaudeAuthRejected), claudePlugin)\n",
     f"\t// {M} f1: Claude Chat runs through claude-agent-acp (Agent SDK); not registered.\n"
     "\t_, _, _ = claudeacp.New, onClaudeAuthRejected, claudePlugin\n"),
    ("e2", "backend/internal/httpd/lan_listener.go",
     "\treturn m.start(port, \"127.0.0.1\")",
     f"\treturn 0, errors.Errorf(\"zenarch patch: mobile tunnel listener is disabled\") // {M} e2"),
    ("e3", "backend/internal/mobilebridge/tunnel_runner.go",
     "func (t *TunnelRunner) Run(ctx context.Context) {\n",
     "func (t *TunnelRunner) Run(ctx context.Context) {\n"
     f"\tif true {{ // {M} e3: no cloudflared public tunnel\n\t\treturn\n\t}}\n"),
    ("e1", "backend/internal/httpd/lan_listener.go",
     "\treturn m.start(port, \"0.0.0.0\")",
     f"\treturn 0, errors.Errorf(\"zenarch patch: Connect Mobile LAN listener (0.0.0.0) is disabled\") // {M} e1"),
]


def main() -> int:
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    check = "--check" in sys.argv
    if len(args) != 1:
        print(__doc__)
        return 1
    root = Path(args[0]).resolve()
    texts, eols, errors, done, todo = {}, {}, [], [], []
    for pid, rel, old, new in PATCHES:
        path = root / rel
        if rel not in texts:
            if not path.is_file():
                errors.append(f"{pid}: missing file {rel}")
                continue
            raw = path.read_bytes()
            eols[rel] = "\r\n" if b"\r\n" in raw else "\n"  # keep the checkout's line endings
            texts[rel] = raw.decode("utf-8").replace("\r\n", "\n")
        text = texts[rel]
        if f"{M} {pid}" in text:
            done.append(pid)
            continue
        n = text.count(old)
        if n != 1:
            errors.append(f"{pid}: anchor found {n} times in {rel} (expected 1) - AO changed, update the patch")
            continue
        texts[rel] = text.replace(old, new, 1)
        todo.append(pid)
    if errors:
        print("FAILED, nothing written:\n  " + "\n  ".join(errors))
        return 2
    if not check:
        for rel, text in texts.items():
            p = root / rel
            data = text.replace("\n", eols[rel]).encode("utf-8")
            if p.read_bytes() != data:
                p.write_bytes(data)
    print(f"already applied: {', '.join(done) or '-'}")
    print(f"{'would apply' if check else 'applied'}: {', '.join(todo) or '-'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
