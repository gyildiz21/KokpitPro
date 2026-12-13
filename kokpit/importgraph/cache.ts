import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ImportScanResult } from './scan';
import type { scanImportGraph } from './scan';
import { isolatedScan } from './isolated';

interface CacheEntry {
    key: string;
    result: ImportScanResult;
}

const MAX_CACHE_ENTRIES = 16;
const scanCache = new Map<string, CacheEntry>();
const inFlightScans = new Map<string, Promise<ImportScanResult>>();

function canonicalKey(rootDir: string, revision: string): string {
    let canonicalRoot: string;
    try {
        canonicalRoot = realpathSync.native(resolve(rootDir));
    } catch {
        canonicalRoot = resolve(rootDir);
    }
    const normalizedRoot = process.platform === 'win32'
        ? canonicalRoot.toLocaleLowerCase('en-US')
        : canonicalRoot;
    return `${normalizedRoot}\0${revision}`;
}

/**
 * Runs or retrieves an `ImportScanResult` keyed by `(canonicalRoot, revision)`.
 * Callers MUST pass a `revision` that was just verified against the live Git
 * working tree so stale code is never served from cache. Concurrent cold scans
 * for the same `(canonicalRoot, revision)` share a single in-flight execution.
 */
export async function scanImportGraphForRevision(
    rootDir: string,
    verifiedRevision: string,
    scanner: typeof scanImportGraph = isolatedScan,
    stillCurrent?: () => Promise<boolean>,
): Promise<{ scan: ImportScanResult; cacheHit: boolean }> {
    const key = canonicalKey(rootDir, verifiedRevision);
    const hit = scanCache.get(key);
    if (hit) {
        // Refresh LRU order
        scanCache.delete(key);
        scanCache.set(key, hit);
        return { scan: hit.result, cacheHit: true };
    }
    const existing = inFlightScans.get(key);
    if (existing) {
        const result = await existing;
        if (stillCurrent && !(await stillCurrent())) throw new Error('stale-receipt');
        return { scan: result, cacheHit: true };
    }
    const pending = (async () => {
        const result = await scanner({ rootDir });
        // A cold scan can outlive a checkout. Never publish it under the old revision.
        if (stillCurrent && !(await stillCurrent())) throw new Error('stale-receipt');
        if (scanCache.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = scanCache.keys().next().value;
            if (oldestKey) scanCache.delete(oldestKey);
        }
        scanCache.set(key, { key, result });
        return result;
    })();
    inFlightScans.set(key, pending);
    try {
        const result = await pending;
        return { scan: result, cacheHit: false };
    } finally {
        if (inFlightScans.get(key) === pending) {
            inFlightScans.delete(key);
        }
    }
}

export function clearImportScanCache(): void {
    scanCache.clear();
    inFlightScans.clear();
}

export function importScanCacheSize(): number {
    return scanCache.size;
}
