# Installs a version of the app on a Windows machine, then updates it as a person would, by the
# buttons of its own questions. Used by windows-update.yml; meant for a throwaway machine.
#   scripts/windows-update.ps1 -Installer old\Agenteca-Setup.exe -Expected 0.8.3 -Out update [-Later] [-Setup]
# -Later also tries "At the next launch": the update is installed when the app is closed.
# -Setup accepts that "Restart now" opens the setup window, as up to 0.8.3, and presses its buttons.
param(
  [Parameter(Mandatory)][string]$Installer,
  [Parameter(Mandatory)][string]$Expected,
  [Parameter(Mandatory)][string]$Out,
  [switch]$Later,
  [switch]$Setup
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
New-Item -ItemType Directory -Force $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$temp = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$exe = "$env:LOCALAPPDATA\Programs\Agenteca\Agenteca.exe"
$env:DO_NOT_TRACK = '1'

function Get-Version { if (Test-Path $exe) { ((Get-Item $exe).VersionInfo.ProductVersion -split '\.')[0..2] -join '.' } }
function Get-App { Get-Process Agenteca -ErrorAction SilentlyContinue }
function Save-Screen([string]$name) {
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $image = [System.Drawing.Bitmap]::new($area.Width, $area.Height)
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $image.Save("$Out\$name.png")
}
function Wait-Until([string]$what, [scriptblock]$condition, [int]$seconds = 120) {
  for ($end = (Get-Date).AddSeconds($seconds); (Get-Date) -lt $end; Start-Sleep -Milliseconds 500) {
    if (& $condition) { return }
  }
  Save-Screen 'failure'
  Get-Process | Where-Object MainWindowTitle | Format-Table Name, MainWindowTitle | Out-String | Write-Host
  throw "${what}: not seen after $seconds s"
}
# The button of a program that has this name and can be pressed, wherever it is shown.
function Find-Button([string]$program, [string]$name) {
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $byName = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, $name)
  foreach ($process in @(Get-Process $program -ErrorAction SilentlyContinue)) {
    $ofProgram = [System.Windows.Automation.PropertyCondition]::new(
      [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $process.Id)
    foreach ($window in $root.FindAll([System.Windows.Automation.TreeScope]::Children, $ofProgram)) {
      $found = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $byName)
      if ($found -and $found.Current.IsEnabled) { return $found }
    }
  }
}
function Invoke-Button([string]$name, [string]$program = 'Agenteca') {
  $script:button = $null
  Wait-Until "the button '$name'" { $script:button = Find-Button $program $name; [bool]$script:button }
  Save-Screen ($name.ToLower() -replace '\W+', '-')
  $script:button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  Write-Host "✓ pressed '$name'"
}
function Install-Old([string]$data) {
  Start-Process $Installer -ArgumentList '/S', '/currentuser' -Wait
  $script:old = Get-Version
  if (-not $old -or $old -eq $Expected) { throw "unexpected version before the update: $old" }
  Write-Host "installed: $old"
  $env:AGENTECA_USER_DATA = "$temp\$data"
  Start-Process $exe
}
function Assert-Links {
  $command = (Get-Item -LiteralPath 'HKCU:\Software\Classes\agenteca\shell\open\command').GetValue('')
  if ($command -ne "`"$exe`" `"%1`"") { throw "the agenteca:// links were lost by the update: $command" }
}

Write-Output '== Update, and restart now'
Install-Old 'update-now'
Invoke-Button 'Update now'
Invoke-Button 'Restart now'
if ($Setup) {
  Start-Sleep 10
  if (Get-Process Agenteca-Setup -ErrorAction SilentlyContinue | Where-Object MainWindowTitle) {
    Write-Output 'the setup window opened: its buttons are pressed'
    Invoke-Button 'Next >' 'Agenteca-Setup'
    Invoke-Button 'Finish' 'Agenteca-Setup'
  }
}
Wait-Until "version $Expected" { (Get-Version) -eq $Expected } 180
Write-Output "✓ the version on the disk is $Expected"
Wait-Until 'the window of the new version' { Get-App | Where-Object MainWindowTitle } 120
Start-Sleep 5
Save-Screen 'restarted'
Assert-Links
Write-Output '✓ the new version opened by itself, and the links still open it'
Get-App | Stop-Process -Force
Wait-Until 'the end of the app' { -not (Get-App) } 30

if ($Later) {
  Write-Output '== Update, at the next launch'
  $uninstaller = Get-ChildItem (Split-Path $exe) -Filter 'Uninstall*.exe' | Select-Object -First 1
  Start-Process $uninstaller.FullName -ArgumentList '/S', '/currentuser' -Wait
  Wait-Until 'the uninstallation' { -not (Test-Path $exe) } 60
  Install-Old 'update-later'
  Invoke-Button 'Update now'
  Invoke-Button 'At the next launch'
  Start-Sleep 5
  if ((Get-Version) -ne $old) { throw 'the update was installed while the app was running' }
  (Get-App | Where-Object MainWindowTitle | Select-Object -First 1).CloseMainWindow() | Out-Null
  Wait-Until "version $Expected once the app is closed" { (Get-Version) -eq $Expected } 180
  Assert-Links
  Start-Sleep 10
  if (Get-App) { throw 'the app opened again although it was closed' }
  Write-Output "✓ version $Expected is installed once the app is closed, and the app stays closed"
  Start-Process $exe
  Wait-Until 'the window of the new version' { Get-App | Where-Object MainWindowTitle } 60
  Get-App | Stop-Process -Force
}
