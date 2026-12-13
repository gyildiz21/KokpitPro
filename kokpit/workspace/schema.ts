import { z } from 'zod';
import { BriefLimitation, ProjectBrief } from '../brief/schema';

export const LocalizedText = z.object({
    tr: z.string().min(1),
    en: z.string().min(1),
}).strict();
export type LocalizedText = z.infer<typeof LocalizedText>;

export const WorkspaceFileCard = z.object({
    path: z.string().min(1),
    basename: z.string().min(1),
    groupId: z.enum([
        'interface',
        'runtime',
        'analysis',
        'integration',
        'data',
        'automation',
        'delivery',
        'shared',
    ]),
    nodeId: z.string().nullable().default(null),
    plainTitle: LocalizedText,
    plainSummary: LocalizedText,
    impactNote: LocalizedText,
    docComment: z.string().nullable().default(null),
    exportedSymbols: z.array(z.string().min(1)).max(8),
    inboundCount: z.number().int().nonnegative().nullable(),
    outboundCount: z.number().int().nonnegative().nullable(),
    testPaths: z.array(z.string().min(1)).max(8),
    testCases: z.array(z.string().min(1)).max(3).optional(),
    phaseHeading: z.string().nullable().default(null),
    lineCount: z.number().int().nonnegative().nullable(),
    canOpenSource: z.boolean(),
}).strict();
export type WorkspaceFileCard = z.infer<typeof WorkspaceFileCard>;

export const WorkspaceDocRef = z.object({
    path: z.string().min(1),
    title: z.string().min(1),
    kind: z.enum(['status', 'plan', 'agents', 'design', 'spec', 'ownership', 'decisions']),
    lineCount: z.number().int().nonnegative(),
    summary: z.string(),
}).strict();
export type WorkspaceDocRef = z.infer<typeof WorkspaceDocRef>;

export const WorkspaceOwnershipEntry = z.object({
    owner: z.string().min(1),
    scope: z.string().min(1),
    note: z.string(),
    sourcePath: z.string().min(1),
    line: z.number().int().positive(),
}).strict();
export type WorkspaceOwnershipEntry = z.infer<typeof WorkspaceOwnershipEntry>;

export const WorkspaceActivePhase = z.object({
    heading: z.string().min(1),
    doneCount: z.number().int().nonnegative(),
    partialCount: z.number().int().nonnegative(),
    openCount: z.number().int().nonnegative(),
    blockedCount: z.number().int().nonnegative(),
    totalCount: z.number().int().nonnegative(),
    gateStatus: z.string().nullable(),
    acceptance: z.string().nullable(),
}).strict();
export type WorkspaceActivePhase = z.infer<typeof WorkspaceActivePhase>;

export const WorkspacePlanTask = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    status: z.enum(['done', 'partial', 'open', 'blocked']),
    phaseHeading: z.string().min(1),
    line: z.number().int().positive(),
    detail: z.string(),
}).strict();
export type WorkspacePlanTask = z.infer<typeof WorkspacePlanTask>;

export const WorkspaceTaskSummary = z.object({
    schemaVersion: z.literal(1),
    projectId: z.string().min(1),
    displayName: z.string().min(1),
    branch: z.string().min(1),
    commit: z.string().min(1),
    connectionState: z.enum(['ready', 'stale', 'error']),
    sourceType: z.enum(['local', 'github']),
    brief: ProjectBrief,
    activePhase: WorkspaceActivePhase.nullable(),
    nextItems: z.array(WorkspacePlanTask).max(8),
    recentDone: z.array(WorkspacePlanTask).max(6),
    keyFiles: z.array(WorkspaceFileCard).max(12),
    relatedDocs: z.array(WorkspaceDocRef).max(10),
    ownership: z.object({
        sourcePath: z.string().nullable(),
        entries: z.array(WorkspaceOwnershipEntry).max(16),
        note: LocalizedText,
    }).strict(),
    limitations: z.array(BriefLimitation).max(8),
    generatedAt: z.string().datetime(),
}).strict();
export type WorkspaceTaskSummary = z.infer<typeof WorkspaceTaskSummary>;
