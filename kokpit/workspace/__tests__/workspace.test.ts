import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { indexLocalProject } from '../../projects/local';
import type { ProjectRecord } from '../../projects/schema';
import { explainProjectFile } from '../explain';
import { buildWorkspaceSummary, explainSingleProjectFile } from '../service';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

afterEach(() => {
    while (tempDirs.length) {
        const dir = tempDirs.pop();
        if (dir) rmSync(dir, { recursive: true, force: true });
    }
});

describe('kokpit/workspace — deterministic file explainer and task summary', () => {
    it('explains feature-flag files using leading JSDoc, exports, and measured blast radius', () => {
        const card = explainProjectFile({
            path: 'src/ui/workspaceFlag.js',
            content: [
                '/**',
                ' * İlk açılışta yeni çalışma alanının mı yoksa eski görünümün mü geleceğini belirler.',
                ' */',
                'export function readWorkspaceFlag() { return true; }',
                'export const DEFAULT_MODE = "new";',
            ].join('\n'),
            nodeId: 'n-flag',
            inboundCount: 7,
            outboundCount: 1,
            testPaths: ['src/ui/__tests__/workspaceFlag.test.js'],
            phaseHeading: 'Faz 4 · Kabuk',
            canOpenSource: true,
        });

        expect(card.plainTitle.tr).toContain('bayrağı');
        expect(card.plainSummary.tr).toContain('İlk açılışta');
        expect(card.impactNote.tr).toContain('7');
        expect(card.exportedSymbols).toEqual(['readWorkspaceFlag', 'DEFAULT_MODE']);
        expect(card.testPaths).toEqual(['src/ui/__tests__/workspaceFlag.test.js']);
        expect(card.lineCount).toBe(5);
    });

    it('falls back honestly when no dependency graph measurement exists', () => {
        const card = explainProjectFile({
            path: 'kokpit/server.ts',
            content: 'export function startServer() {}',
            inboundCount: null,
            outboundCount: null,
            canOpenSource: false,
        });

        expect(card.plainTitle.tr).toContain('sunucu');
        expect(card.impactNote.tr).toContain('ölçülmedi');
        expect(card.canOpenSource).toBe(false);
    });

    it('builds a real workspace summary from git repo, status docs, ownership table, and import graph', async () => {
        const repo = makeTempDir('kokpit-ws-repo-');
        const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args], { stdio: 'ignore' });
        git('init', '-b', 'main');

        mkdirSync(join(repo, '.agents'), { recursive: true });
        mkdirSync(join(repo, 'src', 'core'), { recursive: true });

        writeFileSync(
            join(repo, 'PLAN.md'),
            [
                '# Test Plan',
                '',
                '## Faz 1 · Temel',
                '- [x] `src/core/flags.ts` oluşturuldu',
                '',
                '## Faz 2 · Arayüz',
                '- [ ] `src/core/app.ts` yeni açılış akışına bağlanacak',
            ].join('\n'),
            'utf8',
        );
        writeFileSync(
            join(repo, '.agents', 'SIMDI.md'),
            [
                '# Güncel Durum',
                '',
                '## 2. Faz 2 · Canlı kabul açık',
                'Yeni açılış ekranı doğrulanıyor.',
                'Sıra: Bayrak → Açılış → Kabul.',
            ].join('\n'),
            'utf8',
        );
        writeFileSync(
            join(repo, '.agents', 'dosya-sahipligi.md'),
            [
                '# Dosya Sahipliği',
                '',
                '| Ajan | Alan | Not |',
                '| --- | --- | --- |',
                '| Codex | `src/core/app.ts` | Ana uygulama akışı |',
                '| Claude | `src/core/flags.ts` | Bayrak testleri |',
                '',
                '## Şu an tutulan dosyalar',
                '| Kim | Dal | Dokunduğu dosyalar | Başlangıç |',
                '|---|---|---|---|',
                '| Claude | codex/reviewer | `src/core/app.ts` · `src/long-directory-for-integration-sources/services/reviewer/sourceIdentification.ts` | 12 Aralık 2026 |',
                '',
                '## Örnek satır',
                '```',
                '| Kim | Dal | Dokunduğu dosyalar | Başlangıç |',
                '|---|---|---|---|',
                '| Claude | codex/example | `src/example.ts` | 10 Eylül 2026 |',
                '- **Claude**: `src/example-bullet.ts`',
                '```',
                '',
                '| Durum | Tarih |',
                '|---|---|',
                '| Aktif | 12 Aralık 2026 |',
            ].join('\n'),
            'utf8',
        );
        writeFileSync(
            join(repo, 'src', 'core', 'flags.ts'),
            '/** Uygulama açılış bayrağını yönetir. */\nexport function isNewShellEnabled() { return true; }\n',
            'utf8',
        );
        writeFileSync(
            join(repo, 'src', 'core', 'app.ts'),
            'import { isNewShellEnabled } from "./flags";\nexport function bootApp() { return isNewShellEnabled(); }\n',
            'utf8',
        );
        writeFileSync(join(repo, '.env'), 'SECRET_KEY=do-not-read\n', 'utf8');

        writeFileSync(join(repo, 'src', 'core', 'yeni.ts'), 'export const yeni = true;');
        writeFileSync(join(repo, 'src', 'core', 'yeni.test.ts'), "it('açılış', () => {});");
        git('add', 'PLAN.md', '.agents', 'src');
        git('-c', 'user.name=Kokpit Test', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'init');

        const record = await indexLocalProject({ path: repo, planPath: 'PLAN.md', name: 'DemoWS' });
        const quick = await buildWorkspaceSummary(record, {quick:true});
        expect(quick.keyFiles.find(f=>f.basename==='yeni.ts')).toMatchObject({
            testCases:['açılış'], inboundCount:null, outboundCount:null,
        });
        const summary = await buildWorkspaceSummary(record, { now: () => new Date('2026-12-12T22:00:00.000Z') });

        expect(summary.schemaVersion).toBe(1);
        expect(summary.activePhase?.heading).toContain('Faz 2');
        expect(summary.nextItems.length).toBe(1);
        expect(summary.recentDone.length).toBe(1);
        expect(summary.keyFiles.some((f) => f.path === 'src/core/app.ts')).toBe(true);
        expect(summary.keyFiles.some((f) => f.path === 'src/core/flags.ts')).toBe(true);
        const flagCard = summary.keyFiles.find((f) => f.path === 'src/core/flags.ts')!;
        expect(flagCard.inboundCount).toBe(1);
        expect(flagCard.plainSummary.tr).toContain('açılış bayrağını');
        expect(summary.relatedDocs.some((d) => d.path === '.agents/SIMDI.md')).toBe(true);
        expect(summary.relatedDocs.some((d) => d.path === '.agents/dosya-sahipligi.md')).toBe(true);
        expect(summary.ownership.sourcePath).toBe('.agents/dosya-sahipligi.md');
        expect(summary.ownership.entries.length).toBe(3);
        expect(summary.ownership.entries[0]?.owner).toBe('Codex');
        expect(summary.ownership.entries[2]).toMatchObject({
            owner: 'Claude',
            scope: 'src/core/app.ts · src/long-directory-for-integration-sources/services/reviewer/sourceIdentification.ts',
            note: 'codex/reviewer · 12 Aralık 2026',
            line: 11,
        });

        // Security check on explainSingleProjectFile
        const okFile = await explainSingleProjectFile(record, 'src/core/flags.ts');
        expect(okFile?.path).toBe('src/core/flags.ts');
        expect(await explainSingleProjectFile(record, '.env')).toBeNull();
        expect(await explainSingleProjectFile(record, '../outside.txt')).toBeNull();
        expect(flagCard.canOpenSource).toBe(true);
        writeFileSync(join(repo, 'src', 'core', 'app.ts'), 'export const changed = true;\n');
        const stale = await buildWorkspaceSummary(record);
        expect(stale.keyFiles.find(card => card.path === 'src/core/app.ts')).toMatchObject({
            canOpenSource: false, inboundCount: null, outboundCount: null,
        });
        writeFileSync(join(repo, 'PLAN.md'), '# Yol haritası\nBu belge durum taşımaz.\n## P5\n- [ ] Gelecek iş');
        const statusOnly = await buildWorkspaceSummary(record);
        expect(statusOnly.brief.source.path).toBe('.agents/SIMDI.md');
        expect(statusOnly.activePhase).toBeNull();
        expect(statusOnly.nextItems).toEqual([]);
    });

    it('never invents fake ownership rows or graph metrics for GitHub-only projects', async () => {
        const now = '2026-12-12T22:00:00.000Z';
        const ghProject: ProjectRecord = {
            id: 'github-ws',
            name: 'RemoteRepo',
            source: { type: 'github', owner: 'org', repo: 'remote', htmlUrl: 'https://github.com/org/remote', private: false },
            branch: 'main',
            authMode: 'anonymous',
            connectionState: 'ready',
            lastError: null,
            createdAt: now,
            updatedAt: now,
            index: {
                commit: '1111111111111111111111111111111111111111',
                indexedAt: now,
                branch: 'main',
                nodes: [],
                planPath: 'PLAN.md',
                planMarkdown: '# Plan\n\n## Dilim 1\n- [ ] `src/entry.ts` kurulumu\n',
                groups: [{ heading: 'Dilim 1', items: [{ id: 'madde-1', title: '`src/entry.ts` kurulumu', status: 'open', phaseHeading: 'Dilim 1', line: 4 }] }],
                summary: { phaseCount: 1, itemCount: 1, doneCount: 0, partialCount: 0, openCount: 1 },
            },
        };

        const summary = await buildWorkspaceSummary(ghProject, { now: () => new Date(now) });
        expect(summary.activePhase).toMatchObject({ openCount: 1, blockedCount: 0 });
        expect(summary.ownership.sourcePath).toBeNull();
        expect(summary.ownership.entries).toEqual([]);
        expect(summary.keyFiles.length).toBe(1);
        expect(summary.keyFiles[0]?.path).toBe('src/entry.ts');
        expect(summary.keyFiles[0]?.inboundCount).toBeNull();
        expect(summary.limitations.some((l) => l.code === 'no-local-checkout')).toBe(true);
    });
});
