import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GithubVerificationError } from './projects/github';
import {
    configureHttpTransport,
    githubVerificationHttpStatus,
    isAllowedHostHeader,
    isAllowedOrigin,
    isDirectEntry,
    isStaticPathBlocked,
    remapRouteProjectId,
} from './server';
import { loadPrebuiltUiAssets, resolveUiAssets } from './ui/assets';

describe('local server security boundaries', () => {
    it('blocks secret, registry, dependency, dist, and reference-engine paths', () => {
        for (const path of [
            '/.env',
            '/.env.local',
            '/nested/.env.production',
            '/.git/config',
            '/.kokpit/data/projects.json',
            '/node_modules/zod/index.js',
            '/dist',
            '/dist/server.mjs',
            '/gitdiagram',
            '/gitdiagram/.env',
        ]) {
            expect(isStaticPathBlocked(path), path).toBe(true);
        }
        expect(isStaticPathBlocked('/arayuz-onizleme.html')).toBe(false);
        expect(isStaticPathBlocked('/docs/environment.md')).toBe(false);
    });

    it('accepts only the configured local host aliases and exact port unless opted in', () => {
        expect(isAllowedHostHeader('127.0.0.1:4173')).toBe(true);
        expect(isAllowedHostHeader('LOCALHOST:4173')).toBe(true);
        expect(isAllowedHostHeader('0.0.0.0:4173', '0.0.0.0', 4173)).toBe(true);
        expect(isAllowedHostHeader('attacker.example:4173')).toBe(false);
        expect(isAllowedHostHeader('localhost:4174')).toBe(false);
        expect(isAllowedHostHeader(undefined)).toBe(false);
        expect(isAllowedHostHeader('kokpit.tailnet.ts.net', '127.0.0.1', 4173, 'kokpit.tailnet.ts.net', '')).toBe(true);
        expect(
            isAllowedHostHeader('kokpit.example.com', '127.0.0.1', 4173, '', 'https://kokpit.example.com/, invalid-url'),
        ).toBe(true);
        expect(isAllowedHostHeader('other.example.com', '127.0.0.1', 4173, '', 'https://kokpit.example.com')).toBe(false);
    });

    it('validates Origin headers with opt-in tunnel allowlists', () => {
        expect(isAllowedOrigin(undefined)).toBe(true);
        expect(isAllowedOrigin('http://127.0.0.1:4173')).toBe(true);
        expect(isAllowedOrigin('http://localhost:4173')).toBe(true);
        expect(isAllowedOrigin('https://evil.example')).toBe(false);
        expect(isAllowedOrigin('not-a-url')).toBe(false);
        expect(isAllowedOrigin('https://KOKPIT.tailnet.ts.net/', '127.0.0.1', 4173, 'https://kokpit.tailnet.ts.net')).toBe(true);
        expect(isAllowedOrigin('https://other.tailnet.ts.net', '127.0.0.1', 4173, 'https://kokpit.tailnet.ts.net')).toBe(false);
    });

    it('matches direct entrypoints case-insensitively on Windows', () => {
        expect(isDirectEntry('C:\\app\\dist\\server.mjs', 'file:///c:/app/dist/server.mjs', 'win32')).toBe(true);
        expect(isDirectEntry('C:\\app\\dist\\other.mjs', 'file:///c:/app/dist/server.mjs', 'win32')).toBe(false);
        expect(isDirectEntry(undefined, 'file:///c:/app/dist/server.mjs', 'win32')).toBe(false);
    });

    it('loads prebuilt UI assets from dist/assets when present and returns null otherwise', async () => {
        const tempRoot = mkdtempSync(join(tmpdir(), 'kokpit-ui-assets-'));
        try {
            expect(loadPrebuiltUiAssets(tempRoot)).toBeNull();
            const assetsDir = join(tempRoot, 'dist', 'assets');
            mkdirSync(assetsDir, { recursive: true });
            writeFileSync(join(assetsDir, 'map-flow.js'), 'window.KokpitMapFlow = {};', 'utf8');
            writeFileSync(join(assetsDir, 'map-flow.css'), '.react-flow {}', 'utf8');

            const loaded = loadPrebuiltUiAssets(tempRoot);
            expect(loaded).toEqual({
                mapFlowJs: 'window.KokpitMapFlow = {};',
                mapFlowCss: '.react-flow {}',
            });

            const resolved = await resolveUiAssets(tempRoot, { preferPrebuilt: true });
            expect(resolved).toEqual(loaded);
        } finally {
            rmSync(tempRoot, { recursive: true, force: true });
        }
    });

    it('keeps idle HTTP connections alive through long measurement requests', () => {
        const server = configureHttpTransport(createServer());
        expect(server.keepAliveTimeout).toBe(65_000);
        expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
    });

    it('maps GitHub network failures to a valid gateway status and preserves valid upstream classes', () => {
        expect(githubVerificationHttpStatus(new GithubVerificationError(0, 'network', 'offline'))).toBe(502);
        expect(githubVerificationHttpStatus(new GithubVerificationError(404, 'not-found-or-private', 'missing'))).toBe(404);
        expect(githubVerificationHttpStatus(new GithubVerificationError(429, 'rate-limit', 'later', '60'))).toBe(429);
    });

    it('remap rotası yalnız tam eşleşmede kodu çözülmüş proje kimliğini çözer', () => {
        expect(remapRouteProjectId('/api/projects/p-1/remap')).toBe('p-1');
        expect(remapRouteProjectId('/api/projects/proje%20ad%C4%B1/remap')).toBe('proje adı');
        expect(remapRouteProjectId('/api/projects/p-1/diagram')).toBeNull();
        expect(remapRouteProjectId('/api/projects/p-1/remap/ekstra')).toBeNull();
        expect(remapRouteProjectId('/api/projects//remap')).toBeNull();
        expect(remapRouteProjectId('/api/projects/%E0%A4%A/remap')).toBeNull();
    });
});
