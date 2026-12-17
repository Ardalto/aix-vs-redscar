param(
  [int]$Port = 8082,
  [string]$Root = $PSScriptRoot,
  [switch]$OpenBrowser
)

$ErrorActionPreference = "Stop"

$mimeTypes = @{
  ".html"  = "text/html; charset=utf-8"
  ".css"   = "text/css; charset=utf-8"
  ".js"    = "application/javascript; charset=utf-8"
  ".mjs"   = "application/javascript; charset=utf-8"
  ".json"  = "application/json; charset=utf-8"
  ".png"   = "image/png"
  ".jpg"   = "image/jpeg"
  ".jpeg"  = "image/jpeg"
  ".gif"   = "image/gif"
  ".svg"   = "image/svg+xml"
  ".ico"   = "image/x-icon"
  ".ttf"   = "font/ttf"
  ".woff2" = "font/woff2"
  ".mp3"   = "audio/mpeg"
  ".ogg"   = "audio/ogg"
  ".wav"   = "audio/wav"
  ".txt"   = "text/plain; charset=utf-8"
}

function Get-LanIPv4Addresses {
  $ips = @()
  try {
    $ifaces = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
      Where-Object {
        $_.OperationalStatus -eq [System.Net.NetworkInformation.OperationalStatus]::Up -and
        $_.NetworkInterfaceType -ne [System.Net.NetworkInformation.NetworkInterfaceType]::Loopback -and
        $_.Description -notmatch "Hyper-V|WSL|VirtualBox|VMware|vEthernet|Loopback|Pseudo"
      }
    foreach ($ni in $ifaces) {
      foreach ($ua in $ni.GetIPProperties().UnicastAddresses) {
        if ($ua.Address.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork) {
          $ip = $ua.Address.IPAddressToString
          if ($ip -and -not $ip.StartsWith("127.") -and -not $ip.StartsWith("169.254.")) {
            $ips += $ip
          }
        }
      }
    }
  } catch {}
  return ($ips | Select-Object -Unique)
}

function Send-HttpResponse {
  param(
    [System.Net.Sockets.NetworkStream]$Stream,
    [int]$StatusCode,
    [string]$StatusText,
    [string]$ContentType,
    [byte[]]$Body,
    [string]$ExtraHeaders = "",
    [bool]$HeadOnly = $false
  )
  $len = if ($Body) { $Body.Length } else { 0 }
  $hdr = "HTTP/1.1 $StatusCode $StatusText`r`n" +
         "Content-Type: $ContentType`r`n" +
         "Content-Length: $len`r`n" +
         "Accept-Ranges: bytes`r`n" +
         "Cache-Control: no-cache`r`n" +
         "Access-Control-Allow-Origin: *`r`n" +
         "Connection: close`r`n" +
         $ExtraHeaders +
         "`r`n"
  $hdrBytes = [System.Text.Encoding]::ASCII.GetBytes($hdr)
  $Stream.Write($hdrBytes, 0, $hdrBytes.Length)
  if (-not $HeadOnly -and $Body -and $Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
  $Stream.Flush()
}

# Tenta abrir a porta solicitada em 0.0.0.0 (aceita PC e Celular na rede Wi-Fi sem precisar de Admin)
$listener = $null
$boundPort = $Port
for ($p = $Port; $p -lt ($Port + 20); $p++) {
  try {
    $tryListener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $p)
    $tryListener.Start()
    $listener = $tryListener
    $boundPort = $p
    break
  } catch {
    if ($tryListener) { try { $tryListener.Stop() } catch {} }
  }
}

if (-not $listener) {
  Write-Host "ERRO: Nenhuma porta livre encontrada entre $Port e $($Port + 19)." -ForegroundColor Red
  exit 1
}

$rootFull = [System.IO.Path]::GetFullPath($Root)
$lanIps = Get-LanIPv4Addresses

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "   PROJECT X BATTLE RUSH [BETA 3D] - SERVIDOR PC + CELULAR" -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  No computador:  http://localhost:$boundPort/" -ForegroundColor Green
if ($lanIps.Count -gt 0) {
  foreach ($ip in $lanIps) {
    Write-Host "  No celular:     http://${ip}:${boundPort}/" -ForegroundColor Magenta
  }
  Write-Host ""
  Write-Host "  DICA CELULAR: Conecte o celular na mesma rede Wi-Fi do PC" -ForegroundColor Gray
  Write-Host "  e abra o endereco acima no Chrome (Android) ou Safari (iOS)." -ForegroundColor Gray
  Write-Host "  Se o Firewall do Windows perguntar, clique em PERMITIR." -ForegroundColor Gray
} else {
  Write-Host "  (Nenhum IP Wi-Fi/LAN ativo detectado - modo local ativo)" -ForegroundColor DarkYellow
}
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Mantenha esta janela aberta enquanto joga (Ctrl+C fecha)." -ForegroundColor White
Write-Host ""

if ($OpenBrowser) {
  try { Start-Process "http://localhost:$boundPort/" } catch {}
}

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 3000
      $client.SendTimeout = 5000
      $stream = $client.GetStream()

      $buf = New-Object byte[] 8192
      $read = $stream.Read($buf, 0, $buf.Length)
      if ($read -le 0) { continue }

      $reqText = [System.Text.Encoding]::ASCII.GetString($buf, 0, $read)
      $lines = $reqText -split "`r`n"
      if ($lines.Count -lt 1) { continue }

      $parts = $lines[0].Split(" ")
      if ($parts.Count -lt 2) { continue }

      $method = $parts[0].ToUpperInvariant()
      $rawUrl = $parts[1]
      $headOnly = ($method -eq "HEAD")
      if ($method -ne "GET" -and -not $headOnly) {
        $b = [System.Text.Encoding]::UTF8.GetBytes("Method Not Allowed")
        Send-HttpResponse -Stream $stream -StatusCode 405 -StatusText "Method Not Allowed" -ContentType "text/plain" -Body $b
        continue
      }

      # Extrai apenas o caminho sem query string (?release etc.)
      $pathPart = ($rawUrl -split "\?", 2)[0]
      $rel = [Uri]::UnescapeDataString($pathPart.TrimStart('/'))
      if ([string]::IsNullOrWhiteSpace($rel)) { $rel = "index.html" }
      $safeRel = $rel -replace "/", "\"
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $rootFull $safeRel))

      if (-not $fullPath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $fullPath -PathType Leaf)) {
        $b = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $rel")
        Send-HttpResponse -Stream $stream -StatusCode 404 -StatusText "Not Found" -ContentType "text/plain; charset=utf-8" -Body $b -HeadOnly $headOnly
        continue
      }

      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $ctype = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }
      $allBytes = [System.IO.File]::ReadAllBytes($fullPath)

      # Suporte a Range (necessário para áudio MP3 funcionar perfeitamente em Safari iOS e Chrome Mobile)
      $rangeHeader = ($lines | Where-Object { $_ -match "^Range:\s*bytes=" } | Select-Object -First 1)
      if ($rangeHeader -and $rangeHeader -match "bytes=(\d*)-(\d*)") {
        $total = $allBytes.Length
        $start = if ($Matches[1] -ne "") { [int]$Matches[1] } else { 0 }
        $end = if ($Matches[2] -ne "") { [Math]::Min([int]$Matches[2], $total - 1) } else { $total - 1 }
        if ($start -ge 0 -and $start -le $end -and $end -lt $total) {
          $sliceLen = $end - $start + 1
          $slice = New-Object byte[] $sliceLen
          [System.Array]::Copy($allBytes, $start, $slice, 0, $sliceLen)
          $extra = "Content-Range: bytes $start-$end/$total`r`n"
          Send-HttpResponse -Stream $stream -StatusCode 206 -StatusText "Partial Content" -ContentType $ctype -Body $slice -ExtraHeaders $extra -HeadOnly $headOnly
          continue
        }
      }

      Send-HttpResponse -Stream $stream -StatusCode 200 -StatusText "OK" -ContentType $ctype -Body $allBytes -HeadOnly $headOnly
    } catch {
      # Ignora desconexões abruptas do cliente sem derrubar o servidor
    } finally {
      try { $client.Close() } catch {}
    }
  }
} finally {
  $listener.Stop()
}
