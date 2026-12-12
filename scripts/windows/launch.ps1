param(
    [switch]$Stop,
    [switch]$NoBrowser,
    [switch]$Silent
)

$ErrorActionPreference = 'Stop'

$TaskName = 'KokpitProServer'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$EntryPoint = Join-Path $RepoRoot 'dist\server.mjs'
$LogDir = Join-Path $RepoRoot '.kokpit\logs'
$PidFile = Join-Path $LogDir 'server.pid'
$ErrLog = Join-Path $LogDir 'server.err.log'
$EnvFile = Join-Path $RepoRoot '.env'

function Show-Popup {
    param(
        [string]$Message,
        [int]$Seconds = 0,
        [int]$Icon = 64
    )
    if ($Silent) { return }
    try {
        $shell = New-Object -ComObject WScript.Shell
        [void]$shell.Popup($Message, $Seconds, 'KokpitPro', $Icon)
    } catch {
        Write-Host $Message
    }
}

function Get-ConfiguredPort {
    if ($env:PORT) {
        $parsed = 0
        if ([int]::TryParse($env:PORT, [ref]$parsed) -and $parsed -gt 0 -and $parsed -le 65535) {
            return $parsed
        }
    }
    if (Test-Path -LiteralPath $EnvFile) {
        foreach ($rawLine in Get-Content -LiteralPath $EnvFile -Encoding UTF8) {
            $line = $rawLine.Trim()
            if (-not $line -or $line.StartsWith('#')) { continue }
            $eqIndex = $line.IndexOf('=')
            if ($eqIndex -lt 1) { continue }
            $key = $line.Substring(0, $eqIndex).Trim()
            if ($key -eq 'PORT') {
                $val = $line.Substring($eqIndex + 1).Trim().Trim('"', "'")
                $parsed = 0
                if ([int]::TryParse($val, [ref]$parsed) -and $parsed -gt 0 -and $parsed -le 65535) {
                    return $parsed
                }
            }
        }
    }
    return 4173
}

function Test-KokpitHealth {
    param([int]$Port)
    try {
        $req = [System.Net.HttpWebRequest]::Create("http://127.0.0.1:$Port/api/health")
        $req.Method = 'GET'
        $req.Timeout = 2000
        $req.Proxy = $null
        $res = $req.GetResponse()
        try {
            $reader = New-Object System.IO.StreamReader($res.GetResponseStream())
            $body = $reader.ReadToEnd()
            $reader.Close()
            $json = $body | ConvertFrom-Json
            return [bool]$json.ok
        } finally {
            $res.Close()
        }
    } catch {
        return $false
    }
}

function Get-TrackedProcess {
    if (-not (Test-Path -LiteralPath $PidFile)) { return $null }
    $raw = (Get-Content -LiteralPath $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if (-not $raw) { return $null }
    $trackedPid = 0
    if (-not [int]::TryParse($raw.Trim(), [ref]$trackedPid)) { return $null }
    $proc = Get-Process -Id $trackedPid -ErrorAction SilentlyContinue
    if (-not $proc -or $proc.ProcessName -ne 'node') { return $null }

    # PIDs can be reused. Only stop the node process launched for this exact
    # checkout and entry point, including the quotes around the absolute path.
    $expectedEntry = '"' + [System.IO.Path]::GetFullPath($EntryPoint) + '"'
    $command = Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $trackedPid" -ErrorAction SilentlyContinue
    if (-not $command -or -not $command.CommandLine -or
        $command.CommandLine.IndexOf($expectedEntry, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
        return $null
    }
    return $proc
}

if ($Stop) {
    $wasRunning = $false
    try {
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        if ($task -and $task.State -eq 'Running') {
            Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
            $wasRunning = $true
        }
    } catch {
        # Ignore when ScheduledTasks is unavailable.
    }
    $proc = Get-TrackedProcess
    if ($proc) {
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
        $wasRunning = $true
    }
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
    if ($wasRunning) {
        Show-Popup -Message 'KokpitPro arka plan sunucusu durduruldu.' -Seconds 2 -Icon 64
    } else {
        Show-Popup -Message 'KokpitPro zaten calismiyordu.' -Seconds 2 -Icon 64
    }
    exit 0
}

$Port = Get-ConfiguredPort
$AppUrl = "http://127.0.0.1:$Port/arayuz-onizleme.html"

if (Test-KokpitHealth -Port $Port) {
    if (-not $NoBrowser) {
        Start-Process $AppUrl
    }
    exit 0
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Show-Popup -Message 'Node.js bulunamadi. Lutfen Node.js 20+ kurup tekrar deneyin.' -Seconds 0 -Icon 16
    exit 1
}

if (-not (Test-Path -LiteralPath $EntryPoint)) {
    Push-Location $RepoRoot
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) {
            Show-Popup -Message "Uretim derlemesi (npm run build) basarisiz oldu (kod: $LASTEXITCODE)." -Seconds 0 -Icon 16
            exit 1
        }
    } finally {
        Pop-Location
    }
}

$psExe = (Get-Command powershell.exe -ErrorAction SilentlyContinue).Source
if (-not $psExe) { $psExe = (Get-Command pwsh -ErrorAction Stop).Source }

Start-Process -FilePath $psExe `
    -ArgumentList @('-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', 'scripts\windows\run-service.ps1') `
    -WorkingDirectory $RepoRoot `
    -WindowStyle Hidden

$deadline = (Get-Date).AddSeconds(20)
$ready = $false
while ((Get-Date) -lt $deadline) {
    if (Test-KokpitHealth -Port $Port) {
        $ready = $true
        break
    }
    Start-Sleep -Milliseconds 250
}

if (-not $ready) {
    $detail = ''
    if (Test-Path -LiteralPath $ErrLog) {
        $tail = (Get-Content -LiteralPath $ErrLog -Tail 5 -ErrorAction SilentlyContinue) -join "`n"
        if ($tail) { $detail = "`n`nSon hata:`n$tail" }
    }
    Show-Popup -Message "KokpitPro 20 saniye icinde hazir olmadi.`nLog: $ErrLog$detail" -Seconds 0 -Icon 16
    exit 1
}

if (-not $NoBrowser) {
    Start-Process $AppUrl
}
exit 0
