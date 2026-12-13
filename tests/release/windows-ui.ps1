# Use Windows PowerShell's built-in .NET UI Automation against the installed
# application. This keeps browser debugging disabled on the release build.
param([Parameter(Mandatory=$true)][string]$Binary)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:RUNNER_TEMP 'pentim-webview'
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--force-renderer-accessibility'
$app = Start-Process -FilePath $Binary -PassThru
$desktop = [System.Windows.Automation.AutomationElement]::RootElement
$children = [System.Windows.Automation.TreeScope]::Children
$descendants = [System.Windows.Automation.TreeScope]::Descendants
$any = [System.Windows.Automation.Condition]::TrueCondition
$owned = [System.Windows.Automation.PropertyCondition]::new(
  [System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$app.Id)

function Get-PentimWindows {
  $desktop.FindAll($children, $owned) | Where-Object { $_.Current.Name -like '*Pentim*' }
}
function Wait-PentimElement([string]$Name, [int]$ExcludeWindow = 0) {
  $deadline = (Get-Date).AddSeconds(30)
  do {
    if ($app.HasExited) { throw "Pentim exited with code $($app.ExitCode)" }
    foreach ($window in (Get-PentimWindows)) {
      if ($window.Current.NativeWindowHandle -eq $ExcludeWindow) { continue }
      $items = $window.FindAll($descendants, $any)
      foreach ($item in $items) {
        if ($item.Current.Name -match $Name) {
          Write-Host "Found $Name in $($window.Current.Name)"
          return $item
        }
      }
    }
    Start-Sleep -Milliseconds 300
  } while ((Get-Date) -lt $deadline)
  foreach ($window in (Get-PentimWindows)) {
    Write-Host "Window $($window.Current.Name)"
    $window.FindAll($descendants, $any) | ForEach-Object { $_.Current.Name } |
      Where-Object { $_ } | Select-Object -First 45 | ForEach-Object { Write-Host $_ }
  }
  throw "No matching control in the installed application: $Name"
}
function Invoke-PentimButton($Button) {
  $pattern = $Button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
  $pattern.Invoke()
}
try {
  $sample = Wait-PentimElement '双稿校对'
  $main = (Get-PentimWindows | Select-Object -First 1).Current.NativeWindowHandle
  Invoke-PentimButton $sample
  Invoke-PentimButton (Wait-PentimElement '快速查看原件 · 左侧')
  # WebView2 can expose adjacent text runs as distinct UI Automation nodes.
  $null = Wait-PentimElement 'Ctrl\+' $main
  $null = Wait-PentimElement '滚轮缩放' $main
  $null = Wait-PentimElement '给开发者用的文件比较工具' $main
  $next = Wait-PentimElement '^B$' $main
  $toggle = $null
  if ($next.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$toggle)) {
    $toggle.Toggle()
  } else {
    Invoke-PentimButton $next
  }
  $null = Wait-PentimElement 'Mac 上的文件与版本比较工具' $main
  Invoke-PentimButton (Wait-PentimElement '^放大$' $main)
  $null = Wait-PentimElement '^125%$' $main
  $close = Wait-PentimElement '^关闭预览$' $main
  Invoke-PentimButton $close
  $deadline = (Get-Date).AddSeconds(10)
  while (@(Get-PentimWindows).Count -gt 1 -and (Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 250
  }
  if (@(Get-PentimWindows).Count -ne 1) { throw 'Preview did not close' }
  $null = Wait-PentimElement '快速查看原件 · 左侧'
  Write-Host 'Installed Windows app passed comparison, independent preview, version switch, zoom and close'
} finally {
  if (!$app.HasExited) { $app.Kill() }
}
