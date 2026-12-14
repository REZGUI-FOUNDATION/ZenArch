# Clean-PC test of the Windows installer in Windows Sandbox (P1-066).
# Run on the host from the repository root:  powershell -ExecutionPolicy Bypass -File scripts\sandbox\run.ps1
# Needs Windows 10/11 Pro or Enterprise with the optional feature "Windows Sandbox" turned on
# (Containers-DisposableClientVM; turning it on needs an administrator and a restart: the board does that, never a script).
# It packs this checkout, writes a .wsb next to the result folder, and starts the Sandbox. Inside, in-sandbox.ps1
# runs the published one-line installer against the packed tarball on a PC with no Node.js and writes the result
# to scripts\sandbox\out\result.txt on the host. Nothing on the host is installed or changed besides that folder.
# [TO VERIFY] winget may be missing in the Sandbox image: then the installer prints the Node.js help, result.txt says
# "winget: False" and FAIL. That is a real finding for P1-061 (no winget, no automatic Node.js), not a script error.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$exe = Join-Path $env:SystemRoot 'System32\WindowsSandbox.exe'
if (-not (Test-Path -LiteralPath $exe)) {
  Write-Host 'Windows Sandbox is not turned on. An administrator turns it on once, then restarts:'
  Write-Host '  Enable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM -All'
  Write-Host '  (or: Windows Features > Windows Sandbox)'
  exit 1
}
$in = Join-Path $PSScriptRoot 'in'
$out = Join-Path $PSScriptRoot 'out'
Remove-Item -Recurse -Force -LiteralPath $in, $out -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $in, $out | Out-Null
Push-Location $root
try { npm pack --pack-destination $in | Out-Host } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw 'npm pack failed' }
Copy-Item -LiteralPath (Join-Path $root 'site\install.ps1'), (Join-Path $PSScriptRoot 'in-sandbox.ps1') -Destination $in

$xml = [Security.SecurityElement]
$wsb = @"
<Configuration>
  <Networking>Enable</Networking>
  <MappedFolders>
    <MappedFolder><HostFolder>$($xml::Escape($in))</HostFolder><SandboxFolder>C:\zen\in</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>
    <MappedFolder><HostFolder>$($xml::Escape($out))</HostFolder><SandboxFolder>C:\zen\out</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>
  </MappedFolders>
  <LogonCommand><Command>powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\zen\in\in-sandbox.ps1</Command></LogonCommand>
</Configuration>
"@
$file = Join-Path $PSScriptRoot 'out\zenarch-clean-pc.wsb'
Set-Content -LiteralPath $file -Value $wsb -Encoding UTF8
Write-Host "Starting Windows Sandbox with $file"
Write-Host "Watch the Sandbox window; the result appears in $out\result.txt"
Start-Process -FilePath $exe -ArgumentList "`"$file`""
