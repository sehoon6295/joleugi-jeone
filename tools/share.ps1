# Draws the link preview images (og\*.png) by opening tools/share.html in a hidden Chrome or Edge.
# Run after pages() or pages-node.cjs. Uses its own local server and a throwaway browser profile.
param([int]$Port = 5187)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$browser = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { Write-Output 'error: Chrome or Edge is needed'; exit 1 }
$tmp = Join-Path ([IO.Path]::GetTempPath()) ('share-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
$server = $null; $page = $null
try {
  $server = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSScriptRoot\serve.ps1`" -Port $Port"
  $url = "http://localhost:$Port/tools/share.html"
  for ($i = 0; ; $i++) {
    try { Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 5 | Out-Null; break }
    catch { if ($i -ge 40 -or $server.HasExited) { throw 'the local server did not start' }; Start-Sleep -Milliseconds 250 }
  }
  $page = Start-Process $browser -PassThru -RedirectStandardOutput "$tmp\dom.html" -RedirectStandardError "$tmp\err.txt" -ArgumentList "--headless=new --disable-gpu --no-first-run --user-data-dir=`"$tmp\profile`" --virtual-time-budget=20000 --dump-dom $url"
  if (-not $page.WaitForExit(90000)) { throw 'the browser took too long' }
  $page.WaitForExit()
  # The browser's helper processes can hold the file for a moment after it exits
  for ($i = 0; ; $i++) {
    try { $dom = [IO.File]::ReadAllText("$tmp\dom.html"); break }
    catch { if ($i -ge 40) { throw }; Start-Sleep -Milliseconds 250 }
  }
  if ($dom -match 'data-error="([^"]*)"') { throw "drawing failed: $($Matches[1])" }
  $found = [regex]::Matches($dom, '<img id="([a-z-]+)" src="data:image/png;base64,([A-Za-z0-9+/=]+)"')
  if ($dom -notmatch 'data-done="(\d+)"' -or [int]$Matches[1] -ne $found.Count) { throw 'drawing did not finish' }
  $dir = Join-Path $root 'og'
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
  foreach ($m in $found) { [IO.File]::WriteAllBytes((Join-Path $dir ($m.Groups[1].Value + '.png')), [Convert]::FromBase64String($m.Groups[2].Value)) }
  Write-Output "$($found.Count) share images written"
  $code = 0
} catch { Write-Output "error: $($_.Exception.Message)"; $code = 1 }
finally {
  foreach ($p in $page, $server) { if ($p -and -not $p.HasExited) { try { $p.Kill() } catch {} } }
  Start-Sleep -Milliseconds 300
  try { Remove-Item -LiteralPath $tmp -Recurse -Force -Confirm:$false -ErrorAction Stop } catch {}
}
exit $code
