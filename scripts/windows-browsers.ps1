# Tries the link "Open in the app" of the site in a real browser of a Windows machine, with the mouse:
# without the app (the page must say so), once it is installed, then while it is already open.
# Used by windows-browsers.yml; meant for a throwaway machine.
#   scripts/windows-browsers.ps1 -Browser edge -Installer dl\Agenteca-Setup.exe -Out browsers
param(
  [Parameter(Mandatory)][ValidateSet('edge', 'chrome', 'firefox')][string]$Browser,
  [Parameter(Mandatory)][string]$Installer,
  [Parameter(Mandatory)][string]$Out,
  [string]$Page = 'https://agenteca.org/packages/104?lang=en#install-app',
  [string]$Extension = 'Read these KYC documents' # said on its page only, not in the list
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$temp = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$env:DO_NOT_TRACK = '1'
$env:AGENTECA_NO_UPDATE_CHECK = '1'
$env:AGENTECA_USER_DATA = "$temp\agenteca-data"
. "$PSScriptRoot\windows-ui.ps1"
trap { Save-Screen 'failure'; break }

$linkText = 'Open in the app'
$missing = '^\s*Nothing opened\?'
# The program of each browser, and the button of its question before it opens another program.
$program, $path, $answer = switch ($Browser) {
  'edge' { 'msedge', "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", 'Open' }
  'chrome' { 'chrome', "$env:ProgramFiles\Google\Chrome\Application\chrome.exe", 'Open Agenteca' }
  'firefox' { 'firefox', "$env:ProgramFiles\Mozilla Firefox\firefox.exe", 'Open Link' }
}
$userData = "$temp\$Browser-profile"
New-Item -ItemType Directory -Force $userData | Out-Null
if ($Browser -eq 'firefox') {
  # No welcome pages, and the page readable by this script.
  @'
user_pref("browser.aboutwelcome.enabled", false);
user_pref("browser.preonboarding.enabled", false);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("termsofuse.bypassNotification", true);
user_pref("accessibility.uia.enable", 1);
'@ | Set-Content "$userData\user.js"
  $arguments = '-no-remote', '-profile', "`"$userData`"", '-new-window', $Page
} else {
  $arguments = "--user-data-dir=`"$userData`"", '--no-first-run', '--no-default-browser-check',
  '--force-renderer-accessibility', '--start-maximized', $Page
}

# What went wrong, said at the end: each step is tried even when another one failed.
$problems = [System.Collections.Generic.List[string]]::new()
function Assert-That([string]$what, [bool]$ok) {
  if ($ok) { Write-Host "✓ $what" } else { Write-Host "✗ $what"; $problems.Add($what) }
}
function Test-Soon([scriptblock]$condition, [int]$seconds) {
  for ($end = (Get-Date).AddSeconds($seconds); (Get-Date) -lt $end; Start-Sleep -Milliseconds 300) {
    try { if (& $condition) { return $true } } catch { Write-Verbose "$_" }
  }
  return $false
}
function Invoke-Link {
  $script:link = $null
  # While the page loads, its elements can be replaced: the link must still be there once scrolled to.
  Wait-Until "the link '$linkText' in $Browser" {
    $script:link = Find-Button $program $linkText
    if (-not $link) { return $false }
    $pattern = $null
    if ($link.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern, [ref]$pattern)) {
      $pattern.ScrollIntoView()
    }
    Start-Sleep 1
    $link.Current.BoundingRectangle.Width -gt 0
  } 90
  Invoke-Click $link
}
# Answers the question of the browser with the mouse, then looks at the app and at the page.
function Open-App([string]$name) {
  Invoke-Link
  $script:question = $null
  $asked = Test-Soon { $script:question = Find-Button $program $answer; [bool]$script:question } 15
  Save-Screen "$name-question"
  Assert-That "$name`: the browser asks before it opens the app" $asked
  if ($asked) {
    # Browsers ignore a click that comes too soon after their question.
    Start-Sleep 2
    Invoke-Click $question
  }
  $clock = [System.Diagnostics.Stopwatch]::StartNew()
  $opened = Test-Soon { (Get-Front) -eq 'Agenteca' } 60
  Assert-That "$name`: the app is in front ($([int]$clock.ElapsedMilliseconds) ms after the answer)" $opened
  Assert-That "$name`: the app shows the extension of the page" (Test-Soon { Test-Text 'Agenteca' $Extension } 60)
  Save-Screen "$name-app"
  Start-Sleep 6
  Switch-To $program
  Wait-Until 'the browser in front again' { (Get-Front) -eq $program } 15
  Start-Sleep 1
  Save-Screen "$name-page"
  Assert-That "$name`: the page does not say that nothing opened" (-not (Test-Text $program $missing))
}

Write-Output "== $Browser $((Get-Item $path).VersionInfo.ProductVersion), without the app"
Start-Process $path -ArgumentList $arguments
Invoke-Link
Assert-That 'without the app: the page says that nothing opened' (Test-Soon { Test-Text $program $missing } 20)
Save-Screen 'without-the-app'

Write-Output '== Once the app is installed'
Start-Process $Installer -ArgumentList '/S', '/currentuser' -Wait
Open-App 'first'

Write-Output '== While the app is open'
Open-App 'again'
Assert-That 'the app is still open once' (@(Get-Process Agenteca | Where-Object MainWindowTitle).Count -eq 1)

Get-Process Agenteca, $program -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($problems.Count -gt 0) { throw "$($problems.Count) problem(s): $($problems -join '; ')" }
