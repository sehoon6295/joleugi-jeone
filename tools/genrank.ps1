# Fetches this week's AI answers from the GenRank API and writes data\genrank.json.
# The key is GENRANK_API_KEY, from the environment or from the .env file (not committed). It is never printed.
# Full responses are kept in .cache\genrank\<week>\ (not committed), so a week is fetched only once.
# Places, questions and word patterns are in tools\places.json.
# On any failure the existing data\genrank.json is left as it is and the exit code is 1.
param([string]$Base = 'https://www.genrank.com/api/v2', [string]$Out, [string]$Cache, [string]$EnvFile, [double]$Pause = 2.2)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$root = Split-Path $PSScriptRoot -Parent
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
  $conf = $utf8.GetString([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'places.json'))) | ConvertFrom-Json

  $runs = (Get-Api '/runs?language=ko&scope=national&weeks=4' | ConvertFrom-Json).runs
  $week = $runs | Where-Object { $_.status -eq 'completed' } | ForEach-Object { ([string]$_.week_start).Substring(0, 10) } | Sort-Object | Select-Object -Last 1
  if (-not $week) { throw 'No completed week yet.' }
  $dir = Join-Path $Cache $week
  [IO.Directory]::CreateDirectory($dir) | Out-Null

  $found = @{}; $sum = @{}; $together = [ordered]@{}
  $seen = New-Object 'Collections.Generic.Dictionary[string,int]'
  $words = [ordered]@{ total = 0; drowsy = 0; sick = 0; ship = 0 }
  foreach ($prop in $conf.questions.PSObject.Properties) {
    $slug = $prop.Name
    $file = Join-Path $dir ($slug + '.json')
    if (Test-Path -LiteralPath $file) { $json = $utf8.GetString([IO.File]::ReadAllBytes($file)) }
    else { $json = Get-Api ('/questions/' + $slug + '/results?language=ko&week=' + $week) }
    $res = $json | ConvertFrom-Json
    if (([string]$res.week_start).Substring(0, 10) -ne $week) { throw "Wrong week returned for $slug" }
    $answers = @($res.responses | Where-Object { $_.status -eq 'ok' -and $_.response_text })
    if (-not $answers.Count) { throw "No answers for $slug" }
    if (-not (Test-Path -LiteralPath $file)) { [IO.File]::WriteAllText($file, $json, $utf8) }
    if ($res.question.status -eq 'retired') { Write-Output "note: $slug is retired, replaced by $($res.question.replaced_by)" }

    # Each answer counts once per place, by the names GenRank extracted as recommendations.
    foreach ($a in $answers) {
      foreach ($e in @($a.entities | ForEach-Object { [string]$_.slug } | Select-Object -Unique)) { if ($e) { if ($seen.ContainsKey($e)) { $seen[$e]++ } else { $seen[$e] = 1 } } }
    }
    foreach ($p in $conf.places.PSObject.Properties) {
      $names = @($p.Value.e); $n = 0
      foreach ($a in $answers) { if (@($a.entities | Where-Object { $names -ccontains [string]$_.slug }).Count) { $n++ } }
      if (-not $n) { continue }
      $sum[$p.Name] = $n + [int]$sum[$p.Name]
      if (-not $found[$p.Name] -or $n -gt $found[$p.Name].n) {
        # The GenRank page of this place: the name used most often in these answers.
        $used = @($answers | ForEach-Object { $_.entities } | ForEach-Object { [string]$_.slug } | Where-Object { $names -ccontains $_ })
        $e = $names | Sort-Object @{ Expression = { $x = $_; @($used | Where-Object { $_ -ceq $x }).Count }; Descending = $true }, @{ Expression = { [array]::IndexOf($names, $_) } } | Select-Object -First 1
        $found[$p.Name] = [ordered]@{ slug = $slug; group = [string]$prop.Value; title = [string]$res.question.text; n = $n; total = $answers.Count; e = [string]$e }
      }
    }
    # Which places each single answer recommended together.
    $sets = New-Object Collections.ArrayList
    foreach ($a in $answers) {
      $slugs = @($a.entities | ForEach-Object { [string]$_.slug })
      $ids = @($conf.places.PSObject.Properties | Where-Object { @($_.Value.e | Where-Object { $slugs -ccontains $_ }).Count } | ForEach-Object { $_.Name })
      [void]$sets.Add($ids)
    }
    $counts = [ordered]@{}
    foreach ($ids in $sets) { foreach ($id in $ids) { $counts[$id] = 1 + [int]$counts[$id] } }
    $together[$slug] = @{ title = [string]$res.question.text; total = $answers.Count; sets = $sets; counts = $counts }
    $texts = @($answers | ForEach-Object { [string]$_.response_text })
    $words.total += $texts.Count
    $words.drowsy += @($texts | Where-Object { $_ -match $conf.drowsy }).Count
    $words.sick += @($texts | Where-Object { $_ -match $conf.sick }).Count
    # answers that mention motion sickness only next to a boat
    $words.ship += @($texts | Where-Object { $_ -match $conf.sick -and ($_ -replace $conf.ship, '') -notmatch $conf.sick }).Count
    Write-Output "${slug}: $($texts.Count) answers"
  }

  # Keep places that at least two answers recommended, grouped by question, most recommended first.
  $places = [ordered]@{}
  foreach ($prop in $conf.questions.PSObject.Properties) {
    $ids = @($found.Keys | Where-Object { $sum[$_] -ge 2 -and $found[$_].slug -eq $prop.Name } | Sort-Object @{ Expression = { $found[$_].n }; Descending = $true }, @{ Expression = { $_ } })
    foreach ($id in $ids) { $places[$id] = $found[$id] }
  }
  if (-not $places.Count) { throw 'No recommended places matched.' }

  $questions = [ordered]@{}
  foreach ($slug in $together.Keys) {
    $keep = New-Object Collections.ArrayList
    foreach ($ids in $together[$slug].sets) {
      $some = @($ids | Where-Object { $places.Contains($_) })
      if ($some.Count -ge 2) { [void]$keep.Add($some) }
    }
    $n = [ordered]@{}
    foreach ($id in @($together[$slug].counts.Keys)) { if ($places.Contains($id)) { $n[$id] = $together[$slug].counts[$id] } }
    if ($n.Count) { $questions[$slug] = [ordered]@{ title = $together[$slug].title; total = $together[$slug].total; counts = $n; together = $keep } }
  }

  $known = @($conf.places.PSObject.Properties | ForEach-Object { $_.Value.e }) + @($conf.skip.PSObject.Properties | ForEach-Object { $_.Value })
  $new = @($seen.Keys | Where-Object { $seen[$_] -ge 2 -and $known -cnotcontains $_ } | Sort-Object)
  if ($new.Count) { Write-Output "new names, not in places.json yet: $($new -join ', ')" }
  $gone = @($conf.places.PSObject.Properties | Where-Object { -not $places.Contains($_.Name) } | ForEach-Object { $_.Name })
  if ($gone.Count) { Write-Output "not recommended this week: $($gone -join ', ')" }

  $data = [ordered]@{ week = $week; by = 'api'; words = $words; places = $places; questions = $questions }
  $tmp = $Out + '.tmp'
  [IO.File]::WriteAllText($tmp, ($data | ConvertTo-Json -Depth 6 -Compress), $utf8)
  Move-Item -LiteralPath $tmp -Destination $Out -Force
  Write-Output "saved week $week, $($places.Count) places, $($words.total) answers"
} catch {
  Write-Output "failed: $($_.Exception.Message)"
  Write-Output 'data/genrank.json was not changed.'
  exit 1
}
