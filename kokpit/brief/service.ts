import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import type { ProjectRecord } from '../projects/schema';
import { extractProjectBrief, type CandidateDocument } from './extract';
import {
    PortfolioBriefResponse,
    ProjectProfileConfig,
    type PortfolioBriefResponse as PortfolioBriefResponseType,
    type ProjectBrief,
    type ProjectProfileConfig as ProjectProfileConfigType,
} from './schema';

const DEFAULT_STATUS_CANDIDATES = [
    '.agents/SIMDI.md',
    '.agents/NOW.md',
    'SIMDI.md',
] as const;

const MAX_DOC_BYTES = 512 * 1024;

function isInside(root: string, target: string): boolean {
    const rel = relative(root, target);
    return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function isBlockedRelativePath(posixPath: string): boolean {
    return /(^|\/)(?:\.git|node_modules|dist|\.env(?:\.[^/]*)?|\.kokpit\/data)(?:\/|$)/i.test(posixPath)
        || /[:\0]/.test(posixPath);
}

function isDocument(path: string): boolean {
    return /\.(?:md|markdown|mdx|txt)$/i.test(path) && !isBlockedRelativePath(path);
}

function safeReadLocalFile(root: string, relativePath: string): { path: string; content: string } | null {
    const cleaned = relativePath.trim().replaceAll('\\', '/');
    if (!cleaned || cleaned.split('/').some((seg) => !seg || seg === '.' || seg === '..')) return null;
    if (cleaned !== '.kokpit/profile.json' && !isDocument(cleaned)) return null;
    try {
        const canonicalRoot = realpathSync.native(resolve(root));
        const candidate = resolve(canonicalRoot, cleaned);
        if (!existsSync(candidate)) return null;
        const canonicalTarget = realpathSync.native(candidate);
        if (!isInside(canonicalRoot, canonicalTarget)) return null;
        const actual = relative(canonicalRoot, canonicalTarget).split(sep).join('/');
        if (actual !== cleaned || isBlockedRelativePath(actual)) return null;
        const stats = statSync(canonicalTarget);
        if (!stats.isFile() || stats.size > MAX_DOC_BYTES) return null;
        return {
            path: relative(canonicalRoot, canonicalTarget).split(sep).join('/'),
            content: readFileSync(canonicalTarget, 'utf8'),
        };
    } catch {
        return null;
    }
}

function loadProjectProfile(root: string): ProjectProfileConfigType | null {
    const raw = safeReadLocalFile(root, '.kokpit/profile.json');
    if (!raw) return null;
    try {
        return ProjectProfileConfig.parse(JSON.parse(raw.content));
    } catch {
        return null;
    }
}

export interface ProjectSourceDocument {
    projectId: string;
    path: string;
    content: string;
    lineCount: number;
    sourceType: 'local' | 'github';
}

export function readProjectSourceDocument(project: ProjectRecord, requestedPath: string): ProjectSourceDocument | null {
    const cleaned = requestedPath.trim().replaceAll('\\', '/');
    if (!cleaned || cleaned.split('/').some((seg) => !seg || seg === '.' || seg === '..')) return null;
    if (!isDocument(cleaned)) return null;

    if (project.source.type === 'github') {
        if (cleaned !== project.index.planPath.replaceAll('\\', '/')) return null;
        const content = project.index.planMarkdown;
        return {
            projectId: project.id,
            path: project.index.planPath,
            content,
            lineCount: content.split(/\r?\n/).length,
            sourceType: 'github',
        };
    }

    const allowed = [project.index.planPath, ...DEFAULT_STATUS_CANDIDATES,
        ...(loadProjectProfile(project.source.root)?.statusDocs ?? [])];
    if (!allowed.some(path => path.replaceAll('\\', '/') === cleaned)) return null;
    const file = safeReadLocalFile(project.source.root, cleaned);
    if (!file) return null;
    return {
        projectId: project.id,
        path: file.path,
        content: file.content,
        lineCount: file.content.split(/\r?\n/).length,
        sourceType: 'local',
    };
}

export async function buildProjectBrief(
    project: ProjectRecord,
    deps?: { now?: () => Date },
): Promise<ProjectBrief> {
    const generatedAt = (deps?.now ?? (() => new Date()))().toISOString();
    const repoLabel = project.source.type === 'local'
        ? basename(project.source.root)
        : `${project.source.owner}/${project.source.repo}`;

    const documents: CandidateDocument[] = [];
    const seen = new Set<string>();
    let displayName: string | undefined;

    if (project.source.type === 'local') {
        const profile = loadProjectProfile(project.source.root);
        displayName = profile?.displayName;
        for (const rel of profile?.statusDocs ?? []) {
            if (!isDocument(rel.replaceAll('\\', '/'))) continue;
            const loaded = safeReadLocalFile(project.source.root, rel);
            if (loaded && !seen.has(loaded.path)) {
                seen.add(loaded.path);
                documents.push({ path: loaded.path, content: loaded.content, kind: 'profile-doc' });
            }
        }
        for (const rel of DEFAULT_STATUS_CANDIDATES) {
            const loaded = safeReadLocalFile(project.source.root, rel);
            if (loaded && !seen.has(loaded.path)) {
                seen.add(loaded.path);
                documents.push({ path: loaded.path, content: loaded.content, kind: 'status-doc' });
            }
        }
        const livePlan = isDocument(project.index.planPath) && safeReadLocalFile(project.source.root, project.index.planPath);
        if (livePlan && !seen.has(livePlan.path)) {
            seen.add(livePlan.path);
            documents.push({ path: livePlan.path, content: livePlan.content, kind: 'plan-doc' });
        }
    }

    if (project.source.type === 'github') {
        documents.push({
            path: project.index.planPath,
            content: project.index.planMarkdown,
            kind: 'github-plan',
        });
    }

    return extractProjectBrief({
        project,
        documents,
        displayName,
        repoLabel,
        generatedAt,
    });
}

export async function buildPortfolioBrief(
    projects: ProjectRecord[],
    deps?: { now?: () => Date },
): Promise<PortfolioBriefResponseType> {
    const generatedAt = (deps?.now ?? (() => new Date()))().toISOString();
    const briefs = await Promise.all(projects.map((project) => buildProjectBrief(project, { now: () => new Date(generatedAt) })));
    return PortfolioBriefResponse.parse({
        schemaVersion: 1,
        generatedAt,
        projects: briefs,
    });
}
