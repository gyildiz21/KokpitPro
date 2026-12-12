import { afterEach, describe, expect, it } from 'vitest';
import { clearImportScanCache, importScanCacheSize, scanImportGraphForRevision } from '../cache';
import type { ImportScanResult } from '../scan';

function fakeScan(count: number): ImportScanResult {
    return {
        scannedFileCount: count,
        nodes: [{ path: `src/file-${count}.ts` }],
        edges: [],
        unresolvedCount: 0,
        durationMs: 12,
    };
}

describe('revision-verified import scan cache', () => {
    afterEach(() => {
        clearImportScanCache();
    });

    it('returns cached scan for the exact same root and verified revision', async () => {
        let calls = 0;
        const scanner = async () => {
            calls += 1;
            return fakeScan(calls);
        };
        const first = await scanImportGraphForRevision(process.cwd(), 'commit:abc123', scanner);
        const second = await scanImportGraphForRevision(process.cwd(), 'commit:abc123', scanner);
        expect(first.cacheHit).toBe(false);
        expect(second.cacheHit).toBe(true);
        expect(calls).toBe(1);
        expect(second.scan).toEqual(first.scan);
    });

    it('invalidates automatically when the live revision changes', async () => {
        let calls = 0;
        const scanner = async () => {
            calls += 1;
            return fakeScan(calls);
        };
        const first = await scanImportGraphForRevision(process.cwd(), 'commit:rev-1', scanner);
        const second = await scanImportGraphForRevision(process.cwd(), 'working-tree:wt-2', scanner);
        expect(first.cacheHit).toBe(false);
        expect(second.cacheHit).toBe(false);
        expect(calls).toBe(2);
        expect(second.scan.scannedFileCount).toBe(2);
    });

    it('keeps memory bounded by evicting oldest revisions', async () => {
        const scanner = async () => fakeScan(1);
        for (let i = 0; i < 20; i += 1) {
            await scanImportGraphForRevision(process.cwd(), `commit:rev-${i}`, scanner);
        }
        expect(importScanCacheSize()).toBeLessThanOrEqual(16);
    });
});

it('discards a scan if the revision changes before publication', async () => {
    clearImportScanCache();
    await expect(scanImportGraphForRevision(process.cwd(), 'commit:old', async () => fakeScan(1),
        async () => false)).rejects.toThrow('stale-receipt');
    expect(importScanCacheSize()).toBe(0);
});

it('coalesces concurrent cold scans for the same revision into a single execution', async () => {
    clearImportScanCache();
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const scanner = async () => {
        calls += 1;
        await gate;
        return fakeScan(calls);
    };

    const firstPromise = scanImportGraphForRevision(process.cwd(), 'commit:concurrent-1', scanner, async () => true);
    const secondPromise = scanImportGraphForRevision(process.cwd(), 'commit:concurrent-1', scanner, async () => true);
    release();

    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    expect(calls).toBe(1);
    expect(first.cacheHit).toBe(false);
    expect(second.cacheHit).toBe(true);
    expect(second.scan).toEqual(first.scan);
    expect(importScanCacheSize()).toBe(1);
});

it('propagates stale-receipt to all concurrent waiters without caching', async () => {
    clearImportScanCache();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const scanner = async () => {
        await gate;
        return fakeScan(9);
    };

    const firstPromise = scanImportGraphForRevision(process.cwd(), 'commit:stale-concurrent', scanner, async () => false);
    const secondPromise = scanImportGraphForRevision(process.cwd(), 'commit:stale-concurrent', scanner, async () => false);
    release();

    await expect(firstPromise).rejects.toThrow('stale-receipt');
    await expect(secondPromise).rejects.toThrow('stale-receipt');
    expect(importScanCacheSize()).toBe(0);
});
