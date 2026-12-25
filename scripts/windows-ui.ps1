# What the Windows tests share: the screen, and the buttons of the programs found by their name, as a
# person would. The script that loads it sets $Out, the folder of the screenshots.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type -Namespace Agenteca -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, System.UIntPtr extra);
[DllImport("user32.dll")] public static extern System.IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(System.IntPtr window, out uint process);
[DllImport("user32.dll")] public static extern void SwitchToThisWindow(System.IntPtr window, bool altTab);
'@

function Save-Screen([string]$name) {
  $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $image = [System.Drawing.Bitmap]::new($area.Width, $area.Height)
  [System.Drawing.Graphics]::FromImage($image).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
  $image.Save("$Out\$name.png")
}
function Wait-Until([string]$what, [scriptblock]$condition, [int]$seconds = 120) {
  $trouble = $null
  for ($end = (Get-Date).AddSeconds($seconds); (Get-Date) -lt $end; Start-Sleep -Milliseconds 500) {
    # A window that closes while it is read is not an error.
    try { if (& $condition) { return } } catch { $trouble = $_ }
  }
  Save-Screen 'failure'
  if ($trouble) { Write-Host "last error: $trouble" }
  Get-Process | Where-Object MainWindowTitle | Format-Table Name, MainWindowTitle | Out-String | Write-Host
  throw "${what}: not seen after $seconds s"
}
# The windows of a program.
function Get-Window([string]$program) {
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  foreach ($process in @(Get-Process $program -ErrorAction SilentlyContinue)) {
    $ofProgram = [System.Windows.Automation.PropertyCondition]::new(
      [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $process.Id)
    $root.FindAll([System.Windows.Automation.TreeScope]::Children, $ofProgram)
  }
}
# The button of a program that has this name and can be pressed, wherever it is shown.
function Find-Button([string]$program, [string]$name) {
  $byName = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, $name)
  foreach ($window in @(Get-Window $program)) {
    foreach ($found in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $byName)) {
      # What is not laid out yet, or hidden, has no size.
      if ($found.Current.IsEnabled -and $found.Current.BoundingRectangle.Width -gt 0) { return $found }
    }
  }
}
# True when a text of the windows of a program matches the pattern. Firefox gives the texts of a page
# only in the raw view.
function Test-Text([string]$program, [string]$pattern) {
  $request = [System.Windows.Automation.CacheRequest]::new()
  $request.TreeFilter = [System.Windows.Automation.Automation]::RawViewCondition
  $request.Add([System.Windows.Automation.AutomationElement]::NameProperty)
  $request.Add([System.Windows.Automation.AutomationElement]::IsOffscreenProperty)
  $active = $request.Activate()
  try {
    foreach ($window in @(Get-Window $program)) {
      foreach ($element in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
        if ($element.Cached.Name -match $pattern) {
          if (-not $element.Cached.IsOffscreen) { return $true }
          Write-Verbose "out of the screen: $($element.Cached.Name)"
        }
      }
    }
  } finally { $active.Dispose() }
  return $false
}
# Clicks with the mouse in the middle of an element.
function Invoke-Click($element) {
  $box = $element.Current.BoundingRectangle
  [Agenteca.Mouse]::SetCursorPos([int]($box.X + $box.Width / 2), [int]($box.Y + $box.Height / 2)) | Out-Null
  Start-Sleep -Milliseconds 300
  [Agenteca.Mouse]::mouse_event(2, 0, 0, 0, [System.UIntPtr]::Zero)
  Start-Sleep -Milliseconds 80
  [Agenteca.Mouse]::mouse_event(4, 0, 0, 0, [System.UIntPtr]::Zero)
}
# Brings a program in front, as Alt+Tab does.
function Switch-To([string]$program) {
  $process = Get-Process $program | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
  [Agenteca.Mouse]::SwitchToThisWindow($process.MainWindowHandle, $true)
}
# The name of the program that has the focus.
function Get-Front {
  $id = [uint32]0
  [Agenteca.Mouse]::GetWindowThreadProcessId([Agenteca.Mouse]::GetForegroundWindow(), [ref]$id) | Out-Null
  (Get-Process -Id $id -ErrorAction SilentlyContinue).Name
}
function Invoke-Button([string]$name, [string]$program = 'Agenteca') {
  $script:button = $null
  Wait-Until "the button '$name'" { $script:button = Find-Button $program $name; [bool]$script:button }
  Save-Screen ($name.ToLower() -replace '\W+', '-')
  $script:button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
  Write-Host "✓ pressed '$name'"
}
