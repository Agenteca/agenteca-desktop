# Tries a Windows installer on a Windows machine, as a person would: silent install, the app opened by
# a link of the site, then used with real mouse clicks (scripts/click-test.mjs), the included ahub,
# and the uninstallation. Used by ci.yml and windows-smoke.yml; meant for a throwaway machine.
#   scripts/windows-smoke.ps1 -Installer release\Agenteca-Setup.exe -Out smoke
param(
  [Parameter(Mandatory)][string]$Installer,
  [Parameter(Mandatory)][string]$Out
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$temp = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$linkKey = 'HKCU:\Software\Classes\agenteca'
$link = 'agenteca://open?package=finance-operations@agenteca'
$env:DO_NOT_TRACK = '1'
$env:AGENTECA_NO_UPDATE_CHECK = '1'

function Get-LinkCommand {
  $key = "$linkKey\shell\open\command"
  if (Test-Path -LiteralPath $key) { (Get-Item -LiteralPath $key).GetValue('') }
}
function Stop-App {
  Get-Process Agenteca -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  for ($i = 0; $i -lt 40 -and (Get-Process Agenteca -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 250 }
}

Write-Output '== Install silently, for the current user'
Get-Item $Installer | Format-List Name, Length
Get-AuthenticodeSignature $Installer | Format-List Status, StatusMessage
$p = Start-Process $Installer -ArgumentList '/S', '/currentuser' -Wait -PassThru
"installer exit code: $($p.ExitCode)"
$exe = Get-ChildItem "$env:LOCALAPPDATA\Programs" -Recurse -Depth 1 -Filter Agenteca.exe | Select-Object -First 1
if (-not $exe) { throw 'Agenteca.exe not found under LOCALAPPDATA\Programs' }
$exe.VersionInfo | Format-List FileName, ProductVersion
Get-ChildItem "$($exe.DirectoryName)\resources" | Format-Table Name, Length
Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs" -Filter 'Agenteca*' | Format-Table Name

Write-Output '== The links of the site, before the first launch'
$command = Get-LinkCommand
"command of the links: $command"
if ($command -ne "`"$($exe.FullName)`" `"%1`"") { throw 'the installer did not declare the agenteca:// links' }

Write-Output '== A link opens the app that is not running'
$env:AGENTECA_USER_DATA = "$temp\agenteca-data-link"
Start-Process $link
$window = $null
for ($i = 0; $i -lt 120 -and -not $window; $i++) {
  Start-Sleep -Milliseconds 500
  $window = Get-Process Agenteca -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | Select-Object -First 1
}
if (-not $window) { throw 'the link opened no window' }
"window: $($window.MainWindowTitle)"
Stop-App

Write-Output '== The app used with real clicks'
# An assistant already on this computer: its folder is what the app looks for.
New-Item -ItemType Directory -Force "$env:USERPROFILE\.claude" | Out-Null
$env:AGENTECA_USER_DATA = "$temp\agenteca-data-clicks"
Start-Process $exe.FullName -ArgumentList '--remote-debugging-port=9377', $link
node "$PSScriptRoot\click-test.mjs" 9377 $Out
$clicks = $LASTEXITCODE
Stop-App
if ($clicks -ne 0) { throw 'the click test failed' }

Write-Output '== Install and remove a package in a project, with the ahub included in the app'
$env:ELECTRON_RUN_AS_NODE = '1'
$ahub = "$($exe.DirectoryName)\resources\ahub\ahub.cjs"
$project = "$temp\project"
New-Item -ItemType Directory -Force $project | Out-Null
function Ahub([string[]]$arguments) {
  $p = Start-Process $exe.FullName -ArgumentList (@("`"$ahub`"") + $arguments) -WorkingDirectory $project `
    -NoNewWindow -PassThru -RedirectStandardOutput "$Out\ahub.out" -RedirectStandardError "$Out\ahub.err"
  $null = $p.Handle  # keeps the exit code readable
  if (-not $p.WaitForExit(300000)) { Stop-Process $p -Force; throw "ahub ${arguments}: timeout" }
  "--- ahub $arguments (exit code $($p.ExitCode))"
  Get-Content "$Out\ahub.out", "$Out\ahub.err" -ErrorAction SilentlyContinue
  if ($p.ExitCode -ne 0) { throw "ahub $arguments failed" }
}
Ahub '--version'
Ahub 'add', 'pdf@agenteca', '--tool', 'claude', '--yes'
if (-not (Test-Path "$project\.claude\skills\pdf\SKILL.md")) { throw 'the skill was not written in .claude' }
Ahub 'list'
Ahub 'remove', 'pdf@agenteca', '--yes'
if (Test-Path "$project\.claude\skills\pdf") { throw 'the skill is still there after its removal' }
Remove-Item Env:ELECTRON_RUN_AS_NODE

Write-Output '== Uninstall silently'
$u = Get-ChildItem $exe.DirectoryName -Filter 'Uninstall*.exe' | Select-Object -First 1
if (-not $u) { throw 'no uninstaller' }
Start-Process $u.FullName -ArgumentList '/S', '/currentuser' -Wait
for ($i = 0; $i -lt 30 -and (Test-Path $exe.FullName); $i++) { Start-Sleep 2 }
if (Test-Path $exe.FullName) { throw 'Agenteca.exe is still there after uninstalling' }
if (Test-Path -LiteralPath $linkKey) { throw 'the agenteca:// links still point to the uninstalled app' }
'uninstalled, links included'
