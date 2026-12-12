import { z } from 'zod';

export const BriefStatusKind = z.enum([
    'approval-pending',
    'acceptance-open',
    'waiting-go',
    'in-progress',
    'ready',
    'unmeasured',
]);
export type BriefStatusKind = z.infer<typeof BriefStatusKind>;

export const BriefSourceKind = z.enum(['profile-doc', 'status-doc', 'plan-doc', 'github-plan']);
export type BriefSourceKind = z.infer<typeof BriefSourceKind>;

export const BriefSourceRef = z.object({
    path: z.string().min(1),
    section: z.string().nullable().default(null),
    line: z.number().int().positive().default(1),
    kind: BriefSourceKind,
}).strict();
export type BriefSourceRef = z.infer<typeof BriefSourceRef>;

export const BriefStep = z.object({
    label: z.string().min(1),
    highlight: z.boolean().default(false),
    detail: z.string().optional(),
}).strict();
export type BriefStep = z.infer<typeof BriefStep>;

export const BriefLimitation = z.object({
    code: z.string().min(1),
    tr: z.string().min(1),
    en: z.string().min(1),
}).strict();
export type BriefLimitation = z.infer<typeof BriefLimitation>;

export const ProjectBrief = z.object({
    schemaVersion: z.literal(1),
    projectId: z.string().min(1),
    projectName: z.string().min(1),
    displayName: z.string().min(1),
    monogram: z.string().min(1).max(3),
    repoLabel: z.string().min(1),
    branch: z.string().min(1),
    commit: z.string().min(1),
    connectionState: z.enum(['ready', 'stale', 'error']),
    sourceType: z.enum(['local', 'github']),
    readStatus: z.enum(['live-doc', 'indexed-plan', 'unreadable']),
    statusKind: BriefStatusKind,
    headline: z.string().min(1),
    substatus: z.string(),
    summary: z.string(),
    steps: z.array(BriefStep).max(4),
    source: BriefSourceRef,
    pendingDecisionsCount: z.number().int().nonnegative(),
    limitations: z.array(BriefLimitation).max(6),
    sessionBriefMarkdown: z.string().min(1),
    generatedAt: z.string().datetime(),
}).strict();
export type ProjectBrief = z.infer<typeof ProjectBrief>;

export const PortfolioBriefResponse = z.object({
    schemaVersion: z.literal(1),
    generatedAt: z.string().datetime(),
    projects: z.array(ProjectBrief),
}).strict();
export type PortfolioBriefResponse = z.infer<typeof PortfolioBriefResponse>;

export const ProjectProfileConfig = z.object({
    displayName: z.string().trim().min(1).max(64).optional(),
    statusDocs: z.array(z.string().trim().min(1)).max(8).optional(),
}).strict();
export type ProjectProfileConfig = z.infer<typeof ProjectProfileConfig>;
