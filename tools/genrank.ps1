# Fetches this week's AI answers from the GenRank API and writes data\genrank.json.
# The key is GENRANK_API_KEY, from the environment or from the .env file (not committed). It is never printed.
# Full responses are kept in .cache\genrank\<week>\ (not committed), so a week is fetched only once.
# On any failure the existing data\genrank.json is left as it is and the exit code is 1.
param([string]$Base = 'https://www.genrank.com/api/v2', [string]$Out, [string]$Cache, [string]$EnvFile, [double]$Pause = 2.2)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if (-not $Out) { $Out = Join-Path (Join-Path $root 'data') 'genrank.json' }
if (-not $EnvFile) { $EnvFile = Join-Path $root '.env' }
if (-not $Cache) { $Cache = Join-Path (Join-Path $root '.cache') 'genrank' }
$utf8 = New-Object Text.UTF8Encoding $false

function Get-Api([string]$Path) {
  for ($try = 1; ; $try++) {
    Start-Sleep -Milliseconds ([int]($Pause * 1000))
    try {
      $r = Invoke-WebRequest -Uri ($Base + $Path) -Headers @{ Authorization = "Bearer $key" } -UseBasicParsing -TimeoutSec 30
      return $utf8.GetString($r.RawContentStream.ToArray())
    } catch {
      $code = 0
      if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
      if ($code -eq 401 -or $code -eq 403) { throw "GenRank refused the key (HTTP $code). Check GENRANK_API_KEY." }
      if ($code -eq 404) { throw "Not found: $Path" }
      if ($try -ge 3) { throw "GenRank request failed (HTTP $code): $Path" }
      if ($code -eq 429) { Start-Sleep -Seconds 60 } else { Start-Sleep -Seconds 5 }
    }
  }
}

try {
  $key = $env:GENRANK_API_KEY
  if (-not $key -and (Test-Path -LiteralPath $EnvFile)) {
    foreach ($line in [IO.File]::ReadAllLines($EnvFile)) {
      if ($line -match '^\s*GENRANK_API_KEY\s*=\s*(.*?)\s*$') { $key = $Matches[1].Trim('"', "'") }
    }
  }
  if (-not $key) { throw 'GENRANK_API_KEY is empty. Put it in the .env file.' }
  $conf = $utf8.GetString([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'genrank-places.json'))) | ConvertFrom-Json

  $runs = (Get-Api '/runs?language=ko&scope=national&weeks=4' | ConvertFrom-Json).runs
  $week = $runs | Where-Object { $_.status -eq 'completed' } | ForEach-Object { ([string]$_.week_start).Substring(0, 10) } | Sort-Object | Select-Object -Last 1
  if (-not $week) { throw 'No completed week yet.' }
  $dir = Join-Path $Cache $week
  [IO.Directory]::CreateDirectory($dir) | Out-Null

  $places = [ordered]@{}
  $words = [ordered]@{ total = 0; drowsy = 0; sick = 0; ship = 0 }
  foreach ($q in $conf.questions) {
    $file = Join-Path $dir ($q.slug + '.json')
    if (Test-Path -LiteralPath $file) { $json = $utf8.GetString([IO.File]::ReadAllBytes($file)) }
    else { $json = Get-Api ('/questions/' + $q.slug + '/results?language=ko&week=' + $week) }
    $res = $json | ConvertFrom-Json
    if (([string]$res.week_start).Substring(0, 10) -ne $week) { throw "Wrong week returned for $($q.slug)" }
    $texts = @($res.responses | Where-Object { $_.status -eq 'ok' -and $_.response_text } | ForEach-Object { [string]$_.response_text })
    if (-not $texts.Count) { throw "No answers for $($q.slug)" }
    if (-not (Test-Path -LiteralPath $file)) { [IO.File]::WriteAllText($file, $json, $utf8) }
    if ($res.question.status -eq 'retired') { Write-Output "note: $($q.slug) is retired, replaced by $($res.question.replaced_by)" }

    foreach ($p in $q.places.PSObject.Properties) {
      $places[$p.Name] = [ordered]@{ slug = $q.slug; title = [string]$res.question.text; n = @($texts | Where-Object { $_ -match $p.Value }).Count; total = $texts.Count }
    }
    $words.total += $texts.Count
    $words.drowsy += @($texts | Where-Object { $_ -match $conf.drowsy }).Count
    $words.sick += @($texts | Where-Object { $_ -match $conf.sick }).Count
    # answers that mention motion sickness only next to a boat
    $words.ship += @($texts | Where-Object { $_ -match $conf.sick -and ($_ -replace $conf.ship, '') -notmatch $conf.sick }).Count
    Write-Output "$($q.slug): $($texts.Count) answers"
  }

  $data = [ordered]@{ week = $week; by = 'api'; words = $words; places = $places }
  $tmp = $Out + '.tmp'
  [IO.File]::WriteAllText($tmp, ($data | ConvertTo-Json -Depth 5), $utf8)
  Move-Item -LiteralPath $tmp -Destination $Out -Force
  Write-Output "saved week $week, $($places.Count) places, $($words.total) answers"
} catch {
  Write-Output "failed: $($_.Exception.Message)"
  Write-Output 'data/genrank.json was not changed.'
  exit 1
}
