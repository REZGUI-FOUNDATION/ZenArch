# Runs inside Windows Sandbox (P1-066), started by the LogonCommand of run.ps1. Not for the host.
# The Sandbox is a clean Windows with no Node.js. It opens a visible PowerShell that runs the installer the way a user
# does (one line), against the packed tarball mapped at C:\zen\in, then checks that the cockpit answers.
# The result goes to C:\zen\out\result.txt (mapped to scripts\sandbox\out on the host).
$out = 'C:\zen\out\result.txt'
function Note([string]$line) { Add-Content -LiteralPath $out -Value "$(Get-Date -Format s) $line" }
Set-Content -LiteralPath $out -Value "ZenArch clean-PC test (P1-061, P1-066) on $([Environment]::OSVersion.VersionString)"
Note "node before: $([bool](Get-Command node -ErrorAction SilentlyContinue)); winget: $([bool](Get-Command winget -ErrorAction SilentlyContinue))"

$tgz = (Get-ChildItem C:\zen\in\zenarch-*.tgz | Select-Object -First 1).FullName
# The one line a user types, with the tarball instead of npm and the Y/n answer given ahead (ZENARCH_YES).
$line = "`$env:ZENARCH_PACKAGE = '$tgz'; `$env:ZENARCH_YES = '1'; Get-Content -Raw C:\zen\in\install.ps1 | Invoke-Expression; Read-Host 'Done. Press Enter to close'"
$enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($line))
Start-Process powershell.exe -ArgumentList "-NoProfile -ExecutionPolicy Bypass -EncodedCommand $enc" | Out-Null
Note 'installer started in a visible window'

# Wait up to 10 minutes for the cockpit: the installer ends by starting ZenArch on 127.0.0.1:3700.
$ok = $false
for ($i = 0; $i -lt 120 -and -not $ok; $i++) {
  Start-Sleep -Seconds 5
  try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', 3700); $ok = $c.Connected; $c.Close() } catch { $ok = $false }
}
Note "icon: $(Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'ZenArch.lnk'))"
Note "autostart: $(Test-Path (Join-Path ([Environment]::GetFolderPath('Startup')) 'ZenArch.lnk'))"
Note "cockpit on 127.0.0.1:3700: $ok"
Note $(if ($ok) { 'RESULT: PASS' } else { 'RESULT: FAIL (see the installer window)' })
