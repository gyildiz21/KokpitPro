import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(import.meta.dirname, '..');
const launchScript = readFileSync(resolve(repoRoot, 'scripts/windows/launch.ps1'), 'utf8');
const serviceScript = readFileSync(resolve(repoRoot, 'scripts/windows/run-service.ps1'), 'utf8');
const managerScript = readFileSync(resolve(repoRoot, 'scripts/windows/service.ps1'), 'utf8');

describe('Windows launcher process identity', () => {
    it('only stops a tracked node process whose command line contains the quoted absolute app entry', () => {
        expect(launchScript).toContain('Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $trackedPid"');
        expect(launchScript).toContain("'\"' + [System.IO.Path]::GetFullPath($EntryPoint) + '\"'");
        expect(launchScript).toContain('[System.StringComparison]::OrdinalIgnoreCase');
        expect(launchScript).toContain('if (-not $command -or -not $command.CommandLine -or');
        expect(launchScript).toContain('return $null');
    });

    it('starts node with that same quoted absolute entry path', () => {
        expect(serviceScript).toContain(`-ArgumentList @(('"' + [System.IO.Path]::GetFullPath($EntryPoint) + '"'))`);
    });

    it('uses the same process identity check when managing the scheduled service', () => {
        expect(managerScript).toContain('Get-CimInstance -ClassName Win32_Process -Filter "ProcessId = $trackedPid"');
        expect(managerScript).toContain("'\"' + [System.IO.Path]::GetFullPath($EntryPoint) + '\"'");
        expect(managerScript).toContain('[System.StringComparison]::OrdinalIgnoreCase');
        expect(managerScript).toContain('if (-not $command -or -not $command.CommandLine -or');
    });
});
