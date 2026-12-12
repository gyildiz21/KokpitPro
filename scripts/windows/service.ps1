param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('install', 'uninstall', 'start', 'stop', 'restart', 'status')]
    [string]$Action
)

$ErrorActionPreference = 'Stop'

$TaskName = 'KokpitProServer'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$RunnerScript = Join-Path $PSScriptRoot 'run-service.ps1'
$EntryPoint = Join-Path $RepoRoot 'dist\server.mjs'
$LogDir = Join-Path $RepoRoot '.kokpit\logs'
$PidFile = Join-Path $LogDir 'server.pid'
$EnvFile = Join-Path $RepoRoot '.env'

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

function Wait-KokpitReady {
    param([int]$Port, [int]$TimeoutSeconds = 10)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-KokpitHealth -Port $Port) { return $true }
        Start-Sleep -Milliseconds 300
    }
    return $false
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

function Stop-KokpitService {
    try {
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    } catch {
        # Ignore when task does not exist or ScheduledTasks is unavailable.
    }
    $proc = Get-TrackedProcess
    if ($proc) {
        Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
}

function Ensure-BuildExists {
    if (-not (Test-Path -LiteralPath $EntryPoint)) {
        Push-Location $RepoRoot
        try {
            & npm run build
            if ($LASTEXITCODE -ne 0) {
                throw "Production build failed with exit code $LASTEXITCODE."
            }
        } finally {
            Pop-Location
        }
    }
}

$Port = Get-ConfiguredPort

switch ($Action) {
    'install' {
        Ensure-BuildExists
        $psExe = (Get-Command powershell.exe -ErrorAction SilentlyContinue).Source
        if (-not $psExe) { $psExe = (Get-Command pwsh -ErrorAction Stop).Source }
        $taskArgs = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$RunnerScript`""
        $taskAction = New-ScheduledTaskAction -Execute $psExe -Argument $taskArgs -WorkingDirectory $RepoRoot
        $trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
        $settings = New-ScheduledTaskSettingsSet `
            -AllowStartIfOnBatteries `
            -DontStopIfGoingOnBatteries `
            -StartWhenAvailable `
            -ExecutionTimeLimit ([TimeSpan]::Zero) `
            -RestartCount 3 `
            -RestartInterval (New-TimeSpan -Minutes 1) `
            -MultipleInstances IgnoreNew

        Register-ScheduledTask `
            -TaskName $TaskName `
            -Action $taskAction `
            -Trigger $trigger `
            -Settings $settings `
            -Description 'KokpitPro local production server' `
            -Force | Out-Null

        Start-ScheduledTask -TaskName $TaskName
        if (Wait-KokpitReady -Port $Port -TimeoutSeconds 10) {
            Write-Host "KokpitPro service installed and running."
            Write-Host "URL: http://127.0.0.1:$Port/arayuz-onizleme.html"
        } else {
            Write-Warning "Service registered and started, but health check did not respond within 10s. Check logs in $LogDir."
        }
        Write-Host "Logs: $LogDir"
    }

    'start' {
        Ensure-BuildExists
        Start-ScheduledTask -TaskName $TaskName
        if (Wait-KokpitReady -Port $Port -TimeoutSeconds 10) {
            Write-Host "KokpitPro service started: http://127.0.0.1:$Port/arayuz-onizleme.html"
        } else {
            Write-Warning "Start requested, but health check did not respond within 10s. Check logs in $LogDir."
        }
    }

    'stop' {
        Stop-KokpitService
        Write-Host "KokpitPro service stopped."
    }

    'restart' {
        Stop-KokpitService
        Ensure-BuildExists
        Start-ScheduledTask -TaskName $TaskName
        if (Wait-KokpitReady -Port $Port -TimeoutSeconds 10) {
            Write-Host "KokpitPro service restarted: http://127.0.0.1:$Port/arayuz-onizleme.html"
        } else {
            Write-Warning "Restart requested, but health check did not respond within 10s. Check logs in $LogDir."
        }
    }

    'uninstall' {
        Stop-KokpitService
        Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
        Write-Host "KokpitPro service uninstalled."
    }

    'status' {
        $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
        $taskState = if ($task) { $task.State.ToString() } else { 'NotInstalled' }
        $proc = Get-TrackedProcess
        $pidText = if ($proc) { "$($proc.Id) (running)" } else { 'none' }
        $healthy = Test-KokpitHealth -Port $Port
        Write-Host "Task ($TaskName): $taskState"
        Write-Host "Node PID: $pidText"
        Write-Host "Health (http://127.0.0.1:$Port/api/health): $(if ($healthy) { 'OK' } else { 'Down' })"
        Write-Host "URL: http://127.0.0.1:$Port/arayuz-onizleme.html"
        Write-Host "Logs: $LogDir"
    }
}
