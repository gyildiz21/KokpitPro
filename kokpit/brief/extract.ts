import { scanRoadmapText } from '../parser/roadmap';
import type { ProjectRecord } from '../projects/schema';
import {
    ProjectBrief,
    type BriefLimitation,
    type BriefSourceKind,
    type BriefStatusKind,
    type BriefStep,
    type ProjectBrief as ProjectBriefType,
} from './schema';

export interface CandidateDocument {
    path: string;
    content: string;
    kind: BriefSourceKind;
}

export interface ExtractBriefInput {
    project: ProjectRecord;
    documents: CandidateDocument[];
    displayName?: string;
    repoLabel: string;
    generatedAt: string;
}

interface MarkdownSection {
    heading: string;
    level: number;
    line: number;
    sectionTag: string | null;
    bodyLines: string[];
    bodyStartLine: number;
}

const HEADING_RE = /^(#{1,4})\s+(.+?)\s*$/;
const CHECKBOX_LINE_RE = /^\s*-\s*\[( |x|X|~)\]\s+/;
const TABLE_HEADING_RE = /(?:yaşayan\s+)?durum\s+tablosu|status\s+table/i;
const LIVE_STATUS_HEADING_RE = /g[üu]ncel\s+durum|şimdi|simdi|aktif\s+durum|aktif\s+iş|canlı\s+kabul|son\s+durum|current\s+status|now\b|active\s+work/i;
const PENDING_DECISION_HEADING_RE = /bekleyen\s+karar|açık\s+karar|pending\s+decision|open\s+decision/i;
const APPROVAL_RE = /patron\s+onayı\s+bekl|onay\s+bekl|onay\s+gerektir|merge\s+.*onay|approval\s+pending|waiting\s+for\s+approval/i;
const ACCEPTANCE_RE = /canlı\s+kabul.*açık|kabul\s+açık|canlı\s+prova|live\s+acceptance/i;
const WAITING_GO_RE = /\b(?:harici\s+)?GO\s+(?:bekliyor|bekleniyor|bekler|waiting)\b/i;
const DATED_ENTRY_RE = /^(?:\d{1,2}\s+[A-Za-zÇĞİÖŞÜçğıöşü]+|\d{4}-\d{2}-\d{2})\s+\*\*(.+?)\*\*(.*)$/;
const UNMEASURED_INLINE_RE = /\*\*(?:Ölçülmeyen|Doğrulanmadı)\s*:\*\*\s*([^.\n]+)|`Doğrulanmadı:\s*([^`]+)`/i;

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

function deriveMonogram(name: string): string {
    const words = name
        .replace(/[^A-Za-z0-9ÇĞİÖŞÜçğıöşü]+/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    if (words.length >= 2) {
        return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toLocaleUpperCase('en-US');
    }
    const single = words[0] ?? 'KP';
    const camel = single.match(/[A-Z]/g);
    if (camel && camel.length >= 2) {
        return `${camel[0]}${camel[1]}`;
    }
    return single.slice(0, 2).toLocaleUpperCase('en-US');
}

function sectionTagFromHeading(heading: string): string | null {
    const explicit = /§\s*\d+(?:\.\d+)?/.exec(heading);
    if (explicit) return explicit[0].replace(/\s+/g, '');
    const numbered = /^(\d+(?:\.\d+)?)\.\s/.exec(heading);
    if (numbered?.[1]) return `§${numbered[1]}`;
    return truncate(stripMarkdown(heading), 32) || null;
}

function parseSections(markdown: string): MarkdownSection[] {
    const lines = markdown.split(/\r?\n/);
    const sections: MarkdownSection[] = [];
    let current: MarkdownSection | null = null;
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? '';
        const match = HEADING_RE.exec(line);
        if (match) {
            current = {
                heading: match[2]?.trim() ?? '',
                level: match[1]?.length ?? 2,
                line: i + 1,
                sectionTag: sectionTagFromHeading(match[2]?.trim() ?? ''),
                bodyLines: [],
                bodyStartLine: i + 2,
            };
            sections.push(current);
            continue;
        }
        if (current) current.bodyLines.push(line);
    }
    return sections;
}

function classifyStatus(text: string): BriefStatusKind {
    if (APPROVAL_RE.test(text)) return 'approval-pending';
    if (ACCEPTANCE_RE.test(text)) return 'acceptance-open';
    if (WAITING_GO_RE.test(text)) return 'waiting-go';
    if (/tamamlandı|kapandı|hazır|ready/i.test(text)) return 'in-progress';
    return 'in-progress';
}

function extractArrowChainSteps(text: string): BriefStep[] {
    // Matches explicit ordered flows such as "#293 → #294 → #295" or "P2a + ödeme → Aynı hesap → C10 canlı prova"
    const arrowMatch = /([^.;\n()]{2,36}(?:\s*(?:→|->)\s*[^.;\n()]{2,36}){1,3})/.exec(text);
    if (!arrowMatch?.[1]) return [];
    const parts = arrowMatch[1]
        .split(/\s*(?:→|->)\s*/)
        .map((part) => stripMarkdown(part).replace(/^(?:s[ıi]ra|ak[ıi]ş|ad[ıi]mlar|order|flow|steps)(?:\s*:\s*|\s+)/i, '').trim())
        .filter((part) => part.length >= 2 && part.length <= 36);
    if (parts.length < 2) return [];
    return parts.slice(0, 3).map((label, index) => ({
        label: truncate(label, 28),
        highlight: index === 0,
    }));
}

function extractDatedEntries(lines: string[]) {
    return lines.flatMap((raw, index) => {
        const match = DATED_ENTRY_RE.exec(raw.trim());
        if (!match?.[1]) return [];
        return [{ date: raw.trim().split('**')[0]!.trim(), index,
            title: stripMarkdown(match[1]), rest: stripMarkdown(match[2] ?? ''), full: stripMarkdown(raw) }];
    });
}

// Column identities matter: a historical mention of "open" is not a live gate.
function acceptanceRow(section: MarkdownSection) {
    const rows = section.bodyLines.map(line => line.trim().replace(/^\||\|$/g, '')
        .split(/(?<!\\)\|/).map(stripMarkdown));
    const header = rows.findIndex(row => row.some(cell => /^(canlı kabul|live acceptance)$/i.test(cell)));
    if (header < 0) return;
    const columns = rows[header]!;
    const gate = columns.findIndex(cell => /^(canlı kabul|live acceptance)$/i.test(cell));
    const next = columns.findIndex(cell => /sonraki sonuç|next (step|outcome)/i.test(cell));
    const name = columns.findIndex(cell => /^(paket|package|iş|task)$/i.test(cell));
    if (name < 0 || next < 0) return;
    const index = rows.findIndex((row, i) => i > header && row.length === columns.length &&
        row[name] && /^(açık|open)$/i.test(row[gate] ?? ''));
    if (index < 0) return;
    const row = rows[index]!;
    return { headline: truncate(row[name]!, 72), substatus: 'Canlı kabul açık',
        summary: truncate(row[next]!, 260), steps: [], statusKind: 'acceptance-open' as const,
        line: section.bodyStartLine + index, sectionTag: section.sectionTag,
        unmeasuredNote: extractUnmeasuredNote(row[next]!) };
}

function extractSentences(text: string, maxCount = 2): string {
    const clean = stripMarkdown(text)
        .replace(/^\([^)]*\)\.?\s*/, '')
        .trim();
    if (!clean) return '';
    const parts = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
    return truncate(parts.slice(0, maxCount).join(' '), 210);
}

function extractBulletSteps(lines: string[]): BriefStep[] {
    const steps: BriefStep[] = [];
    for (const raw of lines) {
        const bullet = /^\s*(?:[-*]|\d+\.)\s+(?:\[([ xX~])\]\s+)?(.+)$/.exec(raw);
        if (!bullet?.[2]) continue;
        if (bullet[1] === 'x' || bullet[1] === 'X') continue;
        const clean = stripMarkdown(bullet[2]);
        const short = clean.split(/[:—–.]/)[0]?.trim() || clean;
        if (short.length < 3) continue;
        steps.push({
            label: truncate(short, 28),
            highlight: steps.length === 0,
            detail: truncate(clean, 120),
        });
        if (steps.length >= 3) break;
    }
    return steps;
}

function extractUnmeasuredNote(text: string): string | null {
    const match = UNMEASURED_INLINE_RE.exec(text);
    const captured = match?.[1] || match?.[2];
    return captured ? truncate(stripMarkdown(captured), 110) : null;
}

function extractFromLiveSection(
    doc: CandidateDocument,
    section: MarkdownSection,
): {
    statusKind: BriefStatusKind;
    headline: string;
    substatus: string;
    summary: string;
    steps: BriefStep[];
    line: number;
    sectionTag: string | null;
    unmeasuredNote: string | null;
} {
    const table = acceptanceRow(section);
    if (table) return table;
    const bodyText = section.bodyLines.join('\n');
    const datedEntries = extractDatedEntries(section.bodyLines);
    const unmeasuredNote = extractUnmeasuredNote(bodyText);

    if (datedEntries.length > 0) {
        const top = datedEntries[0]!;
        const statusKind = classifyStatus(top.full);
        const rawTitle = top.title.split(':')[0]?.trim() || top.title;
        const headline = truncate(rawTitle, 72);
        const substatus = statusKind === 'approval-pending'
            ? 'Onay bekliyor'
            : statusKind === 'acceptance-open'
                ? 'Canlı kabul açık'
                : statusKind === 'waiting-go'
                    ? 'GO bekliyor'
                    : truncate(top.title.split(':')[1]?.trim() || 'Güncel kayıt', 60);
        const summary = extractSentences(top.rest || top.title, 2);

        // Only explicit sequences from the current date are dependencies.
        const current = datedEntries.filter(entry => entry.date === top.date);
        const sequence = current.map(entry =>
            /(?:^|\s)(?:sıra|akış|adımlar|order|flow|steps)\s*:?\s+([^.;\n]+)/i.exec(entry.full)?.[1]
            ?? /#\d+(?:\s*(?:→|->)\s*#\d+)+/.exec(entry.full)?.[0]
        ).find(value => value && /→|->/.test(value));
        const prChain = sequence?.match(/#\d+(?:\s*(?:→|->)\s*#\d+)+/)?.[0];
        const steps = sequence ? extractArrowChainSteps(prChain ?? sequence) : [];

        return {
            statusKind,
            headline,
            substatus,
            summary,
            steps,
            line: section.bodyStartLine + top.index,
            sectionTag: section.sectionTag,
            unmeasuredNote,
        };
    }

    const nonEmptyLines = section.bodyLines.map((line) => line.trim()).filter(Boolean);
    const statusKind = classifyStatus(`${section.heading}\n${bodyText}`);
    const headline = truncate(stripMarkdown(section.heading).replace(/^\d+\.\s*/, ''), 72);
    const firstParagraph = nonEmptyLines.find((line) => !line.startsWith('-') && !line.startsWith('*') && !line.startsWith('>')) ?? '';
    const substatusLine = nonEmptyLines.find((line) => /tamamlandı|hazır|bekliyor|açık|prova|onay/i.test(line)) ?? '';
    const substatus = truncate(
        stripMarkdown(substatusLine).split(/[.!]/)[0] || (statusKind === 'approval-pending' ? 'Onay bekliyor' : 'Aktif durum'),
        64,
    );
    const summary = extractSentences(firstParagraph || bodyText, 2);
    const arrowSteps = extractArrowChainSteps(bodyText);
    const steps = arrowSteps.length >= 2 ? arrowSteps : extractBulletSteps(section.bodyLines);

    return {
        statusKind,
        headline: headline || 'Aktif durum',
        substatus,
        summary,
        steps,
        line: section.line,
        sectionTag: section.sectionTag,
        unmeasuredNote,
    };
}

function buildSessionBriefMarkdown(params: {
    displayName: string;
    repoLabel: string;
    branch: string;
    commit: string;
    connectionState: string;
    headline: string;
    substatus: string;
    summary: string;
    steps: BriefStep[];
    sourcePath: string;
    sourceSection: string | null;
    sourceLine: number;
    limitations: BriefLimitation[];
}): string {
    const lines: string[] = [
        `# ${params.displayName} — Oturum Başlangıç Brifingi`,
        '',
        `- **Repo / Dal:** \`${params.repoLabel}\` · \`${params.branch}\` (\`${params.commit.slice(0, 8)}\`, durum: \`${params.connectionState}\`)`,
        `- **Kaynak:** \`${params.sourcePath}${params.sourceSection ? ` ${params.sourceSection}` : ''}\` (satır ${params.sourceLine})`,
        `- **Aktif Konu:** ${params.headline}${params.substatus ? ` — ${params.substatus}` : ''}`,
    ];
    if (params.summary) {
        lines.push(`- **Özet:** ${params.summary}`);
    }
    if (params.steps.length) {
        lines.push('', '## Sıradaki Adımlar / Bağımlılıklar');
        for (const step of params.steps) {
            lines.push(`- ${step.label}${step.detail && step.detail !== step.label ? ` — ${step.detail}` : ''}`);
        }
    }
    if (params.limitations.length) {
        lines.push('', '## Ölçüm Sınırları (Doğrulama Notu)');
        for (const lim of params.limitations) {
            lines.push(`- ${lim.tr}`);
        }
    }
    return `${lines.join('\n')}\n`;
}

export function extractProjectBrief(input: ExtractBriefInput): ProjectBriefType {
    const { project, documents, repoLabel, generatedAt } = input;
    const displayName = input.displayName?.trim() || project.name;
    const monogram = deriveMonogram(displayName);
    const limitations: BriefLimitation[] = [];

    const hasCheckboxesInPlan = project.index.planMarkdown
        .split(/\r?\n/)
        .some((line) => CHECKBOX_LINE_RE.test(line));
    if (!hasCheckboxesInPlan && project.index.summary.itemCount > 0) {
        limitations.push({
            code: 'non-checkbox-plan',
            tr: `Plandaki ${project.index.summary.itemCount} madde açık görev sayısını göstermiyor (checkbox biçiminde değil).`,
            en: `The ${project.index.summary.itemCount} items in the plan do not represent open tasks (non-checkbox format).`,
        });
    }
    if (project.connectionState === 'stale') {
        limitations.push({
            code: 'stale-receipt',
            tr: 'İndeks makbuzu canlı çalışma ağacından geride; yeniden indeksleme önerilir.',
            en: 'Index receipt is behind the live working tree; re-indexing is recommended.',
        });
    }
    if (project.source.type === 'github') {
        limitations.push({
            code: 'no-local-checkout',
            tr: 'GitHub kaynağında yerel checkout yok; yalnızca plan belgesi okundu.',
            en: 'No local checkout on GitHub source; only the indexed plan document was read.',
        });
    }

    // Count only explicit pending lists, never mentions in archived prose.
    let pendingDecisionsCount = 0;
    const statusDoc = documents.find(doc =>
        (doc.kind === 'profile-doc' || doc.kind === 'status-doc') &&
        parseSections(doc.content).some(sec => sec.bodyLines.some(line => line.trim())));
    const authoritative = statusDoc ?? documents[0];
    if (authoritative) {
        for (const sec of parseSections(authoritative.content)) {
            if (!PENDING_DECISION_HEADING_RE.test(sec.heading)) continue;
            pendingDecisionsCount += sec.bodyLines.filter(line => {
                const item = /^\s*(?:[-*]|\d+\.)\s+(.+)$/.exec(line)?.[1]?.trim();
                return item && !/^(?:~~|\[x\])/i.test(item);
            }).length;
        }
    }

    if (statusDoc) {
        const sections = parseSections(statusDoc.content);
        const populated = sections.filter((sec) => sec.bodyLines.some((line) => line.trim()));
        const preferredSection =
            populated.find(sec => TABLE_HEADING_RE.test(sec.heading))
            ??
            populated.find((sec) => sec.level >= 2 && (ACCEPTANCE_RE.test(sec.heading) || APPROVAL_RE.test(sec.heading) || LIVE_STATUS_HEADING_RE.test(sec.heading)))
            ?? populated.find((sec) => LIVE_STATUS_HEADING_RE.test(sec.heading))
            ?? populated.find((sec) => sec.level >= 2)
            ?? populated[0]
            ?? sections[0];

        if (preferredSection) {
            const extracted = extractFromLiveSection(statusDoc, preferredSection);
            if (extracted.unmeasuredNote) {
                limitations.push({
                    code: 'doc-unmeasured-note',
                    tr: `Belgede ölçülmemiş alan: ${extracted.unmeasuredNote}`,
                    en: `Unmeasured scope noted in document: ${extracted.unmeasuredNote}`,
                });
            }
            limitations.push({
                code: 'local-docs-only',
                tr: 'Yerel belgelerin özeti; canlı sürüm ve testler ayrıca doğrulanmalı.',
                en: 'Summary of local documents; live deployment and tests must be verified separately.',
            });
            const boundedLimitations = limitations.slice(0, 6);
            return ProjectBrief.parse({
                schemaVersion: 1,
                projectId: project.id,
                projectName: project.name,
                displayName,
                monogram,
                repoLabel,
                branch: project.branch,
                commit: project.index.commit,
                connectionState: project.connectionState,
                sourceType: project.source.type,
                readStatus: 'live-doc',
                statusKind: extracted.statusKind,
                headline: extracted.headline,
                substatus: extracted.substatus,
                summary: extracted.summary,
                steps: extracted.steps,
                source: {
                    path: statusDoc.path,
                    section: extracted.sectionTag,
                    line: extracted.line,
                    kind: statusDoc.kind,
                },
                pendingDecisionsCount,
                limitations: boundedLimitations,
                sessionBriefMarkdown: buildSessionBriefMarkdown({
                    displayName,
                    repoLabel,
                    branch: project.branch,
                    commit: project.index.commit,
                    connectionState: project.connectionState,
                    headline: extracted.headline,
                    substatus: extracted.substatus,
                    summary: extracted.summary,
                    steps: extracted.steps,
                    sourcePath: statusDoc.path,
                    sourceSection: extracted.sectionTag,
                    sourceLine: extracted.line,
                    limitations: boundedLimitations,
                }),
                generatedAt,
            });
        }
    }

    // Priority 2: Live status section inside the registered plan doc (e.g. "## 6. Güncel durum (tek kaynak)")
    const planDoc = documents.find(doc => doc.kind === 'plan-doc' || doc.kind === 'github-plan');
    if (!planDoc) {
        const message = 'Güncel kaynak belge okunamadı.';
        limitations.push({ code: 'unreadable', tr: message, en: 'Current source document unavailable.' });
        return ProjectBrief.parse({
            schemaVersion: 1, projectId: project.id, projectName: project.name, displayName, monogram,
            repoLabel, branch: project.branch, commit: project.index.commit, connectionState: project.connectionState,
            sourceType: project.source.type, readStatus: 'unreadable', statusKind: 'unmeasured',
            headline: message, substatus: '', summary: '', steps: [],
            source: { path: project.index.planPath, kind: 'plan-doc' }, pendingDecisionsCount: 0,
            limitations, sessionBriefMarkdown: displayName + ' — ' + message, generatedAt,
        });
    }
    const planSections = parseSections(planDoc.content);
    const livePlanSection = planSections.find(sec => TABLE_HEADING_RE.test(sec.heading))
        ?? planSections.find(sec => LIVE_STATUS_HEADING_RE.test(sec.heading) && sec.bodyLines.some(line => line.trim()));

    if (livePlanSection) {
        const extracted = extractFromLiveSection(planDoc, livePlanSection);
        if (!pendingDecisionsCount && extracted.statusKind === 'approval-pending') pendingDecisionsCount = 1;
        if (extracted.unmeasuredNote) {
            limitations.push({
                code: 'doc-unmeasured-note',
                tr: `Belgede ölçülmemiş alan: ${extracted.unmeasuredNote}`,
                en: `Unmeasured scope noted in document: ${extracted.unmeasuredNote}`,
            });
        }
        limitations.push({
            code: 'local-docs-only',
            tr: 'Yerel belgelerin özeti; canlı sürüm ve testler ayrıca doğrulanmalı.',
            en: 'Summary of local documents; live deployment and tests must be verified separately.',
        });
        const boundedLimitations = limitations.slice(0, 6);
        return ProjectBrief.parse({
            schemaVersion: 1,
            projectId: project.id,
            projectName: project.name,
            displayName,
            monogram,
            repoLabel,
            branch: project.branch,
            commit: project.index.commit,
            connectionState: project.connectionState,
            sourceType: project.source.type,
            readStatus: planDoc.kind === 'plan-doc' ? 'live-doc' : 'indexed-plan',
            statusKind: extracted.statusKind,
            headline: extracted.headline,
            substatus: extracted.substatus,
            summary: extracted.summary,
            steps: extracted.steps,
            source: {
                path: planDoc.path,
                section: extracted.sectionTag,
                line: extracted.line,
                kind: planDoc.kind,
            },
            pendingDecisionsCount,
            limitations: boundedLimitations,
            sessionBriefMarkdown: buildSessionBriefMarkdown({
                displayName,
                repoLabel,
                branch: project.branch,
                commit: project.index.commit,
                connectionState: project.connectionState,
                headline: extracted.headline,
                substatus: extracted.substatus,
                summary: extracted.summary,
                steps: extracted.steps,
                sourcePath: planDoc.path,
                sourceSection: extracted.sectionTag,
                sourceLine: extracted.line,
                limitations: boundedLimitations,
            }),
            generatedAt,
        });
    }

    // Priority 3: Standard checkbox roadmap / plan fallback (e.g. KokpitPro PLAN.md or ROADMAP.md)
    const roadmap = scanRoadmapText(planDoc.content, planDoc.path);
    const activeGroup =
        roadmap.groups.find((group) => group.gateStatus === 'waiting-go')
        ?? [...roadmap.groups].reverse().find((group) => group.items.some((item) => item.status === 'partial'))
        ?? [...roadmap.groups].reverse().find((group) => group.items.some((item) => item.status === 'open'))
        ?? [...roadmap.groups].reverse().find(group => group.items.length > 0);

    const openOrPartial = activeGroup
        ? activeGroup.items.filter((item) => item.status === 'open' || item.status === 'partial')
        : [];
    const statusKind: BriefStatusKind = activeGroup?.gateStatus === 'waiting-go'
        ? 'waiting-go'
        : openOrPartial.length > 0
            ? 'in-progress'
            : activeGroup
                ? 'ready'
                : 'unmeasured';

    const headline = activeGroup
        ? truncate(stripMarkdown(activeGroup.heading), 72)
        : 'Plan maddesi bulunamadı';
    const substatus = activeGroup
        ? activeGroup.gateStatus === 'waiting-go'
            ? 'GO kapısı bekliyor'
            : openOrPartial.length > 0
                ? `${openOrPartial.length} açık / süren madde`
                : 'Tüm plan maddeleri kapalı'
        : 'Ölçülemedi';
    const summary = openOrPartial.length > 0
        ? truncate(`Sıradaki açık işler: ${openOrPartial.slice(0, 2).map((item) => item.title).join(' · ')}`, 210)
        : activeGroup
            ? `${activeGroup.items.length} kayıt tamamlanmış görünüyor; yeni faz kararı bekleniyor.`
            : 'Plan belgesinde ayrıştırılabilir başlık veya görev maddesi bulunamadı.';
    const steps: BriefStep[] = openOrPartial.slice(0, 3).map((item, idx) => ({
        label: truncate(item.title, 28),
        highlight: idx === 0,
        detail: truncate(item.title, 120),
    }));
    const sourceLine = openOrPartial[0]?.line ?? activeGroup?.gateLine ?? activeGroup?.items[0]?.line ?? 1;
    const sourceSection = activeGroup ? sectionTagFromHeading(activeGroup.heading) : null;

    limitations.push({
        code: 'local-docs-only',
        tr: 'Plan belgesinden okundu; canlı sürüm ve testler ayrıca doğrulanmalı.',
        en: 'Read from the plan document; live deployment and tests must be verified separately.',
    });
    const boundedLimitations = limitations.slice(0, 6);

    return ProjectBrief.parse({
        schemaVersion: 1,
        projectId: project.id,
        projectName: project.name,
        displayName,
        monogram,
        repoLabel,
        branch: project.branch,
        commit: project.index.commit,
        connectionState: project.connectionState,
        sourceType: project.source.type,
        readStatus: planDoc.kind === 'plan-doc' ? 'live-doc' : 'indexed-plan',
        statusKind,
        headline,
        substatus,
        summary,
        steps,
        source: {
            path: planDoc.path,
            section: sourceSection,
            line: sourceLine,
            kind: planDoc.kind,
        },
        pendingDecisionsCount: pendingDecisionsCount || (activeGroup?.gateStatus === 'waiting-go' ? 1 : 0),
        limitations: boundedLimitations,
        sessionBriefMarkdown: buildSessionBriefMarkdown({
            displayName,
            repoLabel,
            branch: project.branch,
            commit: project.index.commit,
            connectionState: project.connectionState,
            headline,
            substatus,
            summary,
            steps,
            sourcePath: planDoc.path,
            sourceSection,
            sourceLine,
            limitations: boundedLimitations,
        }),
        generatedAt,
    });
}
