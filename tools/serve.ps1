# Local static server for this folder's parent (the app). Listens on localhost only.
# -AllowSave lets tools/build.html write routes, rests, relief, lines-*, back-* and spot-* .json files in data\,
# and the generated pages: index.html, q\*.html and sitemap.xml (no other files).
param([int]$Port = 5179, [switch]$AllowSave)
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png' }
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Output "Serving $root at http://localhost:$Port/"
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  try {
    $req = $ctx.Request
    $rel = [Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/')
    if ($req.HttpMethod -eq 'POST') {
      # The custom header forces a CORS preflight, so other sites cannot post here.
      $to = $null
      if ($rel -cmatch '^__save/(?:routes|rests|relief|lines-[a-z]+|back-[a-z]+|spot-[a-z]+)\.json\z') { $to = 'data\' + $rel.Substring(7) }
      elseif ($rel -cmatch '^__save/(?:index\.html|q/[a-z-]+\.html|sitemap\.xml)\z') { $to = $rel.Substring(7).Replace('/', '\') }
      if ($AllowSave -and $to -and $req.Headers['X-Local-Save'] -eq '1') {
        $path = Join-Path $root $to
        $dir = Split-Path $path -Parent
        if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
        $out = [IO.File]::Create($path)
        try { $req.InputStream.CopyTo($out) } finally { $out.Close() }
        $ctx.Response.StatusCode = 204
      } else { $ctx.Response.StatusCode = 403 }
      continue
    }
    if (-not $rel) { $rel = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $rel))
    $hidden = $file.Substring([Math]::Min($root.Length, $file.Length)) -match '\\\.'
    if (-not $hidden -and $file.StartsWith($root + '\') -and (Test-Path -LiteralPath $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $type = $types[[IO.Path]::GetExtension($file).ToLower()]
      if (-not $type) { $type = 'application/octet-stream' }
      $ctx.Response.ContentType = $type
      $ctx.Response.Headers.Add('Cache-Control', 'no-store')
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $ctx.Response.StatusCode = 404 }
  } catch { Write-Output "error: $_" } finally { try { $ctx.Response.Close() } catch {} }
}
