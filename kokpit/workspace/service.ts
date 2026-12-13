import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { scanRoadmapText } from '../parser/roadmap';
import type { ProjectRecord } from '../projects/schema';
import { buildProjectBrief, readProjectSourceDocument, type ProjectSourceDocument } from '../brief/service';
import { buildProjectDiagram } from '../diagram/diagram-service';
import type { BriefLimitation } from '../brief/schema';
import { explainProjectFile } from './explain';
import {
    WorkspaceTaskSummary,
    type WorkspaceActivePhase,
    type WorkspaceDocRef,
    type WorkspaceFileCard,
    type WorkspaceOwnershipEntry,
    type WorkspacePlanTask,
    type WorkspaceTaskSummary as WorkspaceTaskSummaryType,
} from './schema';

const MAX_WORKSPACE_FILE_BYTES = 512 * 1024;
const ALLOWED_CODE_EXT_RE = /\.(?:m?[jt]sx?|cjs|py|css|html)$/i;
const BLOCKED_PATH_RE = /(^|\/)(?:\.git|node_modules|dist|\.env(?:\.[^/]*)?|\.kokpit\/data|\.npmrc)(?:\/|$)/i;

function isInsideRoot(root: string, target: string): boolean {
    const rel = relative(root, target);
    return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function safeReadContainedText(root: string, relativePath: string): { path: string; content: string; lineCount: number } | null {
    const cleaned = relativePath.trim().replaceAll('\\', '/').replace(/^\/+/, '');
    if (!cleaned || cleaned.split('/').some((seg) => !seg || seg === '.' || seg === '..')) return null;
    if (BLOCKED_PATH_RE.test(cleaned) || /[:\0]/.test(cleaned)) return null;
    try {
        const canonicalRoot = realpathSync.native(resolve(root));
        const candidate = resolve(canonicalRoot, cleaned);
        if (!existsSync(candidate)) return null;
        const canonicalTarget = realpathSync.native(candidate);
        if (!isInsideRoot(canonicalRoot, canonicalTarget)) return null;
        const actual = relative(canonicalRoot, canonicalTarget).split(sep).join('/');
        if (actual !== cleaned || BLOCKED_PATH_RE.test(actual)) return null;
        const stats = statSync(canonicalTarget);
        if (!stats.isFile() || stats.size > MAX_WORKSPACE_FILE_BYTES) return null;
        const content = readFileSync(canonicalTarget, 'utf8');
        return { path: actual, content, lineCount: content.split(/\r?\n/).length };
    } catch {
        return null;
    }
}

const DOC_CANDIDATES: ReadonlyArray<{ path: string; kind: WorkspaceDocRef['kind'] }> = [
    { path: '.agents/SIMDI.md', kind: 'status' },
    { path: '.agents/NOW.md', kind: 'status' },
    { path: 'SIMDI.md', kind: 'status' },
    { path: '.agents/dosya-sahipligi.md', kind: 'ownership' },
    { path: '.agents/karar-defteri.md', kind: 'decisions' },
    { path: 'AGENTS.md', kind: 'agents' },
    { path: 'UI-SPEC.md', kind: 'spec' },
    { path: 'DESIGN.md', kind: 'design' },
    { path: 'PLAN.md', kind: 'plan' },
    { path: 'ROADMAP.md', kind: 'plan' },
];

const ALLOWLISTED_WORKSPACE_DOCS = new Set<string>(DOC_CANDIDATES.map((d) => d.path));

function readAllowedDoc(project: ProjectRecord, relativePath: string): { path: string; content: string; lineCount: number } | null {
    const fromBrief = readProjectSourceDocument(project, relativePath);
    if (fromBrief) return { path: fromBrief.path, content: fromBrief.content, lineCount: fromBrief.lineCount };
    if (project.source.type !== 'local') return null;
    const normalized = relativePath.trim().replaceAll('\\', '/').replace(/^\/+/, '');
    if (!ALLOWLISTED_WORKSPACE_DOCS.has(normalized)) return null;
    return safeReadContainedText(project.source.root, normalized);
}

function readMeasuredCodeFile(project: ProjectRecord, relativePath: string): { path: string; content: string; lineCount: number } | null {
    if (project.source.type !== 'local') return null;
    const normalized = relativePath.trim().replaceAll('\\', '/').replace(/^\/+/, '');
    if (!ALLOWED_CODE_EXT_RE.test(normalized)) return null;
    return safeReadContainedText(project.source.root, normalized);
}

/**
 * Serves read-only source preview for allowlisted governance docs or verified
 * measured production code files inside a local project root. Never opens
 * arbitrary/secret files (e.g. .env, .npmrc, settings.json, private.md).
 */
export async function readAllowedWorkspaceSource(
    project: ProjectRecord,
    requestedPath: string,
): Promise<ProjectSourceDocument | null> {
    const allowedDoc = readAllowedDoc(project, requestedPath);
    if (allowedDoc) {
        return {
            projectId: project.id,
            path: allowedDoc.path,
            content: allowedDoc.content,
            lineCount: allowedDoc.lineCount,
            sourceType: project.source.type,
        };
    }
    if (project.source.type !== 'local') return null;
    const normalized = requestedPath.trim().replaceAll('\\', '/').replace(/^\/+/, '');
    if (!ALLOWED_CODE_EXT_RE.test(normalized)) return null;
    const hints = await taskFiles(project, await buildProjectBrief(project));
    if (hints.some(card => card.path === normalized)) {
        const file = readMeasuredCodeFile(project, normalized);
        return file && { ...file, projectId: project.id, sourceType: 'local' };
    }
    const diagram = await buildProjectDiagram(workspaceDiagramInput(project));
    if (!diagram.measurable) return null;
    if (!diagram.receipt.graph.nodes.some((n) => n.path === normalized)) return null;
    const file = readMeasuredCodeFile(project, normalized);
    if (!file) return null;
    return {
        projectId: project.id,
        path: file.path,
        content: file.content,
        lineCount: file.lineCount,
        sourceType: 'local',
    };
}

function stripMarkdown(input: string): string {
    return input
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/\*([^*]+)\*/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}

function truncate(text: string, maxLen: number): string {
    const clean = text.trim();
    if (clean.length <= maxLen) return clean;
    const sliced = clean.slice(0, maxLen - 1);
    const lastSpace = sliced.lastIndexOf(' ');
    return `${(lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}…`;
}

function firstDocTitleAndSummary(content: string, fallbackPath: string): { title: string; summary: string } {
    const lines = content.split(/\r?\n/);
    let title = fallbackPath;
    let summary = '';
    for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const h1 = /^#\s+(.+)$/.exec(line);
        if (h1?.[1] && title === fallbackPath) {
            title = truncate(stripMarkdown(h1[1]), 64);
            continue;
        }
        if (line.startsWith('#') || line.startsWith('|') || line.startsWith('---')) continue;
        const clean = stripMarkdown(line.replace(/^>\s*/, '').replace(/^[-*]\s+/, ''));
        if (clean.length >= 12) {
            summary = truncate(clean, 140);
            break;
        }
    }
    return { title, summary };
}

function parseOwnershipMarkdown(sourcePath: string, content: string): WorkspaceOwnershipEntry[] {
    const entries: WorkspaceOwnershipEntry[] = [];
    const lines = content.split(/\r?\n/);
    let fence: string | undefined;
    let columns: { owner: number; scope: number } | undefined;
    for (let i = 0; i < lines.length; i += 1) {
        const trimmed = (lines[i] ?? '').trim();
        if (fence) {
            if (trimmed.startsWith(fence) && trimmed.replaceAll(fence[0]!, '') === '') fence = undefined;
            continue;
        }
        const fenceStart = /^(?:`{3,}|~{3,})/.exec(trimmed)?.[0];
        if (fenceStart) {
            fence = fenceStart;
            columns = undefined;
            continue;
        }
        const cells = ownershipTableCells(trimmed);
        if (cells) {
            const separator = ownershipTableCells((lines[i + 1] ?? '').trim());
            if (separator?.length === cells.length && separator.every((cell) => /^:?-{3,}:?$/.test(cell))) {
                const normalized = cells.map((cell) => cell.toLowerCase());
                const owner = normalized.findIndex((cell) => /^(?:kim|ajan|agent|sahip|owner)$/.test(cell));
                const scope = normalized.findIndex((cell) => /^(?:dokunduğu dosyalar|dosya(?:lar)?|files?|path|yol|alan|scope|mod[üu]l)$/.test(cell));
                columns = owner >= 0 && scope >= 0 ? { owner, scope } : undefined;
                i += 1;
                continue;
            }
            if (!columns) continue;
            const { owner: ownerColumn, scope: scopeColumn } = columns;
            const owner = cells[ownerColumn];
            const scope = cells[scopeColumn];
            const note = cells.filter((cell, index) => cell && index !== ownerColumn && index !== scopeColumn).join(' · ');
            if (owner && scope) {
                entries.push({
                    owner: truncate(owner, 48),
                    scope,
                    note: truncate(note, 120),
                    sourcePath,
                    line: i + 1,
                });
            }
            if (entries.length >= 16) break;
            continue;
        }
        columns = undefined;
        // Bullet style: - **Codex**: `src/...` — note
        const bullet = /^[-*]\s+\*\*([^*]+)\*\*\s*[:—–-]\s*(.+)$/.exec(trimmed);
        if (bullet?.[1] && bullet?.[2]) {
            const parts = bullet[2].split(/\s+[—–-]\s+/);
            entries.push({
                owner: truncate(stripMarkdown(bullet[1]), 48),
                scope: truncate(stripMarkdown(parts[0] ?? bullet[2]), 96),
                note: truncate(stripMarkdown(parts.slice(1).join(' — ')), 120),
                sourcePath,
                line: i + 1,
            });
            if (entries.length >= 16) break;
        }
    }
    return entries;
}

function ownershipTableCells(line: string): string[] | null {
    if (!line.startsWith('|') || !line.endsWith('|')) return null;
    return line.slice(1, -1).split(/(?<!\\)\|/).map((cell) => stripMarkdown(cell.replaceAll('\\|', '|')));
}

function extractBacktickPaths(text: string): string[] {
    const found: string[] = [];
    const seen = new Set<string>();
    const re = /`([A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)+\.[A-Za-z0-9]+)`/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
        const candidate = match[1]?.trim();
        if (!candidate || seen.has(candidate)) continue;
        if (/\.md$/i.test(candidate)) continue;
        seen.add(candidate);
        found.push(candidate);
        if (found.length >= 12) break;
    }
    return found;
}

function extractPhaseInfo(project: ProjectRecord): {
    activePhase: WorkspaceActivePhase | null;
    nextItems: WorkspacePlanTask[];
    recentDone: WorkspacePlanTask[];
    activePhasePaths: Set<string>;
} {
    const livePlan = project.source.type === 'local'
        ? readProjectSourceDocument(project, project.index.planPath)
        : null;
    const planText = project.source.type === 'local' ? livePlan?.content : project.index.planMarkdown;
    // An explicitly non-status roadmap cannot substantiate an active phase.
    if (!planText || /durum taşımaz|does not track (?:current )?status/i.test(planText.slice(0, 1200))) {
        return { activePhase: null, nextItems: [], recentDone: [], activePhasePaths: new Set() };
    }
    const scanned = scanRoadmapText(planText);
    const groups = scanned.groups;

    if (!groups.length) {
        return { activePhase: null, nextItems: [], recentDone: [], activePhasePaths: new Set() };
    }

    // Active phase: prefer the last group that has open/partial items or waiting-go,
    // otherwise the very last group in the roadmap.
    const activeGroup =
        [...groups].reverse().find((g) => g.items.some((item) => item.status !== 'done') || g.gateStatus === 'waiting-go')
        ?? groups.at(-1)!;

    let doneCount = 0;
    let partialCount = 0;
    let openCount = 0;
    for (const item of activeGroup.items) {
        if (item.status === 'done') doneCount += 1;
        else if (item.status === 'partial') partialCount += 1;
        else openCount += 1;
    }

    const activePhase: WorkspaceActivePhase = {
        heading: stripMarkdown(activeGroup.heading),
        doneCount,
        partialCount,
        openCount,
        blockedCount: 0, // Checkboxes have three states. Approval is tracked by gateStatus.
        totalCount: activeGroup.items.length,
        gateStatus: activeGroup.gateStatus ?? null,
        acceptance: null,
    };

    const nextItems: WorkspacePlanTask[] = [];
    for (const item of activeGroup.items) {
        if (item.status === 'done') continue;
        nextItems.push({
            id: item.id,
            title: truncate(stripMarkdown(item.title), 140),
            status: item.status,
            phaseHeading: activePhase.heading,
            line: item.line,
            detail: '',
        });
        if (nextItems.length >= 8) break;
    }

    const allDone: WorkspacePlanTask[] = [];
    for (const group of groups) {
        const heading = stripMarkdown(group.heading);
        for (const item of group.items) {
            if (item.status !== 'done') continue;
            allDone.push({
                id: item.id,
                title: truncate(stripMarkdown(item.title), 140),
                status: 'done',
                phaseHeading: heading,
                line: item.line,
                detail: '',
            });
        }
    }
    const recentDone = allDone.slice(-6).reverse();

    const activePhasePaths = new Set<string>();
    for (const item of activeGroup.items) {
        for (const path of extractBacktickPaths(item.title)) {
            activePhasePaths.add(path);
        }
    }

    return { activePhase, nextItems, recentDone, activePhasePaths };
}

function workspaceDiagramInput(project: ProjectRecord) {
    return {
        projectId: project.id,
        sourceRoot: project.source.type === 'local' ? project.source.root : undefined,
        remoteUrl:
            project.source.type === 'local'
                ? project.source.remoteUrl
                : `https://github.com/${project.source.owner}/${project.source.repo}`,
        branch: project.index.branch,
        commit: project.index.commit,
        revisionKind: project.index.revisionKind,
        revision: project.index.revision,
        verifyLocalRevision: project.source.type === 'local',
        groups: project.index.groups,
    };
}

export async function explainSingleProjectFile(
    project: ProjectRecord,
    requestedPath: string,
): Promise<WorkspaceFileCard | null> {
    const doc = await readAllowedWorkspaceSource(project, requestedPath);
    if (!doc) return null;

    let nodeId: string | null = null;
    let inboundCount: number | null = null;
    let outboundCount: number | null = null;
    let testPaths: string[] = [];
    let phaseHeading: string | null = null;

    if (project.source.type === 'local') {
        const diagram = await buildProjectDiagram(workspaceDiagramInput(project));
        if (diagram.measurable) {
            const node = diagram.receipt.graph.nodes.find((n) => n.path === doc.path);
            if (node) {
                nodeId = node.id;
                inboundCount = diagram.receipt.graph.edges.filter((e) => e.to === node.id).length;
                outboundCount = diagram.receipt.graph.edges.filter((e) => e.from === node.id).length;
                const ev = diagram.receipt.nodeEvidence[node.id];
                testPaths = ev?.testPaths ?? [];
                phaseHeading = ev?.phaseHeading ?? null;
            }
        }
    }

    return explainProjectFile({
        path: doc.path,
        content: doc.content,
        nodeId,
        inboundCount,
        outboundCount,
        testPaths,
        phaseHeading,
        canOpenSource: project.source.type === 'local',
    });
}

// Match tracked filenames against the active document. These are hints, never
// dependency measurements. Only the displayed shortlist may be previewed.
async function taskFiles(project: ProjectRecord, brief: Awaited<ReturnType<typeof buildProjectBrief>>) {
    if (project.source.type !== 'local') return [];
    const root = project.source.root;
    const phase = brief.headline.toLowerCase().match(/([a-z]{3,})\s+(\d+[a-z]?)/);
    const tokens = (brief.headline + ' ' + brief.summary).toLowerCase().match(/[a-z][a-z0-9]{2,}|\b[a-z]\d+\b/g) ?? [];
    const words = [...new Set(tokens)].filter(w => !['main','test','src','js','com','docs','app','bir'].includes(w));
    if (!words.length) return [];
    try {
        const { stdout } = await promisify(execFile)('git', ['-C',root,'ls-files','-z'], {
            windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 4000, encoding: 'utf8',
        });
        const paths = stdout.split('\0').filter(p => /^(src|frontend|backend|functions|kokpit|packages|app|services|scripts)\/[^:]+[.][cm]?[jt]sx?$/i.test(p)
            && !/(^|\/)(?:\.|dist\/|node_modules\/|build\/|coverage\/)|(?:secret|credential|private|password)/i.test(p));
        const matches = paths.map(path => {
            const name = path.split('/').pop()!.split('.').slice(0,-1).join('.').toLowerCase();
            const score = (phase && name.includes(phase[1]! + phase[2]!) ? 100 : 0) + words.reduce((sum,w,i) => sum + (name.includes(w) ? (i === 0 ? 20 : i < 3 ? 5 : 1) : 0),0);
            return {path,score};
        }).filter(x => x.score).sort((a,b) => b.score-a.score || a.path.length-b.path.length);
        const selected = new Set<string>();
        for (const {path} of matches.slice(0,6)) {
            const stem = path.replace(/\.[^/]*$/, '');
            const sibling = paths.find(p => p.startsWith(stem+'.') && !/\.(test|spec)\./i.test(p));
            if (sibling) selected.add(sibling);
            selected.add(path);
        }
        return [...selected].slice(0,6).flatMap(path => {
            const file = readMeasuredCodeFile(project,path);
            if (!file) return [];
            const testPaths = [...selected].filter(p => p !== path && p.startsWith(path.replace(/\.[^/]*$/, '')+'.') && /\.(test|spec)\./i.test(p));
            const test = testPaths[0] && readMeasuredCodeFile(project,testPaths[0]);
            const testCases = test ? [...test.content.matchAll(/^\s*(?:it|test)\(\s*['"]([^'"\r\n]{1,140})['"]/gm)]
                .slice(0,3).map(match => match[1]!) : [];
            return [{...explainProjectFile({
                path, content:file.content, nodeId:null, inboundCount:null, outboundCount:null,
                testPaths, phaseHeading:null, canOpenSource:true,
            }),testCases}];
        });
    } catch { return []; }
}

export async function buildWorkspaceSummary(
    project: ProjectRecord,
    deps?: { now?: () => Date; quick?: boolean },
): Promise<WorkspaceTaskSummaryType> {
    const nowFn = deps?.now ?? (() => new Date());
    const generatedAt = nowFn().toISOString();
    const brief = await buildProjectBrief(project, { now: nowFn });
    const { activePhase, nextItems, recentDone, activePhasePaths } = extractPhaseInfo(project);
    const limitations: BriefLimitation[] = [...brief.limitations];

    // 1. Discover real related documents in the project
    const relatedDocs: WorkspaceDocRef[] = [];
    const seenDocPaths = new Set<string>();
    const docList: Array<{ path: string; kind: WorkspaceDocRef['kind'] }> = [
        { path: brief.source.path, kind: brief.source.kind === 'plan-doc' || brief.source.kind === 'github-plan' ? 'plan' : 'status' },
        { path: project.index.planPath, kind: 'plan' },
        ...DOC_CANDIDATES,
    ];
    for (const candidate of docList) {
        const normalized = candidate.path.replaceAll('\\', '/');
        if (seenDocPaths.has(normalized)) continue;
        const loaded = readAllowedDoc(project, normalized);
        if (!loaded) continue;
        seenDocPaths.add(loaded.path);
        const meta = firstDocTitleAndSummary(loaded.content, loaded.path);
        relatedDocs.push({
            path: loaded.path,
            title: meta.title,
            kind: candidate.kind,
            lineCount: loaded.lineCount,
            summary: meta.summary,
        });
        if (relatedDocs.length >= 10) break;
    }

    // 2. Read real ownership file if present (never invent fake agent rows)
    const ownershipDoc = project.source.type === 'local'
        ? readAllowedDoc(project, '.agents/dosya-sahipligi.md')
        : null;
    const ownershipEntries = ownershipDoc
        ? parseOwnershipMarkdown(ownershipDoc.path, ownershipDoc.content)
        : [];
    const ownershipNote = ownershipDoc
        ? ownershipEntries.length > 0
            ? {
                tr: `${ownershipDoc.path} belgesinden salt-okunur okundu. Canlı ajan kilidi Aşama 2'de eklenir.`,
                en: `Read-only entries parsed from ${ownershipDoc.path}. Live agent locking arrives in Stage 2.`,
            }
            : {
                tr: `${ownershipDoc.path} bulundu ancak standart tablo/madde sahiplik satırı saptanmadı; kaynağı açıp doğrudan inceleyebilirsiniz.`,
                en: `${ownershipDoc.path} was found, but no standard table/bullet ownership rows were detected; open the document to inspect it directly.`,
            }
        : {
            tr: 'Projede .agents/dosya-sahipligi.md bulunmadı. Uydurma ajan satırı gösterilmez; canlı koordinasyon Aşama 2 kapsamındadır.',
            en: 'No .agents/dosya-sahipligi.md file found in this project. No fake agent rows are shown; live coordination is planned for Stage 2.',
        };

    // 3. Build deterministic plain-language key file cards from measured graph (cache-backed!)
    const keyFiles: WorkspaceFileCard[] = deps?.quick ? await taskFiles(project, brief) : [];
    const usedPaths = new Set<string>();

    if (!deps?.quick && project.source.type === 'local') {
        const diagram = await buildProjectDiagram(workspaceDiagramInput(project));

        if (diagram.measurable) {
            const inbound = new Map<string, number>();
            const outbound = new Map<string, number>();
            for (const edge of diagram.receipt.graph.edges) {
                inbound.set(edge.to, (inbound.get(edge.to) ?? 0) + 1);
                outbound.set(edge.from, (outbound.get(edge.from) ?? 0) + 1);
            }
            const activeHeading = activePhase?.heading ?? null;
            const scored = diagram.receipt.graph.nodes
                .filter((node) => Boolean(node.path))
                .map((node) => {
                    const ev = diagram.receipt.nodeEvidence[node.id];
                    const inCount = inbound.get(node.id) ?? 0;
                    const outCount = outbound.get(node.id) ?? 0;
                    const matchesActivePhase = Boolean(
                        (activeHeading && ev?.phaseHeading && stripMarkdown(ev.phaseHeading) === activeHeading)
                        || (node.path && activePhasePaths.has(node.path)),
                    );
                    const score = (matchesActivePhase ? 1000 : 0) + inCount * 12 + outCount * 2;
                    return { node, ev, inCount, outCount, score };
                })
                .sort((a, b) => b.score - a.score || (a.node.path ?? '').localeCompare(b.node.path ?? ''));

            for (const candidate of scored.slice(0, 12)) {
                const path = candidate.node.path!;
                if (usedPaths.has(path)) continue;
                usedPaths.add(path);
                const fileDoc = readMeasuredCodeFile(project, path);
                keyFiles.push(explainProjectFile({
                    path,
                    content: fileDoc?.content ?? null,
                    nodeId: candidate.node.id,
                    inboundCount: candidate.inCount,
                    outboundCount: candidate.outCount,
                    testPaths: candidate.ev?.testPaths ?? [],
                    phaseHeading: candidate.ev?.phaseHeading ?? null,
                    canOpenSource: Boolean(fileDoc),
                }));
            }
        } else if (!limitations.some((l) => l.code === 'graph-unmeasured')) {
            limitations.push({
                code: 'graph-unmeasured',
                tr: `Dosya bağımlılık etkisi ölçülemedi (${diagram.reason}); yalnızca belge referansları listelenir.`,
                en: `File dependency impact could not be measured (${diagram.reason}); only document references are listed.`,
            });
        }
    }

    // Fallback when diagram wasn't measurable: surface explicitly mentioned code paths from active phase/brief
    if (keyFiles.length === 0) {
        const mentioned = [...activePhasePaths, ...extractBacktickPaths(brief.summary)];
        for (const path of mentioned) {
            if (usedPaths.has(path)) continue;
            usedPaths.add(path);
            keyFiles.push(explainProjectFile({
                path,
                content: null,
                nodeId: null,
                inboundCount: null,
                outboundCount: null,
                testPaths: [],
                phaseHeading: activePhase?.heading ?? null,
                canOpenSource: false,
            }));
            if (keyFiles.length >= 12) break;
        }
    }

    return WorkspaceTaskSummary.parse({
        schemaVersion: 1,
        projectId: project.id,
        displayName: brief.displayName,
        branch: project.branch,
        commit: project.index.commit,
        connectionState: project.connectionState,
        sourceType: project.source.type,
        brief,
        activePhase,
        nextItems,
        recentDone,
        keyFiles,
        relatedDocs,
        ownership: {
            sourcePath: ownershipDoc?.path ?? null,
            entries: ownershipEntries,
            note: ownershipNote,
        },
        limitations: limitations.slice(0, 8),
        generatedAt,
    });
}
