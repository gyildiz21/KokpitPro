import { expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { readdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { scanInventory } from '../inventory';
import { buildExcludeRegExpSource } from '../scan';
import { isolatedScan } from '../isolated';

it('prunes nested checkouts while keeping normal scripts', () => {
    const excluded = new RegExp(buildExcludeRegExpSource(undefined));
    for (const path of ['.claude/worktrees/a/src/index.ts','.worktrees/b','.codex/worktrees']) expect(excluded.test(path)).toBe(true);
    expect(excluded.test('.claude/hooks/check.js')).toBe(false);
});
it('isolates cold analysis and returns real import edges', async () => {
    const rootDir = fileURLToPath(new URL('../__fixtures__/importgraph/static-import',import.meta.url));
    const result = await isolatedScan({rootDir});
    expect(result.edges[0]?.to).toBe('b.ts');
},30000);
it.each(['static-import','type-only','dynamic-import','alias-resolution'])('inventory preserves %s', async name => {
    const root = fileURLToPath(new URL('../__fixtures__/importgraph/'+name,import.meta.url));
    const paths = readdirSync(root,{recursive:true,encoding:'utf8'}).filter(p=>/\.[jt]s$/.test(p)).map(p=>p.replaceAll('\\','/'));
    const scan = scanInventory(root,paths);
    expect(scan.edges).toEqual((await isolatedScan({rootDir:root})).edges);
},30000);

it('delivers the complete graph over IPC for a large Git checkout', async () => {
    const rootDir = mkdtempSync(join(tmpdir(),'kokpit-large-'));
    try {
        execFileSync('git',['init','-q',rootDir]);
        for (let n=0;n<500;n++) {
            const imports = Array.from({length:24},(_,i)=>"import './"+((n+i+1)%500)+"';").join('\n');
            writeFileSync(join(rootDir,n+'.ts'),imports);
        }
        const scan = await isolatedScan({rootDir});
        expect(scan.nodes).toHaveLength(500);
        expect(scan.edges).toHaveLength(12000);
        expect(scan.unresolvedCount).toBe(0);
    } finally {
        rmSync(rootDir,{recursive:true,force:true});
    }
},60000);
