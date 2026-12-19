# ZenArch installer for Windows (#111).
#   irm https://rezgui-foundation.github.io/ZenArch/install.ps1 | iex
# It checks for Node.js 24 or newer. With no Node.js at all it asks once (Y/n) and installs the LTS with winget;
# With an older Node.js it offers the same upgrade (Y/n). Without winget it stops with the exact command to get it. $env:ZENARCH_YES = '1' answers yes.
# Then it installs zenarch from npm. $env:ZENARCH_VERSION = '<x.y.z>' picks a version; the default is the latest one.
# $env:ZENARCH_PACKAGE = <file, URL or npm spec> installs that instead (for testing a local `npm pack` output).
# At the end it starts ZenArch: the desktop icon, autostart at login, and the cockpit opens in your browser (P1-060).
# $env:ZENARCH_NO_START = '1' skips that last step (CI and tests).
# With Claude Code installed, it also runs `zenarch channel --yes --no-admin`: the ZenArch skill and tools for Claude Code, no administrator prompt.
# The screen shows the ZenArch mark and one line per step (P1-062); NO_COLOR=1 turns colour off.
# Read it before you run it: it is short on purpose.

& {
  $ErrorActionPreference = 'Continue'
  $version = if ($env:ZENARCH_VERSION) { $env:ZENARCH_VERSION } else { 'latest' }

  function Show-NodeHelp([string]$why) {
    Write-Host "ZenArch needs Node.js 24 or newer. $why"
    Write-Host 'Get it with one of these, then open a new terminal and run this installer again:'
    Write-Host '  winget install OpenJS.NodeJS'
    Write-Host '  fnm:  fnm install 24      (https://github.com/Schniz/fnm)'
    Write-Host '  or download it from https://nodejs.org/'
  }

  # Branded screen (P1-062): the ZenArch mark, brand colours, one line per step with a tick.
  # Glyphs are char codes so the script stays ASCII; NO_COLOR turns colour off; old consoles get the 16 colours.
  $e = [char]27
  $live = -not [Console]::IsOutputRedirected
  $vt = $Host.UI.SupportsVirtualTerminal
  $tick = if ($env:WT_SESSION) { [string][char]0x2713 } else { [string][char]0x221A }
  $lo = [string][char]0x2584; $hi = [string][char]0x2580; $dot = [string][char]0x25CF
  $rgb = @{ torii = '255;107;74'; ink = '246;244;239'; dim = '138;143;152' }
  $old = @{ torii = 'Red'; ink = 'White'; dim = 'DarkGray' }
  function Put([string]$text, [string]$role = 'ink', [switch]$End) {
    if ($env:NO_COLOR -or -not $live) { Write-Host $text -NoNewline }
    elseif ($vt) { Write-Host "$e[38;2;$($rgb[$role])m$text$e[0m" -NoNewline }
    else { Write-Host $text -NoNewline -ForegroundColor $old[$role] }
    if ($End) { Write-Host '' }
  }
  function Show-Mark {
    Write-Host ''
    Put "      $($lo * 5)" torii -End
    Put "    $lo$hi" torii; Put '     '; Put "$hi$lo" torii; Put '    ZenArch' ink -End
    Put "    $dot   $dot   $dot" ink; Put '    the human gateway to everything' dim -End
    Write-Host ''
  }
  # A step shows a dim circle while it runs; Done writes over it with a tick.
  function Step([string]$label) { if ($live) { Put "  $([char]0x25CB) $label" dim } }
  function Done([string]$label, [string]$detail = '') {
    if ($live) { Write-Host "`r" -NoNewline }; Put "  $tick " torii; Put $label ink
    if ($detail) { Put "  $detail" dim }
    Write-Host ''
  }
  function Fail([string]$label, [string]$why) { Write-Host "`r" -NoNewline; Put "  x $label" torii -End; Put "  $why" ink -End }


  # P1-061: no Node.js at all, and winget is here: ask once, install the LTS (24 or newer), refresh PATH and go on.
  function Install-Node([string]$why = 'Node.js is missing.') {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { return $false }
    $answer = if ($env:ZENARCH_YES) { 'y' } else { Read-Host "$why Install Node.js LTS now with winget? [Y/n]" }
    if ($answer -and $answer.Trim() -notmatch '^(y|yes)$') { return $false }
    Write-Host 'Running: winget install --id OpenJS.NodeJS.LTS -e --source winget'
    winget install --id OpenJS.NodeJS.LTS -e --source winget | Out-Host
    if ($LASTEXITCODE -ne 0) { Write-Host 'winget did not install Node.js: see its message above.'; return $false }
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    return [bool](Get-Command node -ErrorAction SilentlyContinue)
  }

  if (-not (Get-Command node -ErrorAction SilentlyContinue) -and -not (Install-Node)) { Show-NodeHelp 'Node.js was not found.'; return }
  if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Show-NodeHelp 'npm was not found.'; return }
  $major = [int](node -p "process.versions.node.split('.')[0]")
  # An older Node.js gets the same one-question upgrade (board 18/12/2026: install must be easy).
  if ($major -lt 24) {
    $had = node -v
    if (-not (Install-Node "You have Node.js $had; ZenArch needs 24 or newer.")) { Show-NodeHelp "You have Node.js $had."; return }
    $major = [int](node -p "process.versions.node.split('.')[0]")
    if ($major -lt 24) { Show-NodeHelp "Node.js is still $(node -v): open a new terminal and run this installer again."; return }
  }
  Show-Mark
  Done 'Node.js' (node -v)

  $source = if ($env:ZENARCH_PACKAGE) { $env:ZENARCH_PACKAGE } else { "zenarch@$version" }

  # An upgrade: a server of the old version may be running; it is restarted below so the new one runs.
  $upgrade = [bool](Get-Command zenarch -ErrorAction SilentlyContinue)
  Step 'ZenArch'
  $out = npm install -g $source --no-fund --no-audit --loglevel=error 2>&1
  if ($LASTEXITCODE -ne 0) { Fail 'ZenArch' 'The install failed. npm said:'; $out | Out-Host; return }
  Done "ZenArch $(zenarch --version)" "npm install -g $source"

  # With Claude Code here, add the ZenArch plugin (skill and read-only tools). No administrator prompt: the cockpit chat
  # runs Claude Code headless and needs no channel (19/12/2026). Never fatal.
  if (Get-Command claude -ErrorAction SilentlyContinue) {
    Step 'ZenArch in Claude Code'
    $out = zenarch channel --yes --no-admin 2>&1
    if ($LASTEXITCODE -eq 0) { Done 'ZenArch in Claude Code' 'skill and tools added' }
    # Exit 2: a ZenArch older than this flag (0.2.2 and before). Skipped; nothing else depends on it.
    elseif ($LASTEXITCODE -eq 2) { Done 'ZenArch in Claude Code' 'skipped: comes with the next ZenArch version' }
    else { Fail 'ZenArch in Claude Code' 'Not added: the cockpit chat still works. Details:'; $out | Out-Host }
  }

  if ($env:ZENARCH_NO_START) { Write-Host ''; Put '  Ready. Start it with: zenarch' ink -End; return }
  # First run: adds the desktop icon and autostart at login, then opens the cockpit (nothing to type).
  Step 'Starting'
  $out = if ($upgrade) { zenarch restart 2>&1 } else { zenarch 2>&1 }
  if ($LASTEXITCODE -ne 0) { Fail 'Starting' 'ZenArch did not start. Run zenarch doctor to see why.'; $out | Out-Host; return }
  Done 'Open in your browser' 'desktop icon and autostart at login'
  Write-Host ''
  Put '  Ready. Next time, open ZenArch from its desktop icon.' ink -End
}
