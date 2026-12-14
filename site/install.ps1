# ZenArch installer for Windows (#111).
#   irm https://rezgui-foundation.github.io/ZenArch/install.ps1 | iex
# It checks for Node.js 24 or newer. With no Node.js at all it asks once (Y/n) and installs the LTS with winget;
# without winget, or with an older Node.js, it stops with the exact command to get it. $env:ZENARCH_YES = '1' answers yes.
# Then it runs `npm install -g zenarch`, or installs the GitHub Release package if zenarch is not on npm yet.
# $env:ZENARCH_PACKAGE = <file, URL or npm spec> installs that instead (for testing a local `npm pack` output).
# At the end it starts ZenArch: the desktop icon, autostart at login, and the cockpit opens in your browser (P1-060).
# $env:ZENARCH_NO_START = '1' skips that last step (CI and tests).
# Read it before you run it: it is short on purpose.

& {
  $ErrorActionPreference = 'Continue'
  $version = if ($env:ZENARCH_VERSION) { $env:ZENARCH_VERSION } else { '0.1.0' }
  $tarball = "https://github.com/REZGUI-FOUNDATION/ZenArch/releases/download/v$version/zenarch-$version.tgz"

  function Show-NodeHelp([string]$why) {
    Write-Host "ZenArch needs Node.js 24 or newer. $why"
    Write-Host 'Get it with one of these, then open a new terminal and run this installer again:'
    Write-Host '  winget install OpenJS.NodeJS'
    Write-Host '  fnm:  fnm install 24      (https://github.com/Schniz/fnm)'
    Write-Host '  or download it from https://nodejs.org/'
  }

  # P1-061: no Node.js at all, and winget is here: ask once, install the LTS (24 or newer), refresh PATH and go on.
  function Install-Node {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) { return $false }
    $answer = if ($env:ZENARCH_YES) { 'y' } else { Read-Host 'Node.js is missing. Install Node.js LTS now with winget? [Y/n]' }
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
  if ($major -lt 24) { Show-NodeHelp "You have Node.js $(node -v)."; return }

  $source = 'zenarch'
  if ($env:ZENARCH_PACKAGE) { $source = $env:ZENARCH_PACKAGE }
  else { npm view zenarch version *> $null }
  if (-not $env:ZENARCH_PACKAGE -and $LASTEXITCODE -ne 0) {
    Write-Host "zenarch is not on npm yet: installing the GitHub Release package v$version."
    $source = $tarball
  }

  Write-Host "Running: npm install -g $source"
  npm install -g $source
  if ($LASTEXITCODE -ne 0) { Write-Host 'The install failed: see the npm error above.'; return }

  Write-Host ''
  Write-Host "ZenArch $(zenarch --version) is installed."
  if ($env:ZENARCH_NO_START) {
    Write-Host '  Start it with:           zenarch'
    Write-Host '  Watch Claude Code:       zenarch setup'
    return
  }
  # First run: adds the desktop icon and autostart at login, then opens the cockpit (nothing to type).
  zenarch
  if ($LASTEXITCODE -ne 0) { Write-Host 'ZenArch did not start: run zenarch doctor to see why.'; return }
  Write-Host '  Next time: the ZenArch icon on your desktop. Watch Claude Code: zenarch setup'
}
