import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectRecord } from '../../projects/schema';
import { buildPortfolioBrief, buildProjectBrief, readProjectSourceDocument } from '../service';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
}

function makeLocalProject(root: string, overrides?: Partial<ProjectRecord>): ProjectRecord {
    const now = '2026-12-12T18:00:00.000Z';
    return {
        id: 'local-test-1',
        name: 'SampleProject',
        source: { type: 'local', root },
        branch: 'main',
        authMode: 'local',
        connectionState: 'ready',
        index: {
            indexedAt: now,
            commit: 'abcdef1234567890',
            branch: 'main',
            revisionKind: 'commit',
            revision: 'abcdef1234567890',
            planPath: 'PLAN.md',
            planMarkdown: '# Plan\n\n## Faz 1\n- [x] İlk adım\n- [ ] İkinci adım\n',
            groups: [],
            summary: { phaseCount: 1, itemCount: 2, doneCount: 1, partialCount: 0, openCount: 1 },
            nodes: [],
        },
        createdAt: now,
        updatedAt: now,
        lastError: null,
        ...overrides,
    };
}

afterEach(() => {
    while (tempDirs.length) {
        const dir = tempDirs.pop();
        if (dir) rmSync(dir, { recursive: true, force: true });
    }
});

describe('kokpit/brief — generic status-document extractor and service', () => {
    it('extracts live status from .agents/SIMDI.md with section reference and arrow steps', async () => {
        const root = makeTempDir('kokpit-brief-simdi-');
        mkdirSync(join(root, '.agents'), { recursive: true });
        writeFileSync(
            join(root, '.agents', 'SIMDI.md'),
            [
                '# Güncel Durum',
                '',
                '## 7. C10 · Canlı kabul açık',
                'Yerel prova tamamlandı.',
                'P2a kullanıcı kabulünü ve ödeme altyapısının hazır olduğunu doğrula. Ardından tüm akışı aynı hesapla dene.',
                'Sıra: P2a + ödeme → Aynı hesap → C10 canlı prova.',
            ].join('\n'),
            'utf8',
        );
        writeFileSync(join(root, 'ROADMAP.md'), '# Roadmap\n\n## Faz 1\n- [x] Hazır\n', 'utf8');

        const project = makeLocalProject(root, {
            id: 'local-academos',
            name: 'MethodLogos Pro',
            index: {
                ...makeLocalProject(root).index,
                planPath: 'ROADMAP.md',
                planMarkdown: '# Roadmap\n\n## Faz 1\n- [x] Hazır\n',
            },
        });

        const brief = await buildProjectBrief(project, { now: () => new Date('2026-12-12T20:00:00.000Z') });
        expect(brief.readStatus).toBe('live-doc');
        expect(brief.statusKind).toBe('acceptance-open');
        expect(brief.source.path).toBe('.agents/SIMDI.md');
        expect(brief.source.section).toBe('§7');
        expect(brief.source.line).toBe(3);
        expect(brief.headline).toContain('C10');
        expect(brief.steps.map((s) => s.label)).toEqual(['P2a + ödeme', 'Aynı hesap', 'C10 canlı prova']);
        expect(brief.sessionBriefMarkdown).toContain('.agents/SIMDI.md §7');
        expect(brief.sessionBriefMarkdown).toContain('P2a + ödeme');
    });

    it('extracts dated approval status from plan live section and flags non-checkbox caveats honestly', async () => {
        const root = makeTempDir('kokpit-brief-pageblitz-');
        const planContent = [
            '# 139 — Net Çerçeve ve Faz Planı',
            '',
            '## 6. Güncel durum (tek kaynak)',
            '',
            '12 Aralık **Kabuk 4d yayın PR\'ı hazır (merge Patron onayı bekler)**. Yeni çalışma alanını varsayılan yapmak için #293 onayını incele. **Ölçülmeyen:** gerçek Çeviri koşusu, 390/telefon.',
            '',
            '12 Aralık **Dilim 3e düzeltme paketi (#294) hazır (Patron onayı bekler)**. Sıra #293 → #294 → #295.',
            '',
            '12 Aralık **#287 B yolu onarımı hazır (#295, Patron onayı bekler)**. PDF+ Sor akışı.',
        ].join('\n');
        writeFileSync(join(root, 'plan.md'), planContent, 'utf8');

        const project = makeLocalProject(root, {
            id: 'local-pageblitz',
            name: 'PageBlitz',
            index: {
                ...makeLocalProject(root).index,
                planPath: 'plan.md',
                planMarkdown: planContent,
                summary: { phaseCount: 5, itemCount: 76, doneCount: 0, partialCount: 0, openCount: 76 },
            },
        });

        const brief = await buildProjectBrief(project, { now: () => new Date('2026-12-12T20:00:00.000Z') });
        expect(brief.statusKind).toBe('approval-pending');
        expect(brief.source.path).toBe('plan.md');
        expect(brief.source.section).toBe('§6');
        expect(brief.headline).toContain('Kabuk 4d');
        expect(brief.steps.map((s) => s.label)).toEqual(['#293', '#294', '#295']);
        expect(brief.limitations.some((l) => l.code === 'non-checkbox-plan')).toBe(true);
        expect(brief.limitations.some((l) => l.code === 'doc-unmeasured-note')).toBe(true);
        expect(brief.pendingDecisionsCount).toBeGreaterThanOrEqual(1);
    });

    it('falls back cleanly to checkbox plans and honors .kokpit/profile.json overrides', async () => {
        const root = makeTempDir('kokpit-brief-profile-');
        mkdirSync(join(root, '.kokpit'), { recursive: true });
        writeFileSync(
            join(root, '.kokpit', 'profile.json'),
            JSON.stringify({ displayName: 'ACADEMOS', statusDocs: ['docs/NOW.md'] }),
            'utf8',
        );
        mkdirSync(join(root, 'docs'), { recursive: true });
        writeFileSync(
            join(root, 'docs', 'NOW.md'),
            '## Aktif İş\n- [ ] DOI doğrulamasını gerçek makalelerde dene\n- [ ] Word çıktısını kontrol et\n',
            'utf8',
        );
        writeFileSync(join(root, 'PLAN.md'), '# Plan\n\n## Dilim 1\n- [ ] İlk iş\n', 'utf8');

        const brief = await buildProjectBrief(makeLocalProject(root));
        expect(brief.displayName).toBe('ACADEMOS');
        expect(brief.monogram).toBe('AC');
        expect(brief.source.kind).toBe('profile-doc');
        expect(brief.source.path).toBe('docs/NOW.md');
        expect(brief.steps.length).toBe(2);
    });

    it('keeps GitHub projects honest with no-local-checkout limitation and builds portfolio responses', async () => {
        const now = '2026-12-12T18:00:00.000Z';
        const ghProject: ProjectRecord = {
            id: 'github-demo',
            name: 'DemoRepo',
            source: { type: 'github', owner: 'org', repo: 'demo', htmlUrl: 'https://github.com/org/demo', private: false },
            branch: 'main',
            authMode: 'anonymous',
            connectionState: 'ready',
            index: {
                indexedAt: now,
                commit: '1234567890abcdef',
                branch: 'main',
                planPath: 'PLAN.md',
                planMarkdown: '# Demo\n\n## Phase 1\nGO bekliyor\n- [ ] Ship v1\n',
                groups: [],
                summary: { phaseCount: 1, itemCount: 1, doneCount: 0, partialCount: 0, openCount: 1 },
                nodes: [],
            },
            createdAt: now,
            updatedAt: now,
            lastError: null,
        };

        const portfolio = await buildPortfolioBrief([ghProject], { now: () => new Date(now) });
        expect(portfolio.projects).toHaveLength(1);
        expect(portfolio.projects[0]?.statusKind).toBe('waiting-go');
        expect(portfolio.projects[0]?.limitations.some((l) => l.code === 'no-local-checkout')).toBe(true);
    });

    it('enforces strict containment and secret blocks in readProjectSourceDocument', () => {
        const root = makeTempDir('kokpit-brief-source-');
        mkdirSync(join(root, '.agents'), { recursive: true });
        writeFileSync(join(root, '.agents', 'SIMDI.md'), '# Simdi\nAktif\n', 'utf8');
        writeFileSync(join(root, '.env'), 'SECRET=1\n', 'utf8');

        const project = makeLocalProject(root);
        const allowed = readProjectSourceDocument(project, '.agents/SIMDI.md');
        expect(allowed?.path).toBe('.agents/SIMDI.md');
        expect(allowed?.lineCount).toBe(3);

        expect(readProjectSourceDocument(project, '../outside.md')).toBeNull();
        expect(readProjectSourceDocument(project, '.env')).toBeNull();
        expect(readProjectSourceDocument(project, '.git/config')).toBeNull();
        expect(readProjectSourceDocument(project, '.kokpit/data/projects.json')).toBeNull();
    });
});

it('reads open acceptance at its exact row instead of old decisions', async () => {
    const root = makeTempDir('brief-table-');
    writeFileSync(join(root, 'SIMDI.md'), [
        '# Şimdi', '## 0. Kararlar', 'GO bekliyor', '## 7. Tek yaşayan durum tablosu',
        '| Paket | Canlı kabul | Tek sonraki sonuç |', '|---|---|---|',
        '| A | Kapandı | İş bitti |', '| B | Açık | Ödeme koşullarını doğrula. |',
    ].join('\n'));
    const brief = await buildProjectBrief(makeLocalProject(root));
    expect(brief.source).toMatchObject({ section: '§7', line: 8 });
    expect(brief.headline).toContain('B');
    expect(brief.summary).toContain('Ödeme');
    expect(brief.statusKind).toBe('acceptance-open');
    expect(brief.pendingDecisionsCount).toBe(0);
});

it('does not turn test results or superseded decisions into work', async () => {
    const root = makeTempDir('brief-ledger-');
    writeFileSync(join(root, 'PLAN.md'), [
        '## 6. Güncel durum', '', '12 Aralık **Yayın hazır (onay bekliyor)** Kanıt: 1/7 → 7/7.',
        '11 Aralık **Eski iş** Sıra #8 → #9.', '### Bekleyen kararlar',
        '1. ~~Kapatıldı~~', '- [x] Bitti', '2. Yeni karar',
    ].join('\n'));
    const brief = await buildProjectBrief(makeLocalProject(root));
    expect(brief.steps).toEqual([]);
    expect(brief.source.line).toBe(3);
    expect(brief.pendingDecisionsCount).toBe(1);
});

it('restricts source access and marks missing local documents unreadable', async () => {
    const root = makeTempDir('brief-source-');
    const project = makeLocalProject(root);
    for (const path of ['private.md', 'settings.json', '.npmrc']) {
        writeFileSync(join(root, path), 'private');
        expect(readProjectSourceDocument(project, path)).toBeNull();
    }
    const brief = await buildProjectBrief(project);
    expect(brief.readStatus).toBe('unreadable');
    expect(brief.statusKind).toBe('unmeasured');
    expect(brief.sessionBriefMarkdown).not.toContain('İkinci adım');
});
