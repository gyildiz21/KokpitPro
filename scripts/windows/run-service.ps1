$ErrorActionPreference = 'Stop'

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $RepoRoot

$EnvFile = Join-Path $RepoRoot '.env'
if (Test-Path -LiteralPath $EnvFile) {
    foreach ($rawLine in Get-Content -LiteralPath $EnvFile -Encoding UTF8) {
        $line = $rawLine.Trim()
        if (-not $line -or $line.StartsWith('#')) { continue }
        $eqIndex = $line.IndexOf('=')
        if ($eqIndex -lt 1) { continue }
        $key = $line.Substring(0, $eqIndex).Trim()
        $value = $line.Substring($eqIndex + 1).Trim()
        if ($value.Length -ge 2) {
            $first = $value[0]
            $last = $value[$value.Length - 1]
            if (($first -eq '"' -and $last -eq '"') -or ($first -eq "'" -and $last -eq "'")) {
                $value = $value.Substring(1, $value.Length - 2)
            }
        }
        if ([string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($key, 'Process'))) {
            [Environment]::SetEnvironmentVariable($key, $value, 'Process')
        }
    }
}

$EntryPoint = Join-Path $RepoRoot 'dist\server.mjs'
if (-not (Test-Path -LiteralPath $EntryPoint)) {
    Write-Error "Missing production bundle: $EntryPoint. Run 'npm run build' first."
    exit 1
}

$LogDir = Join-Path $RepoRoot '.kokpit\logs'
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null

$MaxLogBytes = 5 * 1024 * 1024
$StdOutLog = Join-Path $LogDir 'server.out.log'
$StdErrLog = Join-Path $LogDir 'server.err.log'
foreach ($logFile in @($StdOutLog, $StdErrLog)) {
    if ((Test-Path -LiteralPath $logFile) -and ((Get-Item -LiteralPath $logFile).Length -gt $MaxLogBytes)) {
        $prevFile = [System.IO.Path]::ChangeExtension($logFile, '.prev.log')
        Move-Item -LiteralPath $logFile -Destination $prevFile -Force
    }
}

$NodeExe = (Get-Command node -ErrorAction Stop).Source
$PidFile = Join-Path $LogDir 'server.pid'

$proc = Start-Process -FilePath $NodeExe `
    -ArgumentList @(('"' + [System.IO.Path]::GetFullPath($EntryPoint) + '"')) `
    -WorkingDirectory $RepoRoot `
    -NoNewWindow `
    -PassThru `
    -RedirectStandardOutput $StdOutLog `
    -RedirectStandardError $StdErrLog

Set-Content -LiteralPath $PidFile -Value $proc.Id -Encoding ASCII

try {
    $proc.WaitForExit()
    exit $proc.ExitCode
} finally {
    Remove-Item -LiteralPath $PidFile -Force -ErrorAction SilentlyContinue
}
