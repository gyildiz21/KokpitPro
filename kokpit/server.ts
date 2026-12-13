import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { basename, dirname, extname, relative, resolve, sep, posix, win32 } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPortfolioBrief, buildProjectBrief, readProjectSourceDocument } from './brief/service';
import { buildWorkspaceSummary, explainSingleProjectFile, readAllowedWorkspaceSource } from './workspace/service';
import { buildProjectDiagram } from './diagram/diagram-service';
import { computeDelta } from './delta/compute';
import { DeltaHistoryStore } from './delta/history';
import { DeltaResult, type BaseRevision } from './delta/schema';
import { isolatedCompliance as buildCompliance } from './importgraph/isolated';
import { applyClosures, ComplianceClosureStore } from './check/closures';
import { ComplianceReport, ClosureRequest, type Violation } from './check/schema';
import {
    buildConflictEnvelope,
    buildCoverageEnvelope,
    buildDeltaEnvelope,
    buildSliceEnvelope,
    buildSyncEnvelope,
    buildViolationEnvelope,
    createExplainAiProvider,
    explainAiFallback,
    mergeAiExplanation,
    type AiMergeMeta,
    type ExplanationEnvelope,
    type ExplanationSubjectKind,
} from './explain';
import { GithubVerificationError, githubAuthConfiguration, indexGithubProject, type GithubProjectInput } from './projects/github';
import { indexLocalProject, refreshProjectFreshness, type LocalProjectInput } from './projects/local';
import { ProjectRegistry } from './projects/registry';
import type { ProjectRecord, RegistryFile } from './projects/schema';
import { buildRemapReport } from './remap/service';
import {
    isCloudLocalRoute,
    isCloudStaticPathAllowed,
    isRequestAuthorized,
    isTrustedHost,
    isTrustedMutationOrigin,
    resolveRuntimeConfig,
} from './runtime/config';
import { resolveUiAssets, type UiAssets } from './ui/assets';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RUNTIME = resolveRuntimeConfig();
const PORT = RUNTIME.port;
const HOST = RUNTIME.host;
const KEEP_ALIVE_TIMEOUT_MS = 65_000;
const HEADERS_TIMEOUT_MS = 66_000;
const registry = new ProjectRegistry();
const deltaHistory = new DeltaHistoryStore(registry.dataDir);
const complianceClosures = new ComplianceClosureStore(registry.dataDir);
const MAX_BODY = 64 * 1024;
let uiAssets: UiAssets | null = null;

const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
};

class HttpError extends Error {
    constructor(readonly status: number, message: string, readonly code?: string, readonly retryAfter?: string) { super(message); }
}

/**
 * Dilim 2.1: GitHub doğrulama hataları ALGILANABİLİR durum koduyla taşınır;
 * anonim özel repo 404 olarak kalır (500'e gömülmez), UI dürüst yetki durumu
 * gösterir. Kod alanı makine sözleşmesidir; sır taşımaz.
 */
export function githubVerificationHttpStatus(error: GithubVerificationError): number {
    return error.status === 0 ? 502 : error.status;
}

function toHttpError(error: unknown): unknown {
    if (error instanceof GithubVerificationError) {
        return new HttpError(githubVerificationHttpStatus(error), error.message, `github-${error.reasonCode}`, error.retryAfter);
    }
    return error;
}

export function isStaticPathBlocked(pathname: string): boolean {
    const envSegment = /(^|\/)\.env(\.|$)/.test(pathname);
    return pathname.includes('\0')
        || pathname.startsWith('/.git')
        || pathname.startsWith('/.kokpit')
        || pathname.startsWith('/node_modules')
        || pathname === '/dist'
        || pathname.startsWith('/dist/')
        || pathname === '/gitdiagram'
        || pathname.startsWith('/gitdiagram/')
        || envSegment;
}

function parseCsvList(raw: string | undefined): string[] {
    if (!raw) return [];
    return raw.split(',').map((entry) => entry.trim()).filter(Boolean);
}

function normalizeOrigin(raw: string): string | null {
    try {
        const parsed = new URL(raw.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        return parsed.origin.toLowerCase();
    } catch {
        return null;
    }
}

function hostFromOrigin(raw: string): string | null {
    try {
        const parsed = new URL(raw.trim());
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        return parsed.host.toLowerCase();
    } catch {
        return null;
    }
}

export function isAllowedHostHeader(
    hostHeader: string | undefined,
    configuredHost = HOST,
    configuredPort = PORT,
    extraHostsOrTrusted: string | ReadonlySet<string> | undefined = process.env.KOKPIT_ALLOWED_HOSTS,
    extraOriginsRaw = process.env.KOKPIT_ALLOWED_ORIGINS,
): boolean {
    const normalized = (hostHeader || '').trim().toLowerCase();
    if (extraHostsOrTrusted && typeof extraHostsOrTrusted !== 'string') {
        if (isTrustedHost(hostHeader, { ...RUNTIME, trustedHosts: extraHostsOrTrusted })) return true;
        if (RUNTIME.mode === 'cloud') return false;
        const tunnelAllowed = new Set<string>();
        for (const host of parseCsvList(process.env.KOKPIT_ALLOWED_HOSTS)) {
            tunnelAllowed.add(host.toLowerCase());
        }
        for (const origin of parseCsvList(extraOriginsRaw)) {
            const host = hostFromOrigin(origin);
            if (host) tunnelAllowed.add(host);
        }
        return tunnelAllowed.has(normalized);
    }
    const allowed = new Set([
        `${configuredHost.toLowerCase()}:${configuredPort}`,
        `127.0.0.1:${configuredPort}`,
        `localhost:${configuredPort}`,
    ]);
    for (const host of parseCsvList(extraHostsOrTrusted)) {
        allowed.add(host.toLowerCase());
    }
    for (const origin of parseCsvList(extraOriginsRaw)) {
        const host = hostFromOrigin(origin);
        if (host) allowed.add(host);
    }
    return allowed.has(normalized);
}

export function isAllowedOrigin(
    originHeader: string | undefined,
    configuredHost = HOST,
    configuredPort = PORT,
    extraOriginsRaw = process.env.KOKPIT_ALLOWED_ORIGINS,
): boolean {
    if (!originHeader) return true;
    const normalized = normalizeOrigin(originHeader);
    if (!normalized) return false;
    const allowed = new Set([
        `http://${configuredHost.toLowerCase()}:${configuredPort}`,
        `http://127.0.0.1:${configuredPort}`,
        `http://localhost:${configuredPort}`,
    ]);
    for (const origin of parseCsvList(extraOriginsRaw)) {
        const candidate = normalizeOrigin(origin);
        if (candidate) allowed.add(candidate);
    }
    return allowed.has(normalized);
}

/**
 * Node 20'nin 5 saniyelik varsayılan keep-alive penceresi, yoğun ölçüm
 * sırasında bekleyen istemcinin kapanmış sokete POST göndermesine yol açabilir.
 * Başlık penceresini keep-alive'dan biraz uzun tutarak yarım kapanma yarışını
 * engelleriz; istek çalışma süresi sınırı Node'un ayrı requestTimeout'udur.
 */
export function configureHttpTransport(server: Server): Server {
    server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
    server.headersTimeout = HEADERS_TIMEOUT_MS;
    return server;
}

/**
 * Dilim 4: `/api/projects/:id/remap` rota eşleyicisi — saf ve testlenebilir
 * (isStaticPathBlocked deseni). Tam eşleşmede kodu çözülmüş proje kimliğini,
 * diğer tüm yollarda null döndürür.
 */
export function remapRouteProjectId(pathname: string): string | null {
    const remapMatch = /^\/api\/projects\/([^/]+)\/remap$/.exec(pathname);
    if (!remapMatch?.[1]) return null;
    try {
        return decodeURIComponent(remapMatch[1]);
    } catch {
        // Bozuk yüzde-kodlu istemci girdisi sunucu hatası değildir; rota
        // eşleşmemiş sayılır ve normal 404 akışına bırakılır.
        return null;
    }
}

const EXPLAIN_KINDS: readonly ExplanationSubjectKind[] = ['violation', 'sync', 'conflict', 'coverage', 'plan-slice', 'delta-item'];

/**
 * Dilim 5.2: `/api/projects/:id/explain` sorgu çözümleyicisi — saf ve
 * testlenebilir (remapRouteProjectId deseni). Geçerli kind + zorunlu id
 * (delta-item için ek phase+item) dışındaki her isteği reddeder.
 */
export function explainRouteQuery(url: URL): { kind: ExplanationSubjectKind; id: string; phase: string | null; item: string | null } | null {
    const kind = url.searchParams.get('kind');
    if (!kind || !EXPLAIN_KINDS.includes(kind as ExplanationSubjectKind)) return null;
    const id = (url.searchParams.get('id') ?? '').trim();
    if (!id && kind !== 'coverage') return null;
    const phase = url.searchParams.get('phase');
    const item = url.searchParams.get('item');
    if (kind === 'delta-item' && (!phase || !item)) return null;
    return { kind: kind as ExplanationSubjectKind, id, phase, item };
}

/**
 * Plan bölümündeki ilk "Kabul" satırını sade metin olarak çıkarır. Markdown
 * süsü atılır; kabul cümlesi yoksa null döner — uydurulmaz (DESIGN D2#3).
 */
export function sliceAcceptanceText(planMarkdown: string, heading: string): string | null {
    const lines = planMarkdown.split(/\r?\n/);
    const headingIndex = lines.findIndex((line) => /^#{1,6}\s+/.test(line) && (line.replace(/^#{1,6}\s+/, '').trim() === heading.trim()));
    if (headingIndex < 0) return null;
    const headingLevel = (/^#{1,6}\s/.exec(lines[headingIndex] ?? '')?.[0] ?? '# ').length - 1;
    for (let index = headingIndex + 1; index < lines.length; index += 1) {
        const line = lines[index] ?? '';
        const nextHeading = /^#{1,6}\s+/.exec(line);
        if (nextHeading && (nextHeading[0]?.length ?? 1) - 1 <= headingLevel) break;
        // Yalnız gerçek "Kabul:" etiket satırı kabul metnidir; "kabul" sözcüğünü
        // içeren checkbox maddeleri (ör. "- [ ] **Kabul:** ...") kabul DEĞİLDİR.
        const label = /^\s*(?:-\s*)?(?:\*\*)?\s*Kabul\s*:\s*(?:\*\*)?\s*(.*)$/i.exec(line);
        if (!label) continue;
        const parts = [label[1] ?? ''];
        for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
            const continuation = lines[cursor] ?? '';
            if (!/^\s{2,}\S/.test(continuation) || /^\s*-\s/.test(continuation)) break;
            parts.push(continuation.trim());
        }
        const text = parts.join(' ').replace(/\*\*/g, '').trim();
        if (!text) continue;
        return text.length > 600 ? `${text.slice(0, 597)}…` : text;
    }
    return null;
}

export interface ExplainBuildDeps {
    report?: ComplianceReport;
    delta?: DeltaResult;
    provider?: ReturnType<typeof createExplainAiProvider>;
    now?: () => Date;
}

/**
 * Dilim 5.2 açıklama projection'ı: ComplianceReport / DeltaResult / plan
 * grupları gibi ölçülmüş gerçekleri tüketir, ExplanationEnvelope v1 üretir
 * ve varsa yapılandırılmış AI sağlayıcısının önerisini ayrı katman olarak
 * birleştirir (hatada deterministik zarf korunur). Ölçülen girdiler asla
 * değiştirilmez; zarf hiçbir ciddiyeti/durumu/sayacı alterne edemez.
 */
export async function buildProjectExplain(
    project: ProjectRecord,
    query: { kind: ExplanationSubjectKind; id: string; phase: string | null; item: string | null },
    deps: ExplainBuildDeps = {},
): Promise<ExplanationEnvelope> {
    const sourceRevision = project.index.revision ?? project.index.commit ?? project.index.indexedAt ?? 'unindexed';
    const envelope = await buildDeterministicExplain(project, query, deps, sourceRevision);
    const provider = deps.provider !== undefined ? deps.provider : createExplainAiProvider(process.env);
    if (!provider) return envelope;
    const generatedAt = (deps.now ?? (() => new Date()))().toISOString();
    const meta: AiMergeMeta = { provider: provider.id, model: provider.model, sourceRevision: envelope.sourceRevision, generatedAt };
    try {
        const proposal = await provider.generate({
            projectId: envelope.projectId,
            sourceRevision: envelope.sourceRevision,
            subjectKind: envelope.subjectKind,
            subjectId: envelope.subjectId,
            measured: envelope,
        });
        return mergeAiExplanation(envelope, proposal, meta);
    } catch {
        // Sağlayıcı hatası deterministik açıklamayı bozmaz; teknik hata
        // kullanıcı kanıtı gibi taşınmaz (DESIGN D8.4).
        return explainAiFallback(new Error('explain-ai-provider-failed'), envelope);
    }
}

async function buildDeterministicExplain(
    project: ProjectRecord,
    query: { kind: ExplanationSubjectKind; id: string; phase: string | null; item: string | null },
    deps: ExplainBuildDeps,
    sourceRevision: string,
): Promise<ExplanationEnvelope> {
    if (query.kind === 'delta-item') {
        const delta = deps.delta ?? await buildProjectDelta(project, query.phase as string, query.item as string);
        return buildDeltaEnvelope(delta, { projectId: project.id, sourceRevision: delta.baseRevision.revision ?? sourceRevision });
    }
    if (query.kind === 'plan-slice') {
        const match = /^Dilim-([0-9]+(?:\.[0-9]+)?)$/.exec(query.id);
        const heading = project.index.groups.find((group) => {
            // Kimlik "Dilim-5.2" biçimindeyse başlık metniyle eşle; değilse doğrudan başlık ara.
            // Sürüm öneki kısmi eşleşemez: "Dilim-5" isteği "Dilim 5.2" başlığıyla eşleşmez.
            if (!match?.[1]) return group.heading === query.id;
            return new RegExp(`^Dilim\\s+${match[1].replace('.', '\\.')}(?![0-9.])`).test(group.heading);
        });
        if (!heading) throw new HttpError(404, `Plan slice not found: ${query.id}`);
        const counts = { done: 0, partial: 0, open: 0, blocked: 0 };
        for (const item of heading.items) {
            if (item.status === 'done') counts.done += 1;
            else if (item.status === 'partial') counts.partial += 1;
            else counts.open += 1;
        }
        const acceptance = sliceAcceptanceText(project.index.planMarkdown, heading.heading);
        return buildSliceEnvelope({
            projectId: project.id,
            sourceRevision,
            phaseId: query.id,
            heading: heading.heading,
            counts,
            acceptanceText: acceptance ? { tr: acceptance, en: acceptance } : undefined,
        });
    }
    const report = deps.report ?? applyClosures(await buildCompliance(project), complianceClosures.list(project.id));
    if (query.kind === 'coverage') return buildCoverageEnvelope(report);
    if (query.kind === 'violation') {
        const violation: Violation | undefined = report.violations.find((candidate) => candidate.id === query.id);
        if (!violation) throw new HttpError(404, `Violation not found: ${query.id}`);
        return buildViolationEnvelope(report, violation);
    }
    if (query.kind === 'sync') {
        const entry = report.sync.find((candidate) => candidate.sliceId === query.id);
        if (!entry) throw new HttpError(404, `Sync record not found: ${query.id}`);
        return buildSyncEnvelope(report, entry);
    }
    const conflict = report.conflicts.find((candidate) => candidate.id === query.id);
    if (!conflict) throw new HttpError(404, `Conflict not found: ${query.id}`);
    return buildConflictEnvelope(report, conflict);
}

function json(response: ServerResponse, status: number, payload: unknown): void {
    response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(payload));
}

async function body<T>(request: IncomingMessage): Promise<T> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > MAX_BODY) throw new HttpError(413, 'Request body is too large.');
        chunks.push(buffer);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as T; }
    catch { throw new HttpError(400, 'Request body must be valid JSON.'); }
}

function assertSameOrigin(request: IncomingMessage): void {
    if (RUNTIME.mode === 'cloud') {
        if (!isTrustedMutationOrigin(request.headers.origin, RUNTIME)) {
            throw new HttpError(403, 'Cross-origin mutations are not allowed.');
        }
        return;
    }
    if (!isTrustedMutationOrigin(request.headers.origin, RUNTIME) && !isAllowedOrigin(request.headers.origin)) {
        throw new HttpError(403, 'Cross-origin mutations are not allowed.');
    }
}

function findProject(id: string): ProjectRecord {
    const project = registry.read().projects.find((candidate) => candidate.id === id);
    if (!project || (RUNTIME.mode === 'cloud' && project.source.type === 'local')) {
        throw new HttpError(404, `Project not found: ${id}`);
    }
    return project;
}

function diagramInputFor(project: ProjectRecord) {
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

function receiptBaseRevision(project: ProjectRecord): BaseRevision {
    const kind = project.index.revisionKind ?? 'commit';
    const revision = project.index.revision ?? project.index.commit;
    return { kind, revision, commit: project.index.commit, branch: project.index.branch };
}

export function visibleRegistry(current: RegistryFile, mode = RUNTIME.mode): RegistryFile {
    if (mode !== 'cloud') return current;
    const projects = current.projects.filter((project) => project.source.type === 'github');
    const activeProjectId = projects.some((project) => project.id === current.activeProjectId)
        ? current.activeProjectId
        : projects[0]?.id ?? null;
    return { ...current, activeProjectId, projects };
}

async function registryWithLiveFreshness() {
    const current = visibleRegistry(registry.read());
    return {
        ...current,
        projects: await Promise.all(current.projects.map((project) => (
            project.source.type === 'local' ? refreshProjectFreshness(project) : project
        ))),
    };
}

async function recordDiagramSnapshot(project: ProjectRecord): Promise<void> {
    if (project.source.type !== 'local') return;
    const diagram = await buildProjectDiagram(diagramInputFor(project));
    if (!diagram.measurable) return;
    deltaHistory.record(
        project.id,
        project.index.revision ?? project.index.commit,
        diagram.receipt.graph,
    );
}

/**
 * Dilim 3 delta hesabı. Ölçüm aynı diyagram disipliniyle (canlı makbuz
 * doğrulaması) alınır; ölçülemez durumlar sahte boş başarı olarak GİZLENMEZ.
 */
async function buildProjectDelta(project: ProjectRecord, phaseHeading: string, itemKey: string) {
    const receipt = {
        branch: project.index.branch,
        commit: project.index.commit,
        revisionKind: project.index.revisionKind,
        revision: project.index.revision,
        groups: project.index.groups,
    };
    if (project.source.type !== 'local') {
        return computeDelta({
            projectId: project.id, phaseHeading, itemKey,
            receipt, diagram: null, liveRevision: null,
        });
    }
    const basis = await buildProjectDiagram(diagramInputFor(project));
    if (basis.measurable) {
        // verifyLocalRevision:true tazeliği kanıtladı → canlı == temel revizyon.
        return computeDelta({
            projectId: project.id, phaseHeading, itemKey,
            receipt,
            diagram: basis.receipt,
            liveRevision: receiptBaseRevision(project),
            baselineDiagram: deltaHistory.baselineFor(
                project.id,
                project.index.revision ?? project.index.commit,
            ),
        });
    }
    if (basis.reason === 'stale-receipt' && basis.currentRevision) {
        const current = basis.currentRevision;
        return computeDelta({
            projectId: project.id, phaseHeading, itemKey,
            receipt, diagram: null,
            liveRevision: { kind: current.kind, revision: current.revision, commit: current.commit, branch: current.branch },
        });
    }
    // Diğer ölçülememe nedenleri dürüst sözleşmeyle taşınır; sahte içerik yok.
    return DeltaResult.parse({
        schemaVersion: 1,
        projectId: project.id,
        itemId: `${phaseHeading}::${itemKey}`,
        phaseHeading,
        mode: 'unmeasurable',
        baseRevision: receiptBaseRevision(project),
        declaredPaths: [],
        affectedNodeIds: [],
        affectedPaths: [],
        affectedTests: [],
        proposedNodes: [],
        addedEdges: [],
        removedEdges: [],
        evidenceKind: 'none',
        reasons: [{ code: 'no-mapping', message: `delta-basis-unavailable:${basis.reason}` }],
        durationMs: 0,
    });
}

async function reindex(project: ProjectRecord, snapshot = true): Promise<ProjectRecord> {
    try {
        const updated = project.source.type === 'local'
            ? await indexLocalProject({ path: project.source.root, planPath: project.index.planPath, name: project.name }, project)
            : await indexGithubProject({ repository: `${project.source.owner}/${project.source.repo}`, branch: project.branch, planPath: project.index.planPath, name: project.name }, project);
        registry.upsert(updated);
        if (snapshot) await recordDiagramSnapshot(updated);
        return updated;
    } catch (error) {
        const stale = { ...project, connectionState: 'stale' as const, updatedAt: new Date().toISOString(), lastError: error instanceof Error ? error.message : String(error) };
        registry.upsert(stale);
        throw error;
    }
}

async function api(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean> {
    if (!url.pathname.startsWith('/api/')) return false;
    if (request.method !== 'GET' && request.method !== 'HEAD') assertSameOrigin(request);
    if (RUNTIME.mode === 'cloud' && isCloudLocalRoute(url.pathname, request.method)) {
        throw new HttpError(403, 'Local repository paths are disabled in cloud mode.');
    }

    if (request.method === 'GET' && url.pathname === '/api/health') {
        json(response, 200, { ok: true, mode: RUNTIME.mode, github: githubAuthConfiguration() });
        return true;
    }
    if (request.method === 'GET' && url.pathname === '/api/projects') {
        json(response, 200, await registryWithLiveFreshness());
        return true;
    }
    if (request.method === 'GET' && url.pathname === '/api/portfolio/brief') {
        const fresh = await registryWithLiveFreshness();
        json(response, 200, await buildPortfolioBrief(fresh.projects));
        return true;
    }
    if (request.method === 'POST' && url.pathname === '/api/portfolio/refresh') {
        const input = await body<{ projectIds?: string[] }>(request);
        const requested = Array.isArray(input.projectIds)
            ? new Set(input.projectIds)
            : null;
        const fresh = await registryWithLiveFreshness();
        const refreshedIds: string[] = [];
        const errors: Array<{ projectId: string; error: string }> = [];
        for (const project of fresh.projects) {
            if (requested && !requested.has(project.id)) continue;
            if (project.source.type === 'local' && project.connectionState === 'ready') continue;
            try {
                // Portfolio refresh must not start a full dependency scan.
                await reindex(project, false);
                refreshedIds.push(project.id);
            } catch (error) {
                errors.push({
                    projectId: project.id,
                    error: error instanceof Error ? error.message : String(error),
                });
            }
        }
        const updated = await registryWithLiveFreshness();
        const brief = await buildPortfolioBrief(updated.projects);
        json(response, 200, { ...brief, refreshedIds, errors });
        return true;
    }
    const briefMatch = /^\/api\/projects\/([^/]+)\/brief$/.exec(url.pathname);
    if (request.method === 'GET' && briefMatch?.[1]) {
        const project = await refreshProjectFreshness(findProject(decodeURIComponent(briefMatch[1])));
        json(response, 200, await buildProjectBrief(project));
        return true;
    }
    const sourceMatch = /^\/api\/projects\/([^/]+)\/source$/.exec(url.pathname);
    if (request.method === 'GET' && sourceMatch?.[1]) {
        const project = findProject(decodeURIComponent(sourceMatch[1]));
        const requestedPath = url.searchParams.get('path');
        if (!requestedPath) throw new HttpError(400, 'path query parameter is required.');
        const doc = readProjectSourceDocument(project, requestedPath)
            ?? await readAllowedWorkspaceSource(project, requestedPath);
        if (!doc) throw new HttpError(404, `Source document not accessible: ${requestedPath}`);
        json(response, 200, doc);
        return true;
    }
    const workspaceMatch = /^\/api\/projects\/([^/]+)\/workspace$/.exec(url.pathname);
    if (request.method === 'GET' && workspaceMatch?.[1]) {
        const project = await refreshProjectFreshness(findProject(decodeURIComponent(workspaceMatch[1])));
        json(response, 200, await buildWorkspaceSummary(project, { quick: url.searchParams.get("mode") === "quick" }));
        return true;
    }
    const planMatch = /^\/api\/projects\/([^/]+)\/plan$/.exec(url.pathname);
    if (request.method === 'GET' && planMatch?.[1]) {
        const project = findProject(decodeURIComponent(planMatch[1]));
        response.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(project.index.planMarkdown);
        return true;
    }
    // Dilim 2: gerçek import-grafından ölçümlü diyagram. Yerel kökü olmayan
    // kaynakta measurable:false döner — tahmin üretilmez.
    const diagramMatch = /^\/api\/projects\/([^/]+)\/diagram$/.exec(url.pathname);
    if (request.method === 'GET' && diagramMatch?.[1]) {
        const project = findProject(decodeURIComponent(diagramMatch[1]));
        const diagram = await buildProjectDiagram(diagramInputFor(project));
        if (diagram.measurable) {
            deltaHistory.record(
                project.id,
                project.index.revision ?? project.index.commit,
                diagram.receipt.graph,
            );
        }
        json(response, 200, diagram);
        return true;
    }
    // Dilim 3: seçili bileşik plan maddesinin kanıta dayalı delta ön-görünümü.
    // Bayat makbuz HTTP hatası DEĞİLDİR: 200 + mode:'unmeasurable' +
    // code:'stale-receipt' döner; UI yeniden indeks eylemi sunar.
    const deltaMatch = /^\/api\/projects\/([^/]+)\/delta$/.exec(url.pathname);
    if (request.method === 'GET' && deltaMatch?.[1]) {
        const project = findProject(decodeURIComponent(deltaMatch[1]));
        const phase = url.searchParams.get('phase');
        const item = url.searchParams.get('item');
        if (!phase || !item) throw new HttpError(400, 'phase and item query parameters are required.');
        json(response, 200, { delta: await buildProjectDelta(project, phase, item) });
        return true;
    }
    // Dilim 5: canlı uyum raporu. cache:no-store; her çağrı canlı hesaplar ve
    // kapatma denetim kayıtlarını uygular. Kapatılmış ihlaller aktif sağlık
    // bantlarına sayılmaz; "Gerekçeyle kapalı" kuyruğuna düşer.
    const complianceMatch = /^\/api\/projects\/([^/]+)\/compliance$/.exec(url.pathname);
    if (request.method === 'GET' && complianceMatch?.[1]) {
        const project = findProject(decodeURIComponent(complianceMatch[1]));
        const report = await buildCompliance(project);
        json(response, 200, { report: applyClosures(report, complianceClosures.list(project.id)) });
        return true;
    }
    const complianceCloseMatch = /^\/api\/projects\/([^/]+)\/compliance\/close$/.exec(url.pathname);
    if (request.method === 'POST' && complianceCloseMatch?.[1]) {
        const project = findProject(decodeURIComponent(complianceCloseMatch[1]));
        let input: ClosureRequest;
        try {
            input = ClosureRequest.parse(await body(request));
        } catch {
            throw new HttpError(400, 'violationId, justification and by are required; justification cannot be empty.');
        }
        const report = await buildCompliance(project);
        const violation = report.violations.find((candidate) => candidate.id === input.violationId);
        if (!violation) throw new HttpError(404, `Violation not found: ${input.violationId}`);
        if (violation.state === 'closed' || complianceClosures.list(project.id).some((closure) => closure.violationId === input.violationId)) {
            throw new HttpError(409, `Violation is already closed: ${input.violationId}`);
        }
        complianceClosures.add({
            projectId: project.id,
            sourceRevision: report.sourceRevision,
            violationId: violation.id,
            closedAt: new Date().toISOString(),
            closedBy: input.by,
            justification: input.justification,
            rule: violation.rule,
            targetPath: violation.targetPath,
            severity: violation.severity,
        });
        json(response, 200, { report: applyClosures(report, complianceClosures.list(project.id)) });
        return true;
    }
    // Dilim 5.2 + Aşama 1B: açıklama katmanı. `?path=...` (kind yokken) Aşama 1B
    // sade dil dosya kartını döndürür; `?kind=...` Dilim 5.2 ExplanationEnvelope
    // sözleşmesini çalıştırır. İki yüzey birbirini bozmaz.
    const explainMatch = /^\/api\/projects\/([^/]+)\/explain$/.exec(url.pathname);
    if (request.method === 'GET' && explainMatch?.[1]) {
        const projectId = decodeURIComponent(explainMatch[1]);
        const requestedPath = url.searchParams.get('path');
        if (requestedPath && !url.searchParams.has('kind')) {
            const project = await refreshProjectFreshness(findProject(projectId));
            const card = await explainSingleProjectFile(project, requestedPath);
            if (!card) throw new HttpError(404, `File not accessible: ${requestedPath}`);
            json(response, 200, card);
            return true;
        }
        const project = findProject(projectId);
        const query = explainRouteQuery(url);
        if (!query) throw new HttpError(400, 'kind must be one of violation|sync|conflict|coverage|plan-slice|delta-item; id is required (phase and item for delta-item).');
        json(response, 200, { envelope: await buildProjectExplain(project, query) });
        return true;
    }
    // Dilim 4: kanıta dayalı remap önerileri. Ölçüm canlı yerel çalışma
    // ağacında yapılır; bayat makbuz ve yerel checkout yokluğu HTTP hatası
    // DEĞİLDİR: 200 + measurement:'unmeasurable' + neden kodları döner;
    // ölçülemez durum sahte boş başarıyla GİZLENMEZ.
    const remapProjectId = request.method === 'GET' ? remapRouteProjectId(url.pathname) : null;
    if (remapProjectId) {
        const project = findProject(remapProjectId); // bilinmeyen kimlik → 404
        json(response, 200, { report: await buildRemapReport(project) });
        return true;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects/verify/local') {
        json(response, 200, await indexLocalProject(await body<LocalProjectInput>(request)));
        return true;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects/verify/github') {
        json(response, 200, await indexGithubProject(await body<GithubProjectInput>(request)));
        return true;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects/local') {
        const project = await indexLocalProject(await body<LocalProjectInput>(request));
        const stored = registry.upsert(project, !registry.read().activeProjectId);
        await recordDiagramSnapshot(project);
        json(response, 201, stored);
        return true;
    }
    if (request.method === 'POST' && url.pathname === '/api/projects/github') {
        const project = await indexGithubProject(await body<GithubProjectInput>(request));
        json(response, 201, visibleRegistry(registry.upsert(project, !visibleRegistry(registry.read()).activeProjectId)));
        return true;
    }
    if (request.method === 'PUT' && url.pathname === '/api/projects/active') {
        const input = await body<{ projectId?: string }>(request);
        if (!input.projectId) throw new HttpError(400, 'projectId is required.');
        findProject(input.projectId);
        json(response, 200, visibleRegistry(registry.setActive(input.projectId)));
        return true;
    }
    const reindexMatch = /^\/api\/projects\/([^/]+)\/reindex$/.exec(url.pathname);
    if (request.method === 'POST' && reindexMatch?.[1]) {
        json(response, 200, await reindex(findProject(decodeURIComponent(reindexMatch[1]))));
        return true;
    }
    const deleteMatch = /^\/api\/projects\/([^/]+)$/.exec(url.pathname);
    if (request.method === 'DELETE' && deleteMatch?.[1]) {
        const projectId = decodeURIComponent(deleteMatch[1]);
        findProject(projectId);
        const updated = registry.remove(projectId);
        deltaHistory.remove(projectId);
        complianceClosures.remove(projectId);
        json(response, 200, visibleRegistry(updated));
        return true;
    }
    throw new HttpError(404, 'API route not found.');
}

function serveStatic(request: IncomingMessage, response: ServerResponse, url: URL): void {
    const pathname = decodeURIComponent(url.pathname === '/' ? '/arayuz-onizleme.html' : url.pathname);
    if (RUNTIME.mode === 'cloud' && !isCloudStaticPathAllowed(pathname)) {
        throw new HttpError(404, 'Not found.');
    }
    if (pathname === '/assets/map-flow.js' || pathname === '/assets/map-flow.css') {
        if (!uiAssets) throw new HttpError(503, 'UI assets are not ready.');
        const javascript = pathname.endsWith('.js');
        const content = javascript ? uiAssets.mapFlowJs : uiAssets.mapFlowCss;
        response.writeHead(200, {
            'Content-Type': javascript ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8',
            'Cache-Control': 'no-store',
        });
        response.end(request.method === 'HEAD' ? undefined : content);
        return;
    }
    // K1 güvenlik yaması (hazirlik-auditi §1.5): gizli anahtar/bağımlılık ağaçları
    // asla servis edilmez. Referans motorun .env dosyası da bu sınıra dahildir.
    if (isStaticPathBlocked(pathname)) throw new HttpError(404, 'Not found.');
    const path = resolve(ROOT, `.${pathname}`);
    const rel = relative(ROOT, path);
    if (rel === '..' || rel.startsWith(`..${sep}`)) throw new HttpError(403, 'Path is outside the application root.');
    if (!existsSync(path) || !statSync(path).isFile()) throw new HttpError(404, 'Not found.');
    response.writeHead(200, { 'Content-Type': MIME[extname(path).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    if (request.method === 'HEAD') response.end(); else createReadStream(path).pipe(response);
}

async function bootstrap(): Promise<void> {
    if (RUNTIME.mode === 'cloud') return;
    if (registry.read().projects.length) return;
    const current = await indexLocalProject({ path: ROOT, planPath: 'PLAN.md', name: 'KokpitPro' });
    registry.upsert(current, true);
    await recordDiagramSnapshot(current);
}

export function isDirectEntry(argv1: string | undefined, moduleUrl: string, platform = process.platform): boolean {
    if (!argv1) return false;
    const windows = platform === 'win32';
    const paths = windows ? win32 : posix;
    const entry = paths.resolve(argv1);
    const current = paths.normalize(fileURLToPath(moduleUrl, { windows }));
    return windows ? entry.toLowerCase() === current.toLowerCase() : entry === current;
}

export async function startServer(): Promise<void> {
    const preferPrebuilt = basename(dirname(fileURLToPath(import.meta.url))).toLowerCase() === 'dist';
    uiAssets = await resolveUiAssets(ROOT, { preferPrebuilt });
    await bootstrap();
    // K1: Host header doğrulaması — DNS-rebinding'e karşı (auditi §1.5).
    const server = configureHttpTransport(createServer(async (request, response) => {
        try {
            const hostHeader = (request.headers.host || '').trim().toLowerCase();
            if (!isAllowedHostHeader(hostHeader, HOST, PORT, RUNTIME.trustedHosts)) {
                throw new HttpError(403, 'Forbidden host.');
            }
            const url = new URL(request.url || '/', `http://${hostHeader}`);
            if (url.pathname !== '/api/health' && !isRequestAuthorized(request.headers, RUNTIME)) {
                response.setHeader('WWW-Authenticate', 'Basic realm="KokpitPro staging", charset="UTF-8"');
                throw new HttpError(401, 'Authentication required.');
            }
            if (await api(request, response, url)) return;
            if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
            serveStatic(request, response, url);
        } catch (error) {
            const mapped = toHttpError(error);
            const status = mapped instanceof HttpError ? mapped.status : 500;
            const code = mapped instanceof HttpError ? mapped.code : undefined;
            const retryAfter = mapped instanceof HttpError ? mapped.retryAfter : undefined;
            json(response, status, {
                error: mapped instanceof Error ? mapped.message : String(mapped),
                ...(code ? { code } : {}),
                ...(retryAfter ? { retryAfter } : {}),
            });
        }
    }));
    let shuttingDown = false;
    const shutdown = () => {
        if (shuttingDown) return;
        shuttingDown = true;
        server.close(() => { process.exit(0); });
        server.closeIdleConnections?.();
        setTimeout(() => process.exit(0), 5_000).unref();
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    server.listen(PORT, HOST, () => {
        console.log(`KokpitPro ready: http://${HOST}:${PORT}/arayuz-onizleme.html`);
        if (RUNTIME.mode === 'local') console.log(`Registry: ${registry.filePath}`);
    });
}

if (isDirectEntry(process.argv[1], import.meta.url)) {
    startServer().catch((error) => { console.error(error); process.exitCode = 1; });
}
