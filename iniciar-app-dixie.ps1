param(
    [int]$Port = 8080,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$RootDir = [System.IO.Path]::GetFullPath($PSScriptRoot)

$MimeTypes = @{
    '.html'        = 'text/html; charset=utf-8'
    '.css'         = 'text/css; charset=utf-8'
    '.js'          = 'application/javascript; charset=utf-8'
    '.json'        = 'application/json; charset=utf-8'
    '.webmanifest' = 'application/manifest+json; charset=utf-8'
    '.svg'         = 'image/svg+xml'
    '.png'         = 'image/png'
    '.jpg'         = 'image/jpeg'
    '.jpeg'        = 'image/jpeg'
    '.ico'         = 'image/x-icon'
}

$CandidatePorts = @($Port, 8089, 8081, 5500, 5501) | Select-Object -Unique
$Listener = $null
$BoundPort = $null

foreach ($p in $CandidatePorts) {
    try {
        $tryListener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $p)
        $tryListener.Start()
        $Listener = $tryListener
        $BoundPort = $p
        break
    } catch {
        # Try next available port if blocked or in use
    }
}

if (-not $Listener) {
    throw "No se pudo abrir ningún puerto local ($($CandidatePorts -join ', '))."
}

$Url = "http://127.0.0.1:$BoundPort/"
Write-Host "==========================================" -ForegroundColor Cyan
Write-Host "  App-Dixie servidor local activo" -ForegroundColor Green
Write-Host "  URL: $Url" -ForegroundColor White
Write-Host "  Pulsa Ctrl+C para detener" -ForegroundColor Yellow
Write-Host "==========================================" -ForegroundColor Cyan

if (-not $NoBrowser) {
    Start-Process $Url
}

try {
    while ($true) {
        $Client = $Listener.AcceptTcpClient()
        try {
            $Stream = $Client.GetStream()
            $Stream.ReadTimeout = 5000
            $Reader = [System.IO.StreamReader]::new($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)

            $RequestLine = $Reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($RequestLine)) {
                $Client.Close()
                continue
            }

            while ($true) {
                $Line = $Reader.ReadLine()
                if ([string]::IsNullOrEmpty($Line)) { break }
            }

            $Parts = $RequestLine.Split(' ')
            $RawTarget = if ($Parts.Length -ge 2) { $Parts[1] } else { '/' }
            $CleanPath = ($RawTarget -split '\?')[0]
            $CleanPath = [System.Uri]::UnescapeDataString($CleanPath)
            if ($CleanPath -eq '/') { $CleanPath = '/index.html' }

            $RelPath = $CleanPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $CandidatePath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($RootDir, $RelPath))

            if (-not $CandidatePath.StartsWith($RootDir, [System.StringComparison]::OrdinalIgnoreCase) -or
                -not (Test-Path -LiteralPath $CandidatePath -PathType Leaf)) {
                $NotFoundBody = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
                $Header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($NotFoundBody.Length)`r`nConnection: close`r`n`r`n"
                $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
                $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
                $Stream.Write($NotFoundBody, 0, $NotFoundBody.Length)
            } else {
                $Ext = [System.IO.Path]::GetExtension($CandidatePath).ToLowerInvariant()
                $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { 'application/octet-stream' }
                $BodyBytes = [System.IO.File]::ReadAllBytes($CandidatePath)
                $Header = "HTTP/1.1 200 OK`r`nContent-Type: $ContentType`r`nContent-Length: $($BodyBytes.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
                $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
                $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
                $Stream.Write($BodyBytes, 0, $BodyBytes.Length)
            }
            $Stream.Flush()
        } catch {
            # Ignore single malformed client connection
        } finally {
            $Client.Close()
        }
    }
} finally {
    $Listener.Stop()
}
